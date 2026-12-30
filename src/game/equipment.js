import { STAT_FUNCS } from './battle/buffs.js';
import { combine, suitTrait } from './battle/traits.js';
import { ITEM } from './data/tables.js';
import { battleScore } from './formulas.js';

export const EQUIP_SLOTS = 6;

/** Phẩm chất theo số phần trăm cộng thêm. Client hiện là C, B, A, S, SS, SSS. */
const QUALITY_WEIGHT = { 0: 40, 5: 27, 8: 16, 12: 10, 15: 5, 20: 2 };

export function rollQuality({ qualities }, random = Math.random) {
  const total = qualities.reduce((sum, q) => sum + QUALITY_WEIGHT[q], 0);
  let left = random() * total;
  return qualities.find((q) => (left -= QUALITY_WEIGHT[q]) < 0) ?? qualities[0];
}

export const propAt = (prop, level) => Math.round(prop.base + prop.growth * level);

/** ƯỚC LƯỢNG: bảng dữ liệu chỉ có hệ số theo bậc trang bị, không có giá bạc. */
export const strengthenCost = ({ costFactor }, level) => Math.round(75 * (level + 1) * Math.sqrt(costFactor / 3));

const gemTables = new WeakMap();
/** Viên ngọc của một họ ở một cấp, undefined nếu không có. */
export function gemAt({ items }, family, level) {
  if (!gemTables.has(items)) gemTables.set(items, new Map([...items.values()].filter((i) => i.type === ITEM.GEM).reverse().map((i) => [`${i.family}/${i.level}`, i])));
  return gemTables.get(items).get(`${family}/${level}`);
}

/** Tổng số bạc đã bỏ ra để cường hóa tới cấp này. */
export function strengthenSpent(item, level) {
  let spent = 0;
  for (let i = 0; i < level; i += 1) spent += strengthenCost(item, i);
  return spent;
}

const REFUND = 0.6;
const RESALE = 0.8; // theo ghi chú trong bảng vật phẩm
/** Giá bán một món cho cửa hàng, kèm lại một phần bạc đã cường hóa. */
export function resalePrice(item, level = 0) {
  return Math.max(1, Math.floor(item.price * RESALE)) + Math.floor(strengthenSpent(item, level) * REFUND);
}

// ---- Bộ trang bị ----

const range = (first, count) => Array.from({ length: count }, (_, i) => first + i);
/** Mã bộ -> các thiên phú của bộ. Client không có bảng này; ghép theo tên và số món ghi trong bảng thiên phú. */
const SUITS = {
  102: range(10011, 2), 103: range(10021, 2), 104: range(10031, 2), 105: range(10041, 2), 133: range(10051, 3),
  106: range(10061, 2), 107: range(10071, 2), 108: range(10081, 2), 109: range(10091, 2),
  9011: [9011, ...range(9018, 4)], 9012: [9012, ...range(9023, 4)], 9013: [9013, ...range(9028, 4)],
  9017: range(9034, 5), 9018: range(9040, 5), 9019: range(9046, 5),
  ...Object.fromEntries(range(5101, 7).map((suit, i) => [suit, range(11001 + i * 10, 3)])),
};
/** Bộ 100803 dùng thiên phú 100802-100805, bộ 100804 dùng 100812-100815, bộ 100805 dùng 100822-100825. */
const tieredSuit = (suit) => range(Math.floor(suit / 10) * 10 + ((suit % 10) - 3) * 10 + 2, 4);
export const talentsOf = (suit) => SUITS[suit] ?? (suit > 100_000 ? tieredSuit(suit) : [suit]);

const suitCache = new WeakMap();
/** Thông tin một bộ: tên, các món, và hiệu ứng theo số món đang mặc. null nếu trang bị không thuộc bộ nào. */
export function suitOf(item, data) {
  if (!item.suit) return null;
  if (!suitCache.has(data)) suitCache.set(data, new Map());
  const cache = suitCache.get(data);
  if (!cache.has(item.suit)) {
    const effects = talentsOf(item.suit).map((id) => data.talents.get(id)).filter(Boolean).map((talent) => ({ talent, ...suitTrait(talent) }));
    const items = [...data.items.values()].filter((i) => i.suit === item.suit).map((i) => i.id);
    cache.set(item.suit, effects.length ? { name: effects[0].talent.name, items, effects } : null);
  }
  return cache.get(item.suit);
}

