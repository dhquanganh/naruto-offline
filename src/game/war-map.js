import * as characterModel from '../models/character.model.js';
import * as worldModel from '../models/world.model.js';
import { profileOf } from './arena-bots.js';
import { Battle, BLUE_WIN, ENEMY_BATTLE_ID } from './battle/battle.js';
import { BOT_COUNT } from './data/arena.js';
import { JADE } from './data/festival.js';
import { isNewStep } from './data/ladder.js';
import { HOLD_HOURS, HOUR, KIND, PROTECT_MS, SCROLLS, TOKEN_MAX, WAR_POINTS } from './data/ninja-war.js';
import { Features } from './features.js';
import { festivalAt } from './festival.js';
import { expectedStrength, monsterReward, stageStats } from './formulas.js';
import { sessionFor } from './roster.js';

const STORE = 'ninjaWar';
export const FEATURE = 'ninjaWar';
const HOLD_MS = HOLD_HOURS * HOUR;
const VACANT = 0.2; // tỉ lệ một mỏ đang không có bot nào giữ
const RAID_CHANCE = 0.35; // tỉ lệ bot tới cướp ở mỗi nửa giờ lẻ (0:30, 1:30...)
const BOT_LEVELS = [6, 8]; // bot giữ mỏ thấp hơn hoặc cao hơn cấp mỏ chừng này
const FIRST_CLEAR = 10; // thưởng lần đầu hạ người trấn giữ bằng chừng này giờ tài nguyên
const NEXT_STEP = HOUR / 2;

const dayOf = (time) => new Date(time).toLocaleDateString('sv');
const plain = (name) => name.replace(/<[^>]*>/g, '').replace(/\s*\([A-Z+0-9]+\)\s*$/, '').trim();
/** Số ngẫu nhiên cố định theo hai số: cùng một mỏ, cùng một lượt thì lúc nào cũng ra một kết quả. */
function dice(a, b) {
  let t = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d);
  return ((t ^ (t >>> 13)) >>> 0) / 4_294_967_296;
}

const emptyBag = () => ({ reward: {}, items: {} });
export const isEmpty = (bag) => !Object.keys(bag.reward).length && !Object.keys(bag.items).length;
/** Cộng một phần tài nguyên { reward, items: [[mã, số lượng]] } vào túi. */
function put(bag, { reward, items }) {
  for (const [key, value] of Object.entries(reward)) bag.reward[key] = (bag.reward[key] ?? 0) + value;
  for (const [id, count] of items) bag.items[id] = (bag.items[id] ?? 0) + count;
}

/** Sổ của một người mới tham gia. today: tài nguyên đang tích lũy hôm nay; mail: phần của những ngày trước, chờ nhận. */
const freshLedger = () => ({
  day: '', slots: 1, cleared: [], hostHp: {}, life: null, defence: 100, tokens: TOKEN_MAX, tokensAt: 0, used: {}, today: emptyBag(), mail: emptyBag(), reports: [],
});
export const loadLedger = (features) => ({ ...freshLedger(), ...features.get(FEATURE, {}) });

/** Sang ngày mới: tài nguyên hôm qua chuyển vào thư thưởng, máu và lượt dùng đầy lại. */
export function rollDay(state, time) {
  const day = dayOf(time);
  if (state.day >= day) return false;
  put(state.mail, { reward: state.today.reward, items: Object.entries(state.today.items) });
  Object.assign(state, { day, today: emptyBag(), life: null, defence: 100, used: {} });
  return true;
}

/**
 * Bản đồ mỏ của cả server. Mỏ không có người chơi giữ thì bot thay nhau chiếm, mỗi bot bốn giờ, tính theo giờ nên không phải lưu.
 * holds: mã mỏ -> { id, name, since, peace, step, garrison }: người chơi đang giữ. bots: mã mỏ -> { turn, hp, gone }: bot của lượt này đã
 * mất bao nhiêu máu, hoặc đã bị đuổi đi. Mọi việc theo giờ được tính bù khi có người xem tới, nên người giữ mỏ không cần ở trong game.
 */
