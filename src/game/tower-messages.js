import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { writeAward } from './messages.js';

/** foes: quái của tầng đang đứng { id, name, level }. Client tự đọc phần thưởng từng tầng trong losttower.xml. */
export function towerState({ hp, floor, best, foes, top, resets, resetPrice, bought, healPrice }) {
  const w = new BinaryWriter().ints(hp, floor, best, floor);
  writeAward(w, {}, [], null);
  w.list(foes, (_, f) => w.str(f.name).ints(f.level, f.id));
  return [S2C.TOWER, w.int(0).ints(top, resets, resetPrice, bought, healPrice).end()]; // 0: rương mốc, client không vẽ
}
export const towerRecords = (records) => [S2C.TOWER_RECORDS, new BinaryWriter().list(records, (w, r) => w.str(r.name).int(r.floor)).end()];
export function towerAuto(floor, won, reward, items, { writeItem }) {
  const w = new BinaryWriter().int(floor).bool(won);
  writeAward(w, reward, items, writeItem);
  return [S2C.TOWER_AUTO, w.end()];
}
