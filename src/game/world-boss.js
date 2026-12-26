import * as worldModel from '../models/world.model.js';
import { BOSS_EVENTS, BOSS_LEVELS, FLEE_AT, SUMMON_MINUTES } from './data/boss.js';
import { BOSS_POISON_MAX, bossRateHp, bossStats } from './formulas.js';
import { strongestOf } from './roster.js';

const MINUTE = 60_000;
/**
 * key: lượt nào. bosses: [{ id, hp, maxHp, spot, killer }]. champion: người mạnh nhất server lúc mở lượt.
 * hunters: mã nhân vật -> { name, hits: { boss thứ mấy: sát thương }, told: [boss đã báo tin bị hạ], paid: [boss đã nhận thưởng] }.
 * owed: mã nhân vật -> thưởng hạ boss của các lượt trước chưa nhận: [{ id, killer, rank, share }].
 */
const EMPTY = { key: '', bosses: [], champion: null, hunters: {}, owed: {}, summon: null };

const powerOf = ({ character: { name, level }, team }) => ({ name, level, score: team.score, strength: team.strength });

/**
 * Boss thế giới: cả server đánh chung một con, chung lượng máu, mạnh theo người mạnh nhất server. Phần riêng của từng người chơi
 * (máu đội, giờ hồi sinh, thuốc...) nằm ở boss.js. Luôn đọc thẳng từ database nên khởi động lại server cũng không mất.
 */
export class WorldBoss {
  constructor(game, key, { now = () => new Date() } = {}) {
    Object.assign(this, { game, key, now, rules: BOSS_EVENTS[key], store: `boss:${key}` });
    this.windows = game.data.timetable.filter((w) => w.mapId === this.rules.mapId);
  }

  #time = () => this.now().getTime();
  #today = () => this.now().toLocaleDateString('sv');
  #save = (state) => worldModel.save(this.store, state);
  get state() { return { ...EMPTY, ...worldModel.get(this.store) }; }
  dataOf = (boss) => this.game.data.bossById.get(boss.id);

  /** Lượt đang mở: { key, until, names }, hoặc null. */
  window(state = this.state) {
    const now = this.now();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const open = this.windows.find((w) => minutes >= w.from && minutes < w.to);
    if (open) return { key: `${this.#today()}@${open.from}`, until: now.getTime() + (open.to - minutes) * MINUTE - now.getSeconds() * 1000, names: open.name };
    return state.summon?.until > now.getTime() ? state.summon : null;
  }

  /** Gọi boss ra ngoài giờ, cho cả server. */
  summon() {
    const time = this.#time();
    const days = Math.floor(time / (24 * 60 * MINUTE));
    const names = this.windows[days % this.windows.length]?.name ?? '';
    this.#save({ ...this.state, summon: { key: `${this.#today()}@call${time}`, until: time + SUMMON_MINUTES * MINUTE, names } });
  }

  /** Người mạnh nhất server, kể cả người không ở trong game. Không tính bot vì bot không đánh boss. */
  strongest = () => strongestOf(this.game);

  /** Máu và sức đang đặt ở trang quản lý. */
  get tuning() { return this.game.settings.get('boss').events[Object.keys(BOSS_EVENTS).indexOf(this.key)]; }