// ---- Chỉ số ----

const OWN_STATS = { 3: ['hp'], 5: ['chakra'], 37: ['body'], 39: ['ninjutsu'], 41: ['genjutsu'], 43: ['special'] };
/** Mã chỉ số của client -> tên chỉ số trong server. */
export const statsOfProp = (type) => OWN_STATS[type] ?? ((type % 2 && STAT_FUNCS.get(type)?.stats) || []);
const RATE = 10_000;
/** Khống chế, câm lặng, mất máu và kỹ năng bị động không phải chỉ số mà là tỉ lệ dùng lúc ra trận, bảng của game tính trên 10.000. */
const TRAIT_OF_PROP = { 1101: 'controlHit', 1103: 'resistControl', 1105: 'silenceHit', 1107: 'resistSilence', 1111: 'passiveChance', 1123: 'resistBleed' };
/** Phần thiên phú trong một danh sách thuộc tính, mỗi dòng một túi. */
export const traitsOfProps = (props) => props.filter(({ type }) => TRAIT_OF_PROP[type]).map(({ type, value }) => ({ [TRAIT_OF_PROP[type]]: value / RATE }));
/** Một danh sách thuộc tính đáng giá bao nhiêu lực chiến. Các tỉ lệ (bạo kích, né...) không nằm trong lực chiến nên tính nhẹ hơn. */
export function propsPower(props) {
  const stats = { hp: 0, attack: [0, 0, 0], defense: [0, 0, 0], specialAttack: 0, specialDefense: 0 };
  let rates = 0;
  for (const { type, value } of props) {
    for (const stat of statsOfProp(type)) {
      const [, group, index] = /^(attack|defense)(\d)$/.exec(stat) ?? [];
      if (group) stats[group][index] += value;
      else if (stat in stats) stats[stat] += value;
      else rates += value;
    }
  }
  return battleScore(stats) + rates / 4;
}
/** Ngọc đặc biệt: mã -> tỉ lệ được cộng, giá trị trong bảng tính trên 10.000. */
const GEM_TRAITS = { 101: ['resistControl', 1], 113: ['skillTaken', -1], 114: ['damageTaken', -1], 1111: ['passiveChance', 1] };
/** Ngọc cộng thẳng chỉ số, không phải ngọc đặc biệt. */
export const ordinaryGem = (type) => statsOfProp(type).length > 0;
/** Server có hiểu loại chỉ số này không. */
export const knownProp = (type) => ordinaryGem(type) || type in GEM_TRAITS;

/** Những thuộc tính của bộ trang bị được cộng thẳng vào chỉ số, phần còn lại là thiên phú. */
const FLAT = new Set(['hp', 'speed', 'specialAttack', 'attack0', 'attack1', 'attack2', 'chakra']);

/**
 * Tổng tác dụng của những món một người đang mặc.
 * bonus: chỉ số cộng thẳng; traits: thiên phú (hút máu, tỉ lệ phần trăm...); effects: hiệu ứng đủ món đang bật.
 */
export function wornEffects(worn, data) {
  const bonus = {};
  let traits = {};
  const effects = [];
  const add = (bag, key, value) => { bag[key] = (bag[key] ?? 0) + value; };
  const slotsBySuit = new Map();
  for (const { item, level, quality, gems } of worn) {
    for (const prop of item.props) {
      const value = propAt(prop, level);
      for (const stat of statsOfProp(prop.type)) add(bonus, stat, value + Math.ceil((value * quality) / 100));
    }
    for (const id of gems) {
      const { prop } = data.items.get(id);
      for (const stat of statsOfProp(prop.type)) add(bonus, stat, prop.value);
      if (GEM_TRAITS[prop.type]) traits = combine(traits, { [GEM_TRAITS[prop.type][0]]: (GEM_TRAITS[prop.type][1] * prop.value) / 10_000 });
    }
    if (item.suit) slotsBySuit.set(item.suit, [...(slotsBySuit.get(item.suit) ?? []), item]);
  }
  for (const items of slotsBySuit.values()) {
    for (const effect of suitOf(items[0], data)?.effects ?? []) {
      if (items.length < effect.pieces) continue;
      effects.push(effect);
      for (const [key, value] of Object.entries(effect.traits)) {
        if (FLAT.has(key)) add(bonus, key, value);
        else traits = combine(traits, { [key]: value });
      }
    }
  }
  return { bonus, traits, effects };
}
