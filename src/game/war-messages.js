import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { MAX_LEVEL } from './formulas.js';
import { writeAward } from './messages.js';

const seconds = (time) => Math.floor(time / 1000);
const HELD = 1;

/** villages: [{ id, name, level, to, ready }], ready: đã hạ hết các mỏ của làng trước. */
export const warVillages = (villages) => [S2C.WAR_VILLAGES, new BinaryWriter().list(villages, (w, v) => w.int(v.id).str(v.name).ints(v.level, v.level, v.to).bool(v.ready)).end()];

/** info: { point, name, appr, occupant, hp, cleared, prize }. occupant: xem WarMap.occupant. */
const writePoint = (w, { point, name, appr, occupant, hp, cleared, prize }, writeItem) => {
  w.int(point.id).str(name).ints(point.level, point.level, MAX_LEVEL, appr).str(occupant?.name ?? '').ints(occupant ? HELD : 0, point.before);
  w.float(hp).int(Number(cleared)).ints(occupant ? seconds(occupant.since) : 0, occupant ? seconds(occupant.peace) : 0);
  return writeAward(w, prize.reward, prize.items, writeItem).str(occupant?.guid ?? '').bool(point.boss);
};
export const warPoints = (points, { writeItem }) => [S2C.WAR_POINTS, new BinaryWriter().list(points, (w, p) => writePoint(w, p, writeItem)).end()];
export const warPoint = (point, { writeItem }) => [S2C.WAR_POINT, writePoint(new BinaryWriter(), point, writeItem).end()];

/** slots: năm ô mỏ [{ open, price, held }], held: { point, name, village, defended } hoặc undefined. */
const writeSlots = (w, slots) => w.list([...slots.entries()], (_, [pos, { open, price, held }]) =>
  w.ints(held?.point.id ?? 0, pos).bool(open).bool(Boolean(held?.defended)).int(price).str(held?.name ?? '').str(held?.village ?? ''));
export const warSlots = (slots) => [S2C.WAR_SLOTS, writeSlots(new BinaryWriter(), slots).end()];

const writeGarrison = (w, garrison) => w.list([...garrison.entries()].filter(([, id]) => id), (_, [i, id]) => w.ints(i + 1, id));
/** mines: [{ info, garrison }] */
export const warMines = (mines, slots, { writeItem }) => {
  const w = new BinaryWriter().list(mines, (_, m) => writePoint(_, m.info, writeItem));
  w.list(mines, (_, m) => writeGarrison(_.int(m.info.point.id), m.garrison));
  return [S2C.WAR_MINES, writeSlots(w, slots).end()];
};
/** busy: [{ pointId, ninjaId }] mọi nhẫn giả đang giữ mỏ ở bất cứ đâu. */
export const warGarrison = (pointId, garrison, busy) => [
  S2C.WAR_GARRISON, writeGarrison(new BinaryWriter().int(pointId), garrison).list(busy, (w, b) => w.ints(b.pointId, b.ninjaId)).end(),
];

export const warStatus = ({ defence, life, tokens, tokenUses, defenceUses }) => [S2C.WAR_STATUS, new BinaryWriter().float(defence).float(life).ints(tokens, tokenUses, defenceUses).end()];
/** Hai lời nhắc ở góc màn hình: còn ô mỏ trống, có mỏ chưa có thủ quân. */
export const warMonitor = (emptySlot, undefended) => [S2C.WAR_MONITOR, new BinaryWriter().bool(emptySlot).bool(undefended).end()];
export const warToday = ({ reward, items }, { writeItem }) => [S2C.WAR_TODAY, writeAward(new BinaryWriter(), reward, items, writeItem).end()];
export const warOpened = () => [S2C.WAR_OPENED, {}];

const PRIZE_KINDS = 21;
/** Hộp thư thưởng của game có 21 loại; bản này dùng: "Phần thưởng Hoang mạc Lục Đạo", "Gói sự kiện", tài nguyên Đại chiến Nhẫn giả, danh dự và cấm địa của bang, bảng hoa, giải đấu liên server. */
const PRIZE_AT = { desert: 2, akatsuki: 3, honor: 7, tournament: 8, zone: 12, war: 13, flowersSent: 17, flowersGot: 18 };
export const allPrizes = (counts) => [
  S2C.ALL_PRIZES, new BinaryWriter().ints(...Array.from({ length: PRIZE_KINDS }, (_, i) => counts[Object.keys(PRIZE_AT).find((kind) => PRIZE_AT[kind] === i)] ?? 0)).end(),
];