  /** Những boss được nhắc tên trong một dòng của lịch. */
  #bossesOf(names, wanted) {
    const [low, high] = BOSS_LEVELS;
    const level = Math.min(high, Math.max(low, wanted));
    const all = [...this.game.data.bosses.values()].map((family) => family.get(level) ?? [...family.values()].at(-1));
    const named = all.filter((b) => names.toLowerCase().includes(b.name.toLowerCase()));
    if (named.length) return named;
    const usual = all.filter((b) => this.rules.defaultBosses.some((name) => b.name.startsWith(name)));
    return usual.length ? usual : all.slice(0, 1);
  }

  /** Trạng thái của lượt đang mở, null nếu ngoài giờ. Người đầu tiên tới thì lượt mới bắt đầu, người để tính sức boss chốt từ lúc đó. */
  round(visitor) {
    const state = this.state;
    const open = this.window(state);
    const { hp } = this.tuning;
    if (!open || state.key === open.key) {
      // Chưa ai đánh thì máu còn đổi theo trang quản lý được.
      if (open && !Object.keys(state.hunters).length && state.bosses.some((b) => b.maxHp !== hp)) {
        state.bosses = state.bosses.map((b) => ({ ...b, hp, maxHp: hp }));
        this.#save(state);
      }
      return open && state;
    }
    const champion = this.strongest() ?? powerOf(visitor);
    const bosses = this.#bossesOf(open.names, champion.level).map(({ id }, spot) => ({ id, hp, maxHp: hp, spot, killer: '' }));
    const owed = { ...state.owed };
    for (const id of Object.keys(state.hunters)) owed[id] = [...(owed[id] ?? []), ...this.#unpaid(state, id).map((i) => this.#prize(state, id, i))];
    const next = { ...state, key: open.key, bosses, champion, hunters: {}, owed: Object.fromEntries(Object.entries(owed).filter(([, list]) => list.length)) };
    this.#save(next);
    return next;
  }

  /** Chỉ số ra trận của một boss, ai vào đánh cũng gặp đúng như nhau. */
  statsOf(boss, { champion }) {
    const stats = bossStats(this.dataOf(boss), champion.strength, this.tuning);
    return { ...stats, hp: boss.maxHp, startHp: boss.hp, rateHp: bossRateHp(stats.hp * this.rules.toughness), poisonMax: BOSS_POISON_MAX };
  }

  /** Một boss tiêu biểu khi người này là người mạnh nhất, để xem trước ở trang quản lý. */
  sample({ level, strength }, tuning) {
    const [data] = this.#bossesOf('', level);
    return { name: data.name, stats: { ...bossStats(data, strength, tuning), hp: tuning.hp } };
  }

  /** Trừ máu boss sau một trận. Trong lúc đánh có thể người khác cũng vừa trừ, nên chỉ tính phần máu còn lại. Trả về null nếu lượt đó đã qua. */
  hit({ key, index, character, damage }) {
    const state = this.state;
    if (state.key !== key) return null;
    const boss = state.bosses[index];
    const percent = () => (boss.hp / boss.maxHp) * 100;
    const was = percent();
    const dealt = Math.min(boss.hp, Math.max(0, damage));
    boss.hp -= dealt;
    const hunter = (state.hunters[character.id] ??= { name: character.name, hits: {}, paid: [] });
    hunter.hits[index] = (hunter.hits[index] ?? 0) + dealt;
    const killed = dealt > 0 && boss.hp <= 0;
    if (killed) boss.killer = character.name;
    const fled = boss.hp > 0 ? FLEE_AT.find((mark) => was > mark && percent() <= mark) : undefined;
    if (fled) boss.spot += state.bosses.length;
    this.#save(state);
    const { name } = this.dataOf(boss);
    if (fled) this.game.herald?.bossHurt(this.key, name, fled, FLEE_AT);
    if (killed) this.game.herald?.bossKilled(this.key, name, character.name);
    return { boss, killed, fled };
  }

  damageOf = (state, characterId) => Object.values(state.hunters[characterId]?.hits ?? {}).reduce((sum, v) => sum + v, 0);

  /** Bảng sát thương của lượt này, cao nhất đứng đầu. */
  ranking = (state) => Object.entries(state.hunters).map(([id, { name }]) => ({ name, damage: this.damageOf(state, id) })).filter((h) => h.damage).sort((a, b) => b.damage - a.damage);

  /** Những boss đã chết mà người này có góp sát thương nhưng chưa nhận thưởng. */
  #unpaid(state, characterId) {
    const hunter = state.hunters[characterId];
    return hunter ? state.bosses.flatMap((boss, i) => (boss.hp <= 0 && hunter.hits[i] > 0 && !hunter.paid.includes(i) ? [i] : [])) : [];
  }

  /** Phần của một người ở một boss đã chết. rank: hạng sát thương; share: phần máu boss do người này đánh. */
  #prize(state, characterId, i) {
    const { id, killer, maxHp } = state.bosses[i];
    const mine = state.hunters[characterId].hits[i];
    const rank = 1 + Object.values(state.hunters).filter((h) => (h.hits[i] ?? 0) > mine).length;
    return { id, killer, rank, share: mine / maxHp };
  }

  /** Những phần thưởng hạ boss đang chờ nhận. */
  pending(characterId, state = this.state) {
    return [...(state.owed[characterId] ?? []), ...this.#unpaid(state, characterId).map((i) => this.#prize(state, characterId, i))];
  }

  /** Lấy mọi phần thưởng đang chờ, mỗi con chỉ một lần. */
  claim(characterId) {
    const state = this.state;
    const prizes = this.pending(characterId, state);
    if (!prizes.length) return [];
    state.hunters[characterId]?.paid.push(...this.#unpaid(state, characterId));
    delete state.owed[characterId];
    this.#save(state);
    return prizes;
  }

  /** Những boss vừa bị hạ mà người này có góp sát thương nhưng chưa được báo tin. */
  news(characterId) {
    const state = this.state;
    const hunter = state.hunters[characterId];
    const fresh = this.#unpaid(state, characterId).filter((i) => !hunter.told?.includes(i));
    if (!fresh.length) return [];
    hunter.told = [...(hunter.told ?? []), ...fresh];
    this.#save(state);
    return fresh.map((i) => this.#prize(state, characterId, i));
  }
}
