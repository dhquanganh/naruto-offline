import { titleOf } from './arena-bots.js';
import { ACHIEVEMENTS, OPEN_LEVEL } from './data/achievements.js';
import { CHAPTERS } from './data/chapters.js';
import { QUESTS } from './data/quests.js';
import { ITEM } from './data/tables.js';
import { expToNext } from './formulas.js';
import { MAX_RANK } from './gates.js';
import { NEWS } from './herald.js';
import * as msg from './messages.js';

const FEATURE = 'achievements';
const TASK_BASE = 900_000; // mã trong bảng Nhiệm vụ, tách hẳn khỏi nhiệm vụ thật
const LINES = 3; // khung hội thoại hiện được ba dòng
const LINE = 50; // mỗi dòng chừng này chữ
const ALL = ACHIEVEMENTS.flatMap((group) => group.list.map((a) => ({ ...a, group: group.key })));
const byId = new Map(ALL.map((a) => [a.id, a]));
const MAIN_QUESTS = QUESTS.filter((q) => q.main);
const COUNTED = new Set(ALL.map((a) => a.by).filter((by) => typeof by === 'string'));
const EMPTY = { counts: {}, runs: {}, kinds: {}, claimed: [] };

const gemLevel = (items, entry) => Math.max(0, ...entry.gems.map((id) => items.get(id)).filter((i) => i?.type === ITEM.GEM).map((i) => i.level));

/** Tiến độ đọc thẳng từ trạng thái nhân vật: (session, tham số) => số. */
const SOURCES = {
  level: ({ character }) => character.level,
  chapter: ({ story }, seq) => Number(CHAPTERS.find((c) => c.seq === seq).stages.every((s) => story.campaign.starsOf(s.id))),
  mainQuests: ({ story }) => MAIN_QUESTS.filter((q) => story.log.isDone(q.id)).length,
  elite: ({ elites }, id) => Number(elites.hasPassed(id)),
  expedition: ({ expeditions }, key) => Number(Boolean(expeditions.state.best[key])),
  mates: ({ team }, rank) => team.countByRank()[rank],
  allMates: ({ team }) => team.countByRank()[0],
  skills: ({ team }) => team.book.levels.filter((l) => l > 0).length,
  arts: ({ team }) => team.book.entries.art.filter((e) => e.level > 0).length,
  topSkill: ({ team }) => Number(team.book.hasTopSkill),
  gem: ({ team, game }, level) => Number(team.inventory.in('worn').some((e) => gemLevel(game.data.items, e) >= level)),
  gemTeam: ({ team, game }, level) => team.formation.filter((id) => id && team.inventory.in('worn').some((e) => e.wearer === id && gemLevel(game.data.items, e) >= level)).length,
  gate: ({ gates }) => gates.topRank,
  gateTop: ({ gates }) => Number(gates.topRank > MAX_RANK),
  fields: ({ farm }) => farm.state.fields.length,
  arenaTitle: ({ arena }, title) => Number(arena.state.fights > 0 && titleOf(arena.state.points) >= title),
  evolved: ({ transform }) => transform.state.evolved.length,
};

/**
 * Thành tựu của một nhân vật. Client đã bỏ bảng thành tựu, nên chúng hiện ở nhánh Sự kiện của bảng Nhiệm vụ: những mục đã xong chờ
 * nhận, cộng thêm mỗi nhóm một mục sắp xong nhất. Danh sách đầy đủ thì hỏi Iruka.
 */
export class Achievements {
  constructor(session) {
    Object.assign(this, { session, features: session.features });
    this.state = this.features.get(FEATURE, EMPTY);
    this.next = new Map(); // nhóm -> mục đang gợi ý
    this.shown = null; // mã -> tiến độ client đang giữ; null là chưa gửi danh sách nhiệm vụ
  }

