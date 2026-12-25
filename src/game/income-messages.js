import { twoDigits } from './calendar.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { writeAward } from './messages.js';

/** Trạng thái một phần thưởng: chưa đạt, nhận được, đã nhận. */
export const PRIZE = { LOCKED: 0, READY: 1, TAKEN: 2 };
/** Trạng thái một hoạt động: đang diễn ra, đã kết thúc. */
export const RUN = { ON: 0, OVER: 1 };

/** Client cắt chuỗi này theo vị trí nên phải đúng dạng "2026-12-25 20:00:00". */
function clientTime(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${twoDigits(d.getMonth() + 1)}-${twoDigits(d.getDate())} ${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}:${twoDigits(d.getSeconds())}`;
}

/** row: { mark, state, name, values, reward, items } */
const writeRank = (itemMsg) => (w, r) => writeAward(w.ints(r.mark, r.state).str(r.name).list(r.values, (_, v) => w.int(v)), r.reward ?? {}, r.items ?? [], itemMsg.writeItem);
const writeGoal = (itemMsg) => (w, g) => writeAward(w.ints(g.mark, g.state, g.value), g.reward ?? {}, g.items ?? [], itemMsg.writeItem);

/**
 * Một hoạt động, đọc bởi Income.parserBinary của client. place: hạng của mình; values: số của mình; starts, prizeAt, ends: thời điểm;
 * ranks: bảng xếp hạng; specials: giải của ba hạng đầu; goals: các mốc.
 */
export function writeIncome(w, { id, place = 0, values = [], starts = 0, prizeAt = 0, ends = 0, state = RUN.ON, ranks = [], specials = [], goals = [], name = '' }, itemMsg) {
  w.ints(id, place).list(values, (_, v) => w.int(v)).str('').int(0).str(clientTime(starts)).str(clientTime(prizeAt)).str(clientTime(ends)).int(state);
  return w.list(ranks, writeRank(itemMsg)).list(specials, writeRank(itemMsg)).list(goals, writeGoal(itemMsg)).str(name);
}

/** Mọi hoạt động, chia thành nhiều gói cho nhẹ: client ghép lại khi nhận tới gói cuối. */
export function incomeList(incomes, itemMsg, perPacket = 4) {
  const count = Math.max(1, Math.ceil(incomes.length / perPacket));
  return Array.from({ length: count }, (_, i) => [
    S2C.INCOMES, new BinaryWriter().ints(i + 1, count).list(incomes.slice(i * perPacket, (i + 1) * perPacket), (w, income) => writeIncome(w, income, itemMsg)).end(),
  ]);
}
export const incomeChanged = (income, itemMsg) => [S2C.INCOME_CHANGED, writeIncome(new BinaryWriter(), income, itemMsg).end()];

const writePeakRow = (w, r) => w.int(r.rank).str(r.name).ints(r.level, r.value);
/** Một trang của bảng đỉnh cao. prizes: { top, ranks, free }, mỗi phần { state, reward, items }. */
export function peakList({ id, starts, ends, claimFrom, claimTo, rows, mine, prizes }, itemMsg) {
  const seconds = (time) => Math.floor(time / 1000);
  const w = new BinaryWriter().ints(id, seconds(starts), seconds(ends), seconds(claimFrom), seconds(claimTo)).list(rows, writePeakRow);
  writePeakRow(w, mine);
  for (const p of [prizes.top, prizes.ranks, prizes.free]) writeAward(w, p.reward ?? {}, p.items, itemMsg.writeItem);
  return [S2C.PEAK_LIST, w.ints(prizes.top.state, prizes.ranks.state, prizes.free.state).end()];
}
