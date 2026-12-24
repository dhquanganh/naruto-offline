import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { writeAward } from './messages.js';

/** Trạng thái một đối thủ trong bảng: có thể gặp, đã thua, sẽ gặp ở cửa kế tiếp (client quay vòng rồi dừng ở người này). */
export const FOE_STATE = { WAITING: 0, BEATEN: 1, NEXT: 2 };

/**
 * Giống EliteDuplicate.parseBinary của client.
 * e: { id, name, level, background, open, passed, done, cleared, claimed, resets, foes: [{ id, state }], prizes, passPrize, canSweep, left }
 */
function writeElite(w, e, writeItem) {
  w.int(e.id).str(e.name).bool(e.passed).bool(e.done).bool(e.open).ints(e.level, e.background, e.resets);
  w.list(e.foes, (_, f) => w.ints(f.id, f.state));
  w.list([...e.prizes.entries()], (_, [i, p]) => writeAward(w, p.reward, p.items, writeItem).bool(e.claimed > i));
  w.int(e.cleared + 1);
  writeAward(w, e.passPrize.reward, e.passPrize.items, writeItem).bool(e.done);
  return w.bool(e.canSweep).int(e.left);
}

export const eliteInfo = (elites, resets, { writeItem }) => [
  S2C.ELITE_INFO,
  new BinaryWriter().list(elites, (w, e) => writeElite(w, e, writeItem)).int(resets).end(),
];

/** next: phó bản kế tiếp có thể càn quét { id, left, name }. */
export const sweepStarted = ({ id, left, round, next }) => [
  S2C.ELITE_SWEEP_STARTED,
  new BinaryWriter().ints(id, left, 0, round, next.id, next.left).str(next.name).end(),
];
export const sweepSpoils = (reward, items, { writeItem }) => [S2C.ELITE_SWEEP_SPOILS, writeAward(new BinaryWriter(), reward, items, writeItem).end()];
const STAGE_PRIZE = 0;
const PASS_PRIZE = 1;
/** round: số thứ tự cửa. isPass: thưởng qua trọn phó bản. */
export const sweepPrize = (round, isPass, { reward, items }, { writeItem }) => [
  S2C.ELITE_SWEEP_PRIZE,
  writeAward(new BinaryWriter().ints(isPass ? PASS_PRIZE : STAGE_PRIZE, round), reward, items, writeItem).end(),
];
export const sweepStopped = () => [S2C.ELITE_SWEEP_STOPPED, Buffer.alloc(0)];

/**
 * Quyền lợi VIP theo VipPropertySrvPtl. Bản offline không có VIP, chỉ dùng gói này để cho đặt lại phó bản tinh anh.
 */
export function vipProperties({ resetElite }) {
  const w = new BinaryWriter().ints(0, 0, 0, 0, 0).bool(false).ints(0, 0, 0, 0);
  for (let i = 0; i < 7; i += 1) w.bool(false);
  w.int(0).bool(false).int(0).bool(false).bool(false).int(0);
  w.bool(false).bool(false).bool(false).int(0).bool(false).ints(resetElite, 0);
  w.bool(false).bool(false).int(0).bool(false).ints(0, 0, 0);
  return [S2C.VIP, w.bool(false).bool(false).bool(false).end()];
}
