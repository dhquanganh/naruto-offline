import * as stageModel from '../models/stage.model.js';
import { ITEM } from './data/tables.js';
import { COINS } from './data/festival.js';
import { CHAPTERS, STAGES, stageKey } from './data/chapters.js';
import { QUESTS } from './data/quests.js';
import { resalePrice } from './equipment.js';
import { monsterReward } from './formulas.js';
import { stageLoot } from './loot.js';
import * as msg from './messages.js';
import { clearReward, levelOf, starReward } from './pace.js';

const MAX_STARS = 5;
const PRIZE_STEPS = [0.4, 0.7, 1]; // phần số sao của chương phải gom cho mỗi mốc thưởng
const SWEEP_MAX = 40; // bằng 200 thể lực chia 5 mỗi lượt, giống số client cho nhập
const CHEAP_TIER = 1; // trang bị trắng

const chapterBySeq = (seq) => CHAPTERS.find((c) => c.seq === seq);
const questByStage = new Map();
for (const quest of QUESTS) {
  const { stage } = quest.objective;
  if (stage) questByStage.set(stage, [...(questByStage.get(stage) ?? []), quest]);
}

/** Chấm sao theo luật ghi trong bảng thưởng của client: ít hiệp và mất ít máu thì nhiều sao. lost: tổng phần máu cả đội đã mất ở mỗi trận. */
export function starsFor({ fights, turns, lost }) {
  const count = Math.max(1, fights);
  const penalty = [turns / count > 30, turns / count > 60, lost / count > 0.4, lost / count > 0.7].filter(Boolean).length;
  return MAX_STARS - penalty;
}

/** Các chương cốt truyện của một người chơi: ải nào đã mở, số sao, rương cuối ải, thưởng sao và càn quét. */
export class Campaign {
  constructor(session, log, store = stageModel) {
    this.session = session;
    this.game = session.game;
    this.log = log;
    this.store = store;
    this.stars = store.listStars(session.character.id);
    this.chapters = store.listChapters(session.character.id);
    this.announced = new Set(); // chương và ải client đã biết là mở
    this.chest = null;
  }

  starsOf = (id) => this.stars.get(id) ?? 0;
  #stateOf = (seq) => this.chapters.get(seq) ?? { claimed: 0, finishedAt: 0, ranked: false };

  #saveState(seq, change) {
    const state = { ...this.#stateOf(seq), ...change };
    this.chapters.set(seq, state);
    this.store.saveChapter(this.session.character.id, seq, state);
  }

  #reached = (id) => (questByStage.get(id) ?? []).some(this.log.isOpen);
  /** Một chương mở khi cốt truyện dẫn tới ải đầu tiên có nhiệm vụ của nó. */
  isChapterOpen = (chapter) => chapter.stages.some((s) => this.#reached(s.id));

  /** Ải mở lần lượt; ải có nhiệm vụ thì còn phải chờ tới nhiệm vụ đó, để phân cảnh diễn đúng thứ tự. */
  isOpen(stage) {
    if (this.starsOf(stage.id)) return true;
    const chapter = chapterBySeq(stage.seq);
    const before = chapter.stages[stage.index - 1];
    if (before ? !this.starsOf(before.id) : !this.isChapterOpen(chapter)) return false;
    return !questByStage.has(stage.id) || this.#reached(stage.id);
  }

  #latest = () => [...STAGES.values()].filter((s) => this.isOpen(s)).at(-1)?.id ?? 0;
  #levelOf = (chapter) => levelOf(this.game.places.get(stageKey(chapter.stages.at(-1).id)).foes);

  #prizes(chapter) {
    const level = this.#levelOf(chapter);
    const goal = chapter.stages.length * MAX_STARS;
    return PRIZE_STEPS.map((part, step) => ({ stars: Math.ceil(goal * part), reward: starReward(level, step), items: this.game.starItems(level, step) }));
  }

  // ---- Báo cho client ----

