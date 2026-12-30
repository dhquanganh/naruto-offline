import * as boostModel from '../models/boost.model.js';
import { statsOfProp, traitsOfProps } from './equipment.js';
import { plainName } from './text.js';

export const BATTLE_EXP = 20_010;
export const QUEST_EXP = 20_011;
export const PERMANENT = 100;
const SECONDS_MAX = 2 ** 31 - 1; // client đọc thời gian còn lại bằng số nguyên 32 bit
const FOREVER = 50 * 365 * 86_400_000;
export const LOOK = 20_001; // mượn hình nhẫn giả khác, xem transform.js
const PET = 20_002; // thú đi theo trên bản đồ
const known = ({ type }) => statsOfProp(type).length > 0 || traitsOfProps([{ type, value: 1 }]).length > 0 || [BATTLE_EXP, QUEST_EXP, LOOK, PET].includes(type);
/** Bùa này có tác dụng gì trong bản offline không. */
export const boostWorks = (boost) => Boolean(boost?.seconds && boost.effects.some(known));

/** Bot dùng được những bùa nào: trừ bùa mượn hình nhẫn giả khác, vì bot đã có hình biến thân riêng. */
export const isBotBoost = (boost) => boostWorks(boost) && !boost.retired && !boost.effects.some((e) => e.type === LOOK);

/** Bùa tăng sức có thời hạn của một người chơi, có tác dụng với cả đội. */
export class Boosts {
  constructor(session, { store = boostModel, now = Date.now } = {}) {
    Object.assign(this, { session, store, now });
    this.characterId = session.character.id;
    this.data = session.game.data.boosts;
    this.active = store.list(this.characterId).filter((b) => this.data.has(b.id));
    for (const b of this.active) if (session.transform?.isForever?.(b.id)) this.#renew(b);
    this.expire();
  }

  /** Gia hạn mỗi lần vào game cho bùa không bao giờ hết. */
  #renew(entry) {
    entry.endsAt = this.now() + this.#length(this.data.get(entry.id));
    this.store.save(this.characterId, entry);
  }

  #length = (boost) => (boost.timing === PERMANENT ? FOREVER : boost.seconds * 1000);

  /** Bỏ những bùa hết hạn. Trả về true nếu có thay đổi. */
  expire() {
    const ended = this.active.filter((b) => b.endsAt <= this.now());
    for (const b of ended) this.#drop(b.id);
    return ended.length > 0;
  }

  #drop(id) {
    this.active = this.active.filter((b) => b.id !== id);
    this.store.remove(this.characterId, id);
  }

  /** Các bùa đang dùng, left: số giây còn lại. */
  list = () => this.active.map((b) => ({ boost: this.data.get(b.id), left: Math.min(SECONDS_MAX, Math.max(0, Math.round((b.endsAt - this.now()) / 1000))) }));

  send() {
    this.session.send(this.session.game.itemMsg.boosts(this.session.insignia?.list() ?? this.list()));
  }

  /** Dùng một bùa. Trả về lý do nếu không dùng được. force: thay cả bùa mạnh hơn. */
  use(id, { force = false } = {}) {
    const boost = this.data.get(id);
    if (!boostWorks(boost)) return 'Tác dụng của bùa này thuộc phần chưa có trong bản offline.';
    const same = this.active.find((b) => this.data.get(b.id).kind === boost.kind);
    if (!force && same && this.data.get(same.id).level > boost.level) return 'Bạn đang có bùa cùng loại mạnh hơn.';
    const from = same?.id === id && boost.timing !== PERMANENT ? same.endsAt : this.now(); // dùng thêm cái giống hệt thì cộng thời gian
    if (same) this.#drop(same.id);
    const entry = { id, endsAt: from + this.#length(boost) };
    this.active.push(entry);
    this.store.save(this.characterId, entry);
    return null;
  }

  clear(id) {
    if (!this.active.some((b) => b.id === id)) return false;
    this.#drop(id);
    return true;
  }

  /** Thú đang đi theo { name, appr }, undefined nếu không có. */
  get pet() {
    for (const { id } of this.active) {
      const { name, effects } = this.data.get(id);
      const effect = effects.find((e) => e.type === PET);
      if (effect) return { name: plainName(name), appr: effect.value };
    }
    return undefined;
  }

  /** bonus: cộng thẳng vào chỉ số; traits: tỉ lệ phần trăm. */
  effects() {
    const bonus = {};
    const traits = {};
    const add = (bag, key, value) => { bag[key] = (bag[key] ?? 0) + value; };
    for (const { type, value } of this.#all()) {
      const stats = statsOfProp(type);
      // Khống chế, câm lặng... là tỉ lệ sẵn rồi: bảng của game ghi trên 10.000, buff tự tạo ghi phần trăm.
      for (const trait of traitsOfProps([{ type, value: value > 1 ? value : value * 10_000 }])) for (const [key, rate] of Object.entries(trait)) add(traits, key, rate);
      if (value > 1) for (const stat of stats) add(bonus, stat, value);
      else for (const stat of new Set(stats.map((s) => s.replace(/\d$/, '')))) add(traits, `${stat}Rate`, value);
    }
    return { bonus, traits };
  }

  #all = () => this.active.flatMap((b) => this.data.get(b.id).effects);
  #rate = (kind) => 1 + this.#all().filter((e) => e.type === kind).reduce((sum, e) => sum + (e.value > 1 ? e.value / 100 : e.value), 0);
  get battleExp() { return this.#rate(BATTLE_EXP); }
  get questExp() { return this.#rate(QUEST_EXP); }
}
