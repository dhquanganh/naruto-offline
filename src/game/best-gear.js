import { ITEM } from './data/tables.js';
import { EQUIP_SLOTS, knownProp } from './equipment.js';

/** Loại ngọc nên đính trước, theo lực chiến: máu, công, thủ, thủ đặc biệt, giảm sát thương, công đặc biệt. */
const GEM_ORDER = [3, 45, 47, 21, 114, 13];
const SHORTLIST = 8; // số món mỗi ô được đem thử khi đã có cả bộ

/** Bộ ngọc mạnh nhất cho một món có chừng này lỗ. */
export function bestGems(sockets, data) {
  const gems = [...data.items.values()].filter((i) => i.type === ITEM.GEM && knownProp(i.prop.type)).sort((a, b) => a.level - b.level);
  const strongest = [...new Map(gems.map((g) => [g.family, g])).values()]; // mỗi loại chỉ đính được một viên
  const order = ({ prop }) => (GEM_ORDER.includes(prop.type) ? GEM_ORDER.indexOf(prop.type) : GEM_ORDER.length);
  return strongest.sort((a, b) => order(a) - order(b)).slice(0, sockets).map((g) => g.id);
}

/** Một món đã nâng hết mức mà nhân vật cấp này nâng được. */
export const upgraded = (item, level, data) => ({ level, quality: Math.max(...item.qualities), gems: bestGems(item.sockets ?? 0, data) });

/**
 * Sáu món cho lực chiến cao nhất với một người: thử từng món riêng lẻ, thử trọn từng bộ, rồi đổi dần từng ô tới khi không khá hơn.
 * Trả về mảng vật phẩm theo ô, ô không có gì hợp cấp thì là undefined.
 */
export function bestSet(team, fighterId, level, data) {
  const usable = [...data.items.values()].filter((i) => i.type === ITEM.EQUIP && i.useLevel <= level && i.slot < EQUIP_SLOTS);
  const gems = new Map([...new Set(usable.map((i) => i.sockets ?? 0))].map((sockets) => [sockets, bestGems(sockets, data)]));
  const piece = (item) => ({ item, level, quality: Math.max(...item.qualities), gems: gems.get(item.sockets ?? 0) });
  const scoreOf = team.scorerOf(fighterId);
  const score = (set) => scoreOf(set.filter(Boolean).map(piece));
  const ranked = Array.from({ length: EQUIP_SLOTS }, (_, slot) => usable.filter((i) => i.slot === slot).map((item) => ({ item, score: score([item]) })).sort((a, b) => b.score - a.score).map((r) => r.item));
  const single = ranked.map(([first]) => first);
  const suits = [...Map.groupBy(usable.filter((i) => i.suit), (i) => i.suit).values()].map((items) => single.map((own, slot) => items.find((i) => i.slot === slot) ?? own));

  let best = single;
  let top = score(best);
  const tryOn = (set) => {
    const value = score(set);
    if (value <= top) return false;
    [best, top] = [set, value];
    return true;
  };
  for (const set of suits) tryOn(set);
  for (let better = true; better;) {
    better = false;
    ranked.forEach((items, slot) => { for (const item of items.slice(0, SHORTLIST)) if (item !== best[slot] && tryOn(best.with(slot, item))) better = true; });
  }
  return best;
}