  /** Gửi một lần lúc vào game. */
  sendWorld() {
    const chapters = CHAPTERS.map((chapter) => {
      const open = this.isChapterOpen(chapter);
      if (open) this.announced.add(chapter.seq);
      const stages = chapter.stages.map((stage) => {
        const isOpen = this.isOpen(stage);
        if (isOpen) this.announced.add(stageKey(stage.id));
        const { foes, drops } = this.game.places.get(stageKey(stage.id));
        const desc = `cấp ${levelOf(foes)}`;
        return { stage, desc, open: isOpen, stars: this.starsOf(stage.id), drops, foes: foes.map((f) => ({ name: f.data.name, level: f.level, id: f.data.id })) };
      });
      return { chapter, open, claimed: this.#stateOf(chapter.seq).claimed, stages, prizes: this.#prizes(chapter) };
    });
    for (const m of msg.worldMap(this.game.places.get('town'), chapters, this.#latest(), this.game.itemMsg)) this.session.send(m);
  }

  /** Báo những chương và ải vừa mở. */
  refresh() {
    let changed = false;
    const announce = (key, message) => {
      if (this.announced.has(key)) return;
      this.announced.add(key);
      this.session.send(message);
      changed = true;
    };
    for (const chapter of CHAPTERS) {
      if (!this.isChapterOpen(chapter)) continue;
      announce(chapter.seq, msg.chapterOpened(chapter.seq));
      for (const stage of chapter.stages) if (this.isOpen(stage)) announce(stageKey(stage.id), msg.stageOpened(stage));
    }
    if (changed) this.session.send(msg.latestStage(this.#latest()));
  }

  // ---- Đánh ải ----

  enter(id) {
    const stage = STAGES.get(id);
    if (stage && this.isOpen(stage)) {
      if (this.session.wallet.hasVigour()) this.session.enterPlace(stageKey(id));
    } else this.session.notify('Chưa mở', 'Hãy qua các ải trước và làm tiếp nhiệm vụ chính.');
  }

  /** Tiền sự kiện của một ải, ải có boss thì nhiều hơn; kèm cuộn đỏ của Trại chiêu mộ nếu rơi. */
  #coins = (place, first) => [...(this.session.festival?.coins((first ? COINS.STAGE_FIRST : COINS.STAGE) + (place.stage.boss ? COINS.BOSS_ROUND : 0)) ?? []), ...(this.session.camp?.finds() ?? [])];

  #loot = (place, first) => stageLoot({ foes: place.foes, drops: place.drops, boss: place.stage.boss, first }, this.game);

  /** Qua ải. Thưởng được cộng ngay, rương chỉ để người chơi mở ra xem. */
  clear(place, stars) {
    const { stage } = place;
    const best = this.starsOf(stage.id);
    this.session.achievements?.count(`stage:${stage.id}`);
    const reward = clearReward(levelOf(place.foes), { boss: stage.boss, first: !best });
    const items = [...this.#coins(place, !best), ...this.#loot(place, !best)];
    if (stars > best) {
      this.stars.set(stage.id, stars);
      this.store.saveStars(this.session.character.id, stage.id, stars);
      this.session.send(msg.stageStars(stage, stars));
      const chapter = chapterBySeq(stage.seq);
      if (!this.#stateOf(stage.seq).finishedAt && chapter.stages.every((s) => this.starsOf(s.id))) this.#saveState(stage.seq, { finishedAt: Date.now() });
    }
    this.session.wallet.spendVigour();
    this.session.reward(reward, items);
    this.chest = { reward, items };
    this.refresh();
    this.session.send(msg.stageCleared(stars));
  }

  openChest() {
    if (this.chest) this.session.send(msg.chest(this.chest.reward, this.chest.items, this.game.itemMsg));
  }

  // ---- Thưởng sao, xếp hạng, càn quét ----

  claimStars(seq) {
    const chapter = chapterBySeq(seq);
    if (!chapter) return;
    const { claimed } = this.#stateOf(seq);
    const prize = this.#prizes(chapter).find((p) => p.stars > claimed);
    const stars = chapter.stages.reduce((sum, s) => sum + this.starsOf(s.id), 0);
    if (!prize || stars < prize.stars) return;
    this.#saveState(seq, { claimed: prize.stars });
    this.session.reward(prize.reward, prize.items);
    this.session.send(msg.starsClaimed(seq, prize.stars));
    this.session.send(msg.awardHint(prize.reward, prize.items, this.game.itemMsg));
  }

  #rankItems = (chapter) => this.game.rankItems(this.#levelOf(chapter), this.game.places.get(stageKey(chapter.stages.at(-1).id)).foes[0].card);

  /** Bản chơi một mình nên bảng xếp hạng chỉ có chính người chơi, sau khi qua hết chương. */
  sendRank(seq) {
    const chapter = chapterBySeq(seq);
    if (!chapter) return;
    const { finishedAt, ranked } = this.#stateOf(seq);
    const { id, name, level } = this.session.character;
    const { school, appr } = this.session.hero;
    const { LOCKED, READY, TAKEN } = msg.RANK_AWARD;
    const award = { state: ranked ? TAKEN : finishedAt ? READY : LOCKED, items: this.#rankItems(chapter) };
    this.session.send(msg.chapterRank(seq, finishedAt ? { id, name, level, school, appr, finishedAt } : null, award, this.game.itemMsg));
  }

  /** Thưởng một lần khi đã qua trọn chương. */
  claimRank(seq) {
    const chapter = chapterBySeq(seq);
    const { finishedAt, ranked } = this.#stateOf(seq);
    if (!chapter || !finishedAt || ranked) return;
    const items = this.#rankItems(chapter);
    this.#saveState(seq, { ranked: true });
    this.session.reward({}, items);
    this.session.send(msg.awardHint({}, items, this.game.itemMsg));
    this.sendRank(seq);
  }

  /** Lấy thưởng của một ải đã qua mà không cần đánh lại. sell: bán luôn trang bị trắng. */
  sweep({ id, count, sell }) {
    const { session } = this;
    const place = this.game.places.get(stageKey(id));
    if (!place || !this.starsOf(id)) return;
    if (!session.wallet.hasVigour()) return;
    const rounds = Math.min(SWEEP_MAX, session.wallet.roundsLeft, Math.max(1, Math.trunc(count) || 1));
    session.send(msg.sweepStarted(id, rounds));
    for (let i = 0; i < rounds; i += 1) {
      const fight = place.foes.map(monsterReward).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]])));
      const pass = clearReward(levelOf(place.foes), { boss: place.stage.boss });
      const loot = [...this.#coins(place, false), ...this.#loot(place, false)];
      const items = sell ? loot.filter(({ item }) => !(item.type === ITEM.EQUIP && item.tier === CHEAP_TIER)) : loot;
      pass.silver += loot.filter((l) => !items.includes(l)).reduce((sum, { item, count: n }) => sum + resalePrice(item) * n, 0);
      session.wallet.spendVigour();
      session.achievements?.count(`stage:${id}`);
      session.gain(fight);
      const fits = session.gain(pass, items);
      session.send(msg.award(fight, [], this.game.itemMsg));
      session.send(msg.chest(pass, items, this.game.itemMsg));
      if (!fits) break;
    }
    session.sendProgress();
    session.send(msg.sweepStopped(id));
  }
}
