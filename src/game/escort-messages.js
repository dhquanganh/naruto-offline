import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';

const writeLand = (w, { id, name }, seconds = 0) => w.ints(id, seconds, 0).str(name);

/** Bảng Đại hải trình: số lượt, giá về ngay, các tuyến, các đảo và các loại thuyền. */
export function escortInfo({ escorts, robberies, fastPrice, paths, lands, ships }) {
  const w = new BinaryWriter().ints(escorts, robberies, fastPrice);
  w.list(paths, (_, p) => w.int(p.id).list(p.legs, (__, [land, seconds]) => writeLand(w, lands.find((l) => l.id === land), seconds)));
  w.list(lands, (_, land) => writeLand(w, land)).list(ships, (_, s) => w.int(s.item).str(s.name));
  return [S2C.ESCORT_INFO, w.end()];
}

const NO_SHIP = { guid: '', name: '', ship: 0, path: 0, treasure: 0, start: 0, robbed: 0, level: 0, guard: '' };
const writeShip = (w, s) => w.str(s.guid).str(s.name).ints(s.ship, s.path, s.treasure, s.start, s.robbed).str(s.guardGuid ?? '').str(s.guard ?? '').int(s.level).str(s.guild ?? '');
/** own: thuyền của người chơi, null nếu đang ở bến; others: thuyền của người khác. */
export const escortShips = (own, others) => [S2C.ESCORT_SHIPS, writeShip(new BinaryWriter(), own ?? NO_SHIP).list(others, writeShip).end()];

/** Một vụ cướp vừa xong. seq là mã bản ghi trận đấu, bản offline không có. */
export const escortRobbed = ({ attacker, defender, won }) => [
  S2C.ESCORT_ROBBED, new BinaryWriter().str(attacker.guid).str(defender.guid).str(attacker.name).str(defender.name).int(0).bool(won).end(),
];
/** Người được mời trả lời có đi hộ tống không. */
export const guardAnswer = (agreed) => [S2C.GUARD_ANSWER, { result: agreed, type: 0 }];
export const escortCounts = (guid, robberies, escorts) => [S2C.ESCORT_COUNTS, new BinaryWriter().str(guid).ints(robberies, escorts, 0).end()];
