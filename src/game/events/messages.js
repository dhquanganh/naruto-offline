import { BinaryWriter } from '../codec.js';
import { S2C } from '../commands.js';
import { writeAward } from '../messages.js';

/* Gói tin của các sự kiện nhỏ. itemMsg: bộ ghi vật phẩm của server, xem item-messages.js. prize: { reward, items: [{ item, count }] }. */
const packet = () => new BinaryWriter();
export const seconds = (time) => Math.floor(time / 1000);
const award = (w, prize, itemMsg) => writeAward(w, prize.reward ?? {}, prize.items ?? [], itemMsg.writeItem);

// Nút trên màn hình chính.
export const realmButton = (on) => [S2C.REALM_BUTTON, packet().int(Number(on)).end()];
export const diceButton = (on) => [S2C.DICE_BUTTON, packet().int(Number(on)).end()];
export const thanksButton = (on) => [S2C.THANKS_BUTTON, packet().ints(0, Number(on)).end()];

// ---- Tìm mỹ vị ----

export const slotInfo = ({ score, insurance, buys }, { writeItem }) => [S2C.SLOT_INFO,
  packet().int(score).list([], () => {}).int(insurance).list(buys, (w, b) => writeItem(w.str(b.name), { item: b.item, count: 1 })).end()];
/** cells: ô dừng đầu tiên, rồi các ô quay thêm. */
export const slotResult = ({ cells: [first, ...more], score, insurance }) => [S2C.SLOT_RESULT, packet().ints(0, first).list(more, (w, c) => w.int(c)).ints(score, insurance).end()];
export const slotGuess = ({ big, score, insurance }) => [S2C.SLOT_GUESS, packet().ints(Number(big), score, insurance).end()];
export const slotClaimed = (score) => [S2C.SLOT_CLAIMED, packet().int(score).end()];
export const slotBought = ({ name, item }, { writeItem }) => [S2C.SLOT_BOUGHT, writeItem(packet().str(name), { item, count: 1 }).end()];

// ---- Lục Đạo Bí Cảnh ----

const writeWinner = (itemMsg) => (w, winner) => award(w.str(winner.name), winner.prize, itemMsg);
export const realmInfo = ({ starts, ends, blessPrice, soulPrice, cells, winners }, itemMsg) => {
  const w = packet().ints(seconds(starts), seconds(ends), blessPrice, soulPrice).list(cells, (_, c) => award(_, c, itemMsg)).list(winners, writeWinner(itemMsg));
  return [S2C.REALM_INFO, award(w, {}, itemMsg).end()];
};
export const realmState = ({ blessing, goldUsed, goldMax }) => [S2C.REALM_STATE, packet().ints(blessing, goldUsed, goldMax).end()];
export const realmStop = (cell) => [S2C.REALM_STOP, packet().int(cell).end()];
export const realmWinners = (winners, itemMsg) => [S2C.REALM_WINNERS, packet().list(winners, writeWinner(itemMsg)).end()];
export const realmWon = (prize, itemMsg) => [S2C.REALM_WON, award(packet(), prize, itemMsg).end()];

// ---- Tsunade cá cược ----

export const diceState = ({ waiting, streak, failed, keeps, turns, price }) => [S2C.DICE_STATE, packet().ints(Number(waiting), streak, Number(failed), 0, keeps, 0, turns, price).end()];
const NO_DICE = [0, 0, 0];
export const diceThrown = (win, mine, hers = NO_DICE) => [S2C.DICE_THROWN, packet().ints(Number(win), ...mine, ...hers).end()];
/** boxes: [{ id, state, items: [[mã, số lượng]] }] */
export const diceBoxes = (boxes) => [S2C.DICE_BOXES, packet().list(boxes, (w, b) => w.ints(b.id, b.state).list(b.items, (_, [id, count]) => w.ints(id, count))).end()];
export const diceRanking = (rows) => [S2C.DICE_RANKING, packet().list(rows, (w, r) => w.int(r.wins).str(r.name)).end()];
export const diceLog = (log) => [S2C.DICE_LOG, packet().list(log, (w, l) => w.ints(l.wins, seconds(l.at))).end()];
export const diceEnds = (time) => [S2C.DICE_ENDS, packet().int(seconds(time)).end()];

