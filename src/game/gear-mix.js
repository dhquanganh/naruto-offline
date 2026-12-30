import { ITEM } from './data/tables.js';
import { FAMILY_MIXES, HERO_MIXES, MIX_SUITS, USUAL_MIX, YOUNG_BELOW, YOUNG_MIX } from './data/gear-mixes.js';
import { EQUIP_SLOTS } from './equipment.js';

/*
 * Phối đồ đỏ Lục Đạo cho bot. Mỗi bộ đồ đỏ có một hiệu ứng ngay từ món đầu tiên (độc của Manda, sát thương kỹ năng của Cóc...), nên mỗi bộ mặc một mảnh thì
 * hưởng được nhiều hiệu ứng cùng lúc, mạnh hơn hẳn mặc trọn một bộ. Lực chiến không tính những hiệu ứng đó, nên không chọn theo lực chiến được:
 * các cách phối trong data/gear-mixes.js là kết quả đo bằng trận đánh thật giữa các đội bot.
 */

/** Cách phối của một người. family: mã gốc của nhẫn giả; heroId: chỉ có với nhân vật chính. */
export const mixOf = ({ family, heroId }) => (heroId ? HERO_MIXES[heroId] : FAMILY_MIXES[family]) ?? USUAL_MIX;

/** growth: đã nâng được bao nhiêu phần, 1 là hết mức. Sáu món theo ô, null nếu bộ file game hay cấp này không có đủ. */
export function mixedSet(who, { level, growth }, data) {
  const [weapon, suits] = growth < YOUNG_BELOW ? YOUNG_MIX : mixOf(who);
  const set = [weapon, ...[...suits].map((letter, i) => MIX_SUITS[letter] + i)].map((id) => data.items.get(id));
  const fits = (item, slot) => item?.type === ITEM.EQUIP && item.slot === slot && item.useLevel <= level;
  return set.length === EQUIP_SLOTS && set.every(fits) ? set : null;
}

/** Đáng kiếm món nào trước, theo trận đánh thật: mảnh Tăng cường, Manda, Cóc, rồi vũ khí, rồi hai ô còn lại. */
const ORDER = [4, 1, 2, 0, 3, 5];
const FROM = 0.25; // nâng được chừng này phần thì bắt đầu có đồ đỏ
/** Người chưa nâng hết mức thì chỉ mới kiếm được vài món đồ đỏ. Trả về Map: ô -> món. */
export function redPieces(who, { level, growth }, data) {
  const set = mixedSet(who, { level, growth }, data);
  const count = Math.min(EQUIP_SLOTS, Math.max(0, Math.round((growth - FROM) * 12)));
  return new Map(set ? ORDER.slice(0, count).map((slot) => [slot, set[slot]]) : []);
}