export class WarMap {
  #ranks = new Map();

  constructor(game, { random = Math.random } = {}) {
    Object.assign(this, { game, random });
    const windows = game.data.timetable.map((w) => ({ ...w, times: Number(/Nhẫn Giới Đại Chiến x(\d+)/i.exec(w.name)?.[1]) })).filter((w) => w.times);
    /** Mỏ Thủ Lĩnh ra gấp mấy lần vào lúc này. */
    this.bonusAt = (time) => {
      const at = new Date(time);
      const minutes = at.getHours() * 60 + at.getMinutes();
      return windows.find((w) => minutes >= w.from && minutes <= w.to)?.times ?? 1;
    };
  }

  now = () => this.game.clock();
  get state() { return { holds: {}, bots: {}, ...worldModel.get(STORE) }; }
  #save = (state) => worldModel.save(STORE, state);

  // ---- Người trấn giữ ----

  /** Nhẫn giả nổi tiếng giữ mỏ. Bộ file game thiếu người đó thì lấy người khác thế vào. */
  hostOf(point) {
    const { ninjas } = this.game.data;
    const ninja = ninjas.get(point.host) ?? [...ninjas.values()].filter((n) => !isNewStep(n.id)).at(-1 - (point.id % 3));
    return { ninja, name: plain(ninja.name) };
  }

  /** Một mình chống cả đội nên mạnh hơn quái cùng cấp trong ải, càng về làng sau càng khó, và mạnh thêm một phần theo đội vượt mức dự kiến. */
  hostFoe(point, strength, hp = 100) {
    const { ninja, name } = this.hostOf(point);
    const surplus = Math.max(1, strength / expectedStrength(point.level)) ** 0.6;
    const stats = stageStats({ ...ninja }, { level: point.level, power: ((point.boss ? 1.9 : 1.45) + point.village * 0.06) * surplus, boss: point.boss }, strength);
    return { data: { ...stats, name, startHp: Math.max(1, Math.round((stats.hp * hp) / 100)) }, card: true };
  }

  #turnOf = (point, time) => Math.floor((time - dice(point.id, 0) * HOLD_MS) / HOLD_MS);
  #turnStart = (point, turn) => turn * HOLD_MS + Math.round(dice(point.id, 0) * HOLD_MS);

