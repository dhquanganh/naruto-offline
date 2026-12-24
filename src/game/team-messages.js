import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';

export const skillInfo = ({ skills, arts, equipped, appr }) => [S2C.SKILL_INFO, { skills, uniques: arts, usedUniques: equipped, appr }];

const OWNED = 0;
const AVAILABLE = 1;

/** ninja: { id, school, owned, next, unlocked, skills: [{ id, level }] }. unlocked: đã qua phó bản mà bảng chiêu mộ yêu cầu. */
function writeNinja(w, n) {
  w.ints(n.id, n.owned ? OWNED : AVAILABLE, 0).bool(false);
  w.list(n.skills, (_, s) => w.ints(s.id, s.level));
  w.bool(true).int(n.next).bool(n.unlocked); // cờ mở khóa chung, mã khi thăng cấp, đã qua phó bản yêu cầu
}

/** Từ điển nhẫn giả của client. Phải có cả dạng kế tiếp của đồng đội, nếu không bảng Chiêu mộ không mở được. */
export const ninjaCatalog = (ninjas) => [S2C.NINJA_CATALOG, new BinaryWriter().list(ninjas, writeNinja).end()];

/** Danh sách cho bảng Đội hình và Chiêu mộ. counts: số đồng đội theo hạng [C, B, A, S]. */
export function recruitList(counts, ninjas, waits = [0, 0, 0]) {
  const w = new BinaryWriter().ints(...counts);
  for (const school of [0, 1, 2]) {
    w.list(ninjas.filter((n) => n.school === school), writeNinja);
  }
  w.ints(...waits); // số giây chờ của ba bàn rút thẻ, xem club.js
  return [S2C.RECRUIT_LIST, w.end()];
}

export const recruitResult = (id) => [S2C.RECRUIT_RESULT, { rst: 0, fightid: id, type: OWNED, expire: 0 }];
export const formationSet = () => [S2C.FORMATION_SET, { rst: 0 }];
export const formationUnset = () => [S2C.FORMATION_UNSET, { rst: 0 }];

// ---- Câu lạc bộ Nhẫn giả ----

/** cards: [{ pos, ninja, count }], ninja như writeNinja; price: giá một lượt, 0 là miễn phí; wait: số giây chờ lượt miễn phí. */
export function clubCards({ type, state, removePrice, points, price, cards, wait }) {
  const w = new BinaryWriter().ints(type, state, removePrice, points, price);
  w.list(cards, (_, c) => {
    writeNinja(w.int(c.pos), c.ninja);
    w.int(c.count);
  });
  return [S2C.CLUB_CARDS, w.int(wait).end()];
}
export const clubDiscarded = (pos, type) => [S2C.CLUB_DISCARDED, new BinaryWriter().ints(pos, type).end()];
export function clubPicked(pos, ninja, count) {
  const w = new BinaryWriter().int(pos);
  writeNinja(w, ninja);
  return [S2C.CLUB_PICKED, w.int(count).end()];
}
export const clubPrize = (picks, needed, rank) => [S2C.CLUB_PRIZE, new BinaryWriter().ints(picks, needed, rank).end()];