// ---- Tri ân VIP ----

export const thanksInfo = ({ states, starts, ends, packs }, itemMsg) => [S2C.THANKS_INFO,
  packet().int(0).list(states, (w, s) => w.int(s)).ints(seconds(starts), seconds(ends)).list(packs, (w, p) => w.int(p.price)).list(packs, (w, p) => award(w, p, itemMsg)).end()];
export const thanksDays = (days, itemMsg) => [S2C.THANKS_DAYS, packet().int(0).list(days, (w, d) => award(w.ints(d.day, d.state), d, itemMsg)).end()];
export const thanksState = (level, state) => [S2C.THANKS_STATE, packet().ints(0, level, state).end()];

// ---- Quà lưu trang ----

export const bookmarkGift = (prize, itemMsg) => [S2C.BOOKMARK_GIFT, (prize ? award(packet().bool(true), prize, itemMsg) : packet().bool(false)).end()];

// ---- Bảng hoa ----

export const flowerButton = (on) => [S2C.FLOWER_BUTTON, packet().bool(on).end()];
/** rows: [{ name, count, rank, least, prize }] */
const writeFlowerRows = (w, rows, itemMsg) => w.list(rows, (_, r) => award(w.str(r.name).ints(r.count, r.rank, r.least), r.prize, itemMsg));
const writeFlowerLog = (w, log) => w.list(log, (_, l) => w.str(l.name).int(l.count));
/** bouquets: [{ item, level, price, prize }]; left: mỗi loại còn gửi được mấy lần hôm nay. */
export const flowerInfo = ({ starts, now, ends, left, bouquets, sent, got, sentLog, gotLog }, itemMsg) => {
  const w = packet().ints(seconds(starts), seconds(now), seconds(ends)).list(left, (_, n) => _.int(n));
  w.list(bouquets, (_, b) => award(w.ints(b.item, b.level, b.price), b.prize, itemMsg));
  writeFlowerRows(w, sent, itemMsg);
  writeFlowerRows(w, got, itemMsg);
  writeFlowerLog(w, sentLog);
  return [S2C.FLOWER_INFO, writeFlowerLog(w, gotLog).end()];
};
export const flowerUpdate = ({ left, sent, got, sentLog, gotLog, mySent, myGot }, itemMsg) => {
  const w = writeFlowerRows(writeFlowerRows(packet(), sent, itemMsg), got, itemMsg);
  writeFlowerLog(writeFlowerLog(w, sentLog), gotLog);
  return [S2C.FLOWER_UPDATE, w.list(left, (_, n) => _.int(n)).ints(mySent, myGot).end()];
};

// ---- Mua chung ----

export const groupBuyButton = (on) => [S2C.GROUP_BUY_BUTTON, packet().bool(on).end()];
/** state: 0 chưa đăng ký, 1 đã đăng ký, 2 đã mua. each: mỗi người đăng ký giảm được chừng này nguyên bảo. */
export const groupBuyInfo = ({ signFrom, signTo, buyFrom, buyTo, signed, state, price, lowest, most, least, each, prize }, itemMsg) => [S2C.GROUP_BUY_INFO,
  award(packet().ints(seconds(signFrom), seconds(signTo), seconds(buyFrom), seconds(buyTo), signed, state, price, lowest, most, least, each), prize, itemMsg).end()];

// ---- Trại chiêu mộ ----

export const campButton = (on) => [S2C.CAMP_BUTTON, packet().int(Number(on)).end()];
/** offers: [{ id, kin, price }], kin là giá khi đủ đồng đội cần có, price là giá ghi trên thẻ. */
const writeOffer = (w, o) => w.ints(o.id, o.kin, o.price);
export const campBook = (offers) => [S2C.CAMP_BOOK, packet().list(offers, writeOffer).end()];
export const campInfo = ({ starts, ends, offers, spent, scrolls }) => [S2C.CAMP_INFO, packet().ints(seconds(starts), seconds(ends)).list(offers, writeOffer).ints(spent, scrolls).end()];
export const campUpdate = ({ spent, scrolls }) => [S2C.CAMP_UPDATE, packet().ints(spent, scrolls).end()];