  /** Những bot có cấp hợp với mỏ. Hạng càng nhỏ càng mạnh. */
  #ranksFor(level) {
    if (!this.#ranks.has(level)) {
      const [below, above] = BOT_LEVELS;
      this.#ranks.set(level, Array.from({ length: BOT_COUNT }, (_, i) => i + 1).filter((rank) => { const own = profileOf(rank).level; return own >= level - below && own <= level + above; }));
    }
    return this.#ranks.get(level);
  }

  /** Bot tới mỏ ở một lượt. Mỏ Thủ Lĩnh thì thuộc nhóm mạnh. */
  #botFor(point, turn) {
    const ranks = this.#ranksFor(point.level);
    const pool = point.boss ? ranks.slice(0, Math.max(1, Math.ceil(ranks.length / 3))) : ranks;
    return pool[Math.floor(dice(point.id * 31, turn) * pool.length)];
  }

  /**
   * Ai đang giữ mỏ: { key, guid, name, since, peace, hp, rank | hold }, null nếu chỉ có người trấn giữ ban đầu.
   * key đổi khi mỏ đổi chủ. hp: phần trăm máu của đội phòng thủ.
   */
  occupant(point, state = this.state, time = this.now()) {
    const hold = state.holds[point.id];
    if (hold) return { key: `${hold.id}:${hold.since}`, guid: hold.id, name: hold.name, since: hold.since, peace: hold.peace, hp: this.ledgerOf(hold.id).state.defence, hold };
    const turn = this.#turnOf(point, time);
    const seen = state.bots[point.id]?.turn === turn ? state.bots[point.id] : null;
    if (seen?.gone || dice(point.id * 17, turn) < VACANT) return null;
    const rank = this.#botFor(point, turn);
    const { guid, name } = this.game.arenaBots.get(rank);
    return { key: `bot:${turn}`, guid, name, since: this.#turnStart(point, turn), peace: 0, hp: seen?.hp ?? 100, rank };
  }

  /** Đội phòng thủ của một mỏ. strength: sức đội tấn công, chỉ dùng khi gặp người trấn giữ ban đầu. */
  defenders(point, occupant, strength) {
    const start = (spec) => ({ data: { ...spec, startHp: Math.max(1, Math.round((spec.hp * occupant.hp) / 100)) }, ready: true });
    if (occupant?.rank) return this.game.arenaBots.fighters(occupant.rank).map(start);
    const specs = occupant ? this.#garrison(occupant.hold) : [];
    if (!specs.length) return [this.hostFoe(point, strength)];
    return specs.map((spec) => start({ ...spec, battleId: ENEMY_BATTLE_ID + spec.battleId }));
  }

  /** Chỉ số của những nhẫn giả mà người chơi cử tới giữ mỏ. */
  #garrison(hold) {
    const character = characterModel.findById(hold.id);
    if (!character) return [];
    const { team } = sessionFor(this.game, character);
    return team.battleSpecs({ pvp: true, ids: hold.garrison.filter((id) => team.owned.has(id)) });
  }

  // ---- Đổi chủ ----

  #empty(state, point, time) {
    delete state.holds[point.id];
    state.bots[point.id] = { turn: this.#turnOf(point, time), gone: true };
  }

  /** Chiếm mỏ sau khi thắng người mang key. Trả về false nếu trong lúc đánh mỏ đã sang tay người chơi khác. */
  take(point, key, { id, name }) {
    const state = this.state;
    const now = this.occupant(point, state);
    if (now?.hold && now.key !== key) return false;
    if (now?.hold) this.#report(now.guid, `${name} đã cướp mỏ của ${this.placeName(point)}.`);
    state.holds[point.id] = { id, name, since: this.now(), peace: 0, step: 0, garrison: [0, 0, 0] };
    this.#save(state);
    return true;
  }

  /** Đội phòng thủ thắng nhưng mất máu. hp: phần trăm còn lại. */
  wear(point, { key, rank, guid }, hp) {
    const left = Math.max(1, Math.round(hp));
    const state = this.state;
    if (this.occupant(point, state)?.key !== key) return;
    if (rank) {
      state.bots[point.id] = { turn: this.#turnOf(point, this.now()), hp: left };
      this.#save(state);
      return;
    }
    const ledger = this.ledgerOf(guid);
    ledger.state.defence = left;
    ledger.save();
  }

  abandon(point) {
    const state = this.state;
    this.#empty(state, point, this.now());
    this.#save(state);
  }

  /** Sửa một mỏ đang giữ. change(hold): trả về false thì thôi. */
  edit(point, change) {
    const state = this.state;
    if (change(state.holds[point.id]) === false) return false;
    this.#save(state);
    return true;
  }

  holdsOf = (characterId, state = this.state) => Object.entries(state.holds).filter(([, h]) => h.id === characterId).map(([id, hold]) => ({ point: WAR_POINTS.get(Number(id)), hold }));

  placeName = (point) => `${this.hostOf(point).name}`;

  // ---- Tài nguyên ----

  /** Tài nguyên của một mỏ trong times giờ. Mỏ cấp càng cao càng nhiều, luôn có tiền của sự kiện đang mở. */
  yieldOf(point, times = 1, time = this.now()) {
    const { level, boss, kind } = point;
    const base = monsterReward({ level });
    const reward = {};
    if (boss || kind === KIND.SILVER) reward.silver = base.silver;
    if (boss || kind === KIND.ARCANA) reward.arcana = base.arcana * 4;
    if (!boss && kind === KIND.EXP) Object.assign(reward, { exp: base.exp * 8, cards: Math.round(base.cards / 5) });
    const { festivals, items } = this.game.data;
    const coins = Math.round(6 + Math.max(0, level - 60) / 4) * (boss ? 2 : 1);
    const found = [
      ...(festivals.length ? [[festivalAt(festivals, time).coin, coins]] : []),
      ...(boss ? [[SCROLLS.find(([from]) => level >= from)[1], 1], [JADE, 3]] : []),
    ].filter(([id]) => items.has(id));
    return { reward: Object.fromEntries(Object.entries(reward).map(([k, v]) => [k, v * times])), items: found.map(([id, count]) => [id, count * times]) };
  }

  firstClear = (point) => this.yieldOf(point, FIRST_CLEAR);
  /** Đổi [[mã, số lượng]] hoặc { mã: số lượng } thành danh sách vật phẩm. */
  itemsOf = (items) => (Array.isArray(items) ? items : Object.entries(items)).map(([id, count]) => ({ item: this.game.data.items.get(Number(id)), count })).filter((i) => i.item);

  // ---- Sổ của từng người ----

  /** Sổ của một người chơi { state, save }, kể cả khi họ không ở trong game. */
  ledgerOf(characterId) {
    const online = this.game.players().find((s) => s.character.id === characterId && s.war);
    if (online) return online.war;
    const features = new Features(characterId);
    const state = loadLedger(features);
    return { state, save: () => features.set(FEATURE, state) };
  }

  #report(characterId, text) {
    const ledger = this.ledgerOf(characterId);
    ledger.state.reports = [...ledger.state.reports, text].slice(-5);
    ledger.save();
  }

  // ---- Theo giờ ----

  /** Tính bù mọi việc đã tới giờ ở những mỏ người chơi đang giữ. */
  settle(time = this.now()) {
    const state = this.state;
    let changed = false;
    for (const [id, hold] of Object.entries(state.holds)) {
      const point = WAR_POINTS.get(Number(id));
      while (state.holds[id] && hold.since + (hold.step + 1) * NEXT_STEP <= time) {
        hold.step += 1;
        this.#step(state, point, hold, hold.since + hold.step * NEXT_STEP);
        changed = true;
      }
    }
    if (changed) this.#save(state);
  }

  /** Giờ chẵn thì ra tài nguyên, giờ rưỡi thì có thể có bot tới cướp. */
  #step(state, point, hold, time) {
    if (hold.step % 2) return this.#raid(state, point, hold, time);
    const { state: ledger, save } = this.ledgerOf(hold.id);
    rollDay(ledger, time);
    put(ledger.day === dayOf(time) ? ledger.today : ledger.mail, this.yieldOf(point, point.boss ? this.bonusAt(time) : 1, time));
    save();
    if (hold.step < HOLD_HOURS * 2) return undefined;
    this.#empty(state, point, time);
    return this.#report(hold.id, `Mỏ của ${this.placeName(point)} đã giữ đủ ${HOLD_HOURS} giờ nên phải trả lại.`);
  }

  #raid(state, point, hold, time) {
    if (time < hold.since + PROTECT_MS + hold.peace || this.random() >= RAID_CHANCE) return;
    const bot = this.game.arenaBots.get(this.#botFor(point, this.#turnOf(point, time) + hold.step));
    const garrison = this.#garrison(hold);
    const ledger = this.ledgerOf(hold.id);
    if (garrison.length) {
      const red = garrison.map((spec) => ({ ...spec, startHp: Math.max(1, Math.round((spec.hp * ledger.state.defence) / 100)) }));
      const battle = new Battle({ red, blue: this.game.arenaBots.fighters(bot.rank), data: this.game.data, random: this.random });
      if (battle.finish() !== BLUE_WIN) {
        ledger.state.defence = Math.max(1, Math.round((1 - battle.redLoss) * 100));
        ledger.save();
        this.#report(hold.id, `${bot.name} tới cướp mỏ của ${this.placeName(point)} nhưng thủ quân của bạn đã chặn được.`);
        return;
      }
    }
    this.#empty(state, point, time);
    this.#report(hold.id, `${bot.name} đã cướp mỏ của ${this.placeName(point)}${garrison.length ? '' : ' vì không có thủ quân'}.`);
  }
}
