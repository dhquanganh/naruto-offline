import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { awardObject, writeAward, writeMembers } from './messages.js';

const NO_BOOST = { id: 0, kind: 0, icon: 0, location: 0, level: 0, timing: 0, seconds: 0, clearing: 0, scope: 0, effects: [] };
const NO_NEXT_TITLE = 9999; // client hiểu số này là đã tới danh hiệu cao nhất

/** Đọc bởi PlayerBuff.paresBinary. */
function writeBoost(w, boost) {
  const b = boost ?? NO_BOOST;
  w.ints(b.id, b.kind, b.icon, b.location, b.level, b.timing, b.seconds, 0, b.clearing, b.scope, 0).str('');
  return w.list(b.effects, (_, e) => w.int(e.type).float(e.value));
}

/** Đọc bởi BillboardFighter.parseBinary. */
function writeCard(w, c) {
  w.str(c.guid).str(c.name).str(c.title).ints(c.sex, c.appr, c.school, c.level, c.score, c.place, 0, c.points);
  writeBoost(writeBoost(w, c.boost), c.nextBoost);
  return w.ints(0, c.won, c.lost, Number(c.beaten), 0); // giá thách đấu, điểm được, điểm mất, đã thắng, đang mang đồ gì
}

export function arenaStatus({ place, prize, nextPlace, nextPrize, hasPrize, untilPrize, points, title, nextPoints, nextTitle, boost, nextBoost }, { writeItem }) {
  const w = new BinaryWriter().int(place);
  writeAward(w, prize.reward, prize.items, writeItem).int(nextPlace);
  writeAward(w, nextPrize.reward, nextPrize.items, writeItem).bool(hasPrize).ints(untilPrize, points);
  w.str(title).int(nextPoints ?? NO_NEXT_TITLE).str(nextTitle);
  return [S2C.ARENA, writeBoost(writeBoost(w, boost), nextBoost).end()];
}

export function arenaOpponents(a) {
  const w = new BinaryWriter().list(a.opponents, writeCard);
  writeCard(w, a.wanted).ints(a.untilRefresh, a.refreshes, a.fame, a.wantedFame, a.famePrice, a.fameMax, a.sweepFame, a.fameBought, a.streak);
  return [S2C.ARENA_OPPONENTS, w.list(a.hp, (_, hp) => w.int(hp)).ints(a.healed, a.healPrice, Number(a.claimable)).end()];
}

/** list: [{ card, prize }] */
export const arenaRanking = (list, { writeItem }) => [S2C.ARENA_RANKING, new BinaryWriter().list(list, (w, { card, prize }) => writeAward(writeCard(w, card), prize.reward, prize.items, writeItem)).end()];
/** Thay cho gói thưởng thường sau trận: có thêm số điểm được hay mất. */
export const arenaAward = (reward, items, points, { itemObject }) => [S2C.ARENA_AWARD, { award: awardObject(reward, items, itemObject), winpt: points }];
export const arenaRefused = () => [S2C.ARENA_REFUSED, { why: true }];

/** Một dòng chiến báo. own: mình đi thách đấu hay bị thách đấu; trend: 1 lên hạng, 2 xuống hạng, 0 giữ nguyên. */
export const arenaReport = ({ at, name, own, won, points, place, trend }) => [
  S2C.ARENA_REPORT, { activeTime: at, againstName: name, reportType: 0, type: own ? 0 : 1, suc: won ? 0 : 1, place, seq: 0, trend, url: '', areanpt: points },
];

/** streaks: [{ id, state, prize }], state: 0 chưa đủ, 1 nhận được, 2 đã nhận. */
export const arenaStreaks = (streaks, { writeItem }) => [
  S2C.ARENA_STREAKS, new BinaryWriter().list(streaks, (w, s) => writeAward(w.ints(s.state, s.id), s.prize.reward, s.prize.items, writeItem)).end(),
];

/** Bảng thông tin của người khác. */
export function otherRole({ name, title, hero, sex, appr, level, points, place }, members, formation, itemMsg) {
  const w = new BinaryWriter().str(name).str(title).ints(hero.school, sex, 0, 0, appr, level).str(0).str(1).ints(points, place).str('');
  writeMembers(w, members, formation, itemMsg);
  return [S2C.OTHER_ROLE, w.end()];
}