  #save = () => this.features.set(FEATURE, this.state);
  isClaimed = (id) => this.state.claimed.includes(id);
  isDone = (a) => this.progress(a) >= a.goal;
  get #isOpen() { return this.session.character.level >= OPEN_LEVEL; }
  get #ready() { return this.#isOpen ? ALL.filter((a) => !this.isClaimed(a.id) && this.isDone(a)) : []; }

  progress({ by, goal, id }) {
    if (this.isClaimed(id)) return goal;
    const value = Array.isArray(by) ? SOURCES[by[0]](this.session, by[1]) : this.state.counts[by] ?? 0;
    return Math.min(goal, Math.floor(value));
  }

  // ---- Đếm ----

  #raise(key, value) {
    if (!COUNTED.has(key) || value <= (this.state.counts[key] ?? 0)) return;
    this.state.counts[key] = value;
    this.#save();
    this.refresh();
  }

  /** Thêm vào tổng số lần. */
  count = (key, amount = 1) => this.#raise(key, (this.state.counts[key] ?? 0) + amount);

  /** Chuỗi liên tiếp: đứt thì đếm lại, nhưng kỷ lục vẫn giữ. */
  streak(key, holds) {
    const run = holds ? (this.state.runs[key] ?? 0) + 1 : 0;
    if (run === (this.state.runs[key] ?? 0)) return;
    this.state.runs[key] = run;
    this.#save();
    this.#raise(key, run);
  }

  /** Nhiều nhất trong một lần hay một ngày. */
  best = (key, value) => this.#raise(key, value);

  /** Số loại khác nhau đã gặp. */
  collect(key, kind) {
    const kinds = this.state.kinds[key] ?? [];
    if (kinds.includes(kind)) return;
    this.state.kinds[key] = [...kinds, kind];
    this.#raise(key, kinds.length + 1);
  }

  /** Tiền vừa nhận được. Chỗ gọi luôn báo tiến độ ngay sau đó nên không tự làm mới danh sách. */
  earned(reward) {
    const gained = ['silver', 'gift', 'fame'].filter((key) => reward[key] > 0);
    if (!gained.length) return;
    const { counts } = this.state;
    for (const key of gained) counts[`earned:${key}`] = (counts[`earned:${key}`] ?? 0) + reward[key];
    this.#save();
  }

  // ---- Bảng Nhiệm vụ ----

  /** Kinh nghiệm trong bảng gốc bằng nhiều cấp ở những cấp đầu, nên chỉ cho tối đa nửa cấp. */
  #reward = ({ exp, silver }) => ({ exp: Math.min(exp, Math.round(expToNext(this.session.character.level) / 2)), silver });

  #visible() {
    if (!this.#isOpen) return [];
    const hints = ACHIEVEMENTS.map((group) => {
      const kept = byId.get(this.next.get(group.key));
      const waiting = ALL.filter((a) => a.group === group.key && !this.isClaimed(a.id) && !this.isDone(a));
      const pick = waiting.includes(kept) ? kept : waiting.reduce((best, a) => (best && this.progress(best) / best.goal >= this.progress(a) / a.goal ? best : a), null);
      this.next.set(group.key, pick?.id);
      return pick;
    });
    return [...this.#ready, ...hints.filter(Boolean)];
  }

  #task = (a) => ({
    quest: { id: TASK_BASE + a.id, event: true, name: a.name, desc: `Thành tựu: ${a.desc}.`, objective: { type: 'count', text: a.desc, panel: a.panel } },
    progress: this.progress(a), goal: a.goal, reward: this.#reward(a), items: [],
  });

  /** Các dòng để gửi kèm danh sách nhiệm vụ lúc vào game. */
  tasks() {
    const list = this.#visible();
    this.shown = new Map(list.map((a) => [a.id, this.progress(a)]));
    return list.map(this.#task);
  }

  /** So với những gì client đang giữ rồi báo phần thay đổi. */
  refresh() {
    if (!this.shown) return;
    const { session, shown } = this;
    const list = this.#visible();
    for (const id of [...shown.keys()].filter((key) => !list.some((a) => a.id === key))) {
      shown.delete(id);
      session.send(msg.deleteTask(TASK_BASE + id));
    }
    for (const a of list) {
      const progress = this.progress(a);
      if (!shown.has(a.id)) session.send(msg.addTask(this.#task(a), session.game));
      else if (shown.get(a.id) !== progress) session.send(msg.updateTask(this.#task(a)));
      shown.set(a.id, progress);
    }
  }

  // ---- Nhận thưởng ----

  owns = (taskId) => taskId > TASK_BASE;

  claim(taskId) {
    const a = byId.get(taskId - TASK_BASE);
    if (a && this.#ready.includes(a)) this.#give([a]);
  }

  #give(list) {
    const { session } = this;
    const reward = { exp: 0, silver: 0 };
    for (const a of list) {
      const { exp, silver } = this.#reward(a);
      reward.exp += exp;
      reward.silver += silver;
      this.state.claimed.push(a.id);
      session.game.herald?.tell([session], NEWS.ACHIEVEMENT, '', ACHIEVEMENTS.find((group) => group.key === a.group).name, a.name);
    }
    this.#save();
    session.reward(reward);
    session.send(msg.awardHint(reward, [], session.game.itemMsg));
    this.refresh();
  }

  // ---- Hỏi Iruka ----

  get points() { return ALL.filter((a) => this.isClaimed(a.id)).reduce((sum, a) => sum + a.points, 0); }

  /** Trả về câu nói tiếp và các lựa chọn, không trả gì là hết chuyện. */
  talk(command) {
    const { session } = this;
    if (!this.#isOpen) return session.notify('Chưa đủ cấp', `Thành tựu mở từ cấp ${OPEN_LEVEL}.`);
    const [, action, page] = command.match(/^@achievements_([a-z]+)_?(\d*)$/) ?? [];
    if (action === 'claim' && this.#ready.length) this.#give(this.#ready);
    const group = ACHIEVEMENTS.find((g) => g.key === action);
    return group ? this.#groupPage(group, Number(page) || 0) : this.#overview();
  }

  #overview() {
    const ready = this.#ready.length;
    const done = ALL.filter((a) => this.isClaimed(a.id)).length;
    const groups = ACHIEVEMENTS.map((g) => ({ label: `${g.name} ${g.list.filter((a) => this.isDone(a)).length}/${g.list.length}`, command: `@achievements_${g.key}` }));
    const options = [ready && { label: `Nhận hết ${ready} phần thưởng`, command: '@achievements_claim' }, groups.slice(0, 3), groups.slice(3)].filter(Boolean);
    return { tell: `Em đã nhận ${done}/${ALL.length} thành tựu, được ${this.points} điểm. Muốn xem mục nào?`, options };
  }

  /** Những mục chưa nhận của một nhóm, sắp xong đứng trước, chia trang cho vừa khung hội thoại. */
  #groupPage(group, page) {
    const left = group.list.filter((a) => !this.isClaimed(a.id)).sort((a, b) => this.progress(b) / b.goal - this.progress(a) / a.goal);
    const mark = (a) => (this.isDone(a) ? 'chờ nhận' : `${this.progress(a).toLocaleString('vi-VN')}/${a.goal.toLocaleString('vi-VN')}`);
    const pages = [[]];
    let height = 0;
    for (const line of left.map((a) => `${a.desc}: ${mark(a)}`)) {
      const rows = Math.ceil(line.length / LINE);
      if (height + rows > LINES) {
        pages.push([]);
        height = 0;
      }
      pages.at(-1).push(line);
      height += rows;
    }
    const shown = pages[page] ?? pages[0];
    const options = [
      page + 1 < pages.length && { label: `${group.name}, xem tiếp trang ${page + 2}/${pages.length}`, command: `@achievements_${group.key}_${page + 1}` },
      { label: 'Quay lại', command: '@achievements_all' },
    ].filter(Boolean);
    return { tell: shown.join('<br>') || `Em đã nhận hết thành tựu nhóm ${group.name}. Giỏi lắm!`, options };
  }
}
