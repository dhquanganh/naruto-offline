import { BinaryWriter } from '../codec.js';
import { S2C } from '../commands.js';
import { writeAward } from '../messages.js';

const seconds = (time) => Math.floor(time / 1000);
const INT_MAX = 2_147_483_647;
const NOBODY = { guid: '', name: '', appr: 0, level: -1, school: 0, guild: '', zone: '', score: -1, fans: -1, worth: -1, record: [] };
const NO_REPLAY = 0; // trận từ trước khi server biết ghi hình

/** Kết quả từng trận nhỏ kèm mã để xem lại. */
const paired = (games, reports = []) => games.map((win, i) => [win, reports[i] ?? NO_REPLAY]);
const writeGame = (w, [win, report]) => w.ints(win, report);

/** fighter: { guid, name, appr, level, school, guild, zone, score, fans, worth, record: [{ name, zone, round, win, reports }] } */
function writeFighter(w, fighter) {
  const f = { ...NOBODY, ...fighter };
  w.str(f.guid).str(f.name).ints(f.appr, f.level, f.school).str(f.guild).str(f.zone).ints(Math.min(INT_MAX, f.score), f.fans, f.worth);
  return w.list(f.record, (_, r) => w.str(r.name).str(r.zone).int(r.round).list([r], () => w.ints(Number(!r.win), r.reports[0] ?? NO_REPLAY)));
}
/** bet: { name, zone, money } nếu đã đặt; options: các mức đặt được; không có gì là không nhận cược. */
function writeBet(w, { bet, options }) {
  if (bet) return w.int(2).str(bet.name).str(bet.zone).int(bet.money);
  return options ? w.int(1).list(options, (_, o) => w.int(o)) : w.int(0);
}

/** times: { from, signUpEnds, qualifier, stages } */
export const tournamentTimes = ({ from, signUpEnds, stages }, over) => [S2C.TOURNAMENT_TIMES,
  new BinaryWriter().ints(seconds(from), seconds(signUpEnds), seconds(signUpEnds), ...stages.map(seconds)).bool(over).end()];
export const signUpInfo = ({ season, signed, prize }, { writeItem }) => [S2C.TOURNAMENT_SIGN_UP, writeAward(new BinaryWriter().int(season).bool(signed), prize.reward, prize.items, writeItem).end()];
export const qualifierInfo = ({ round, red, blue, betting, left, prize, wait }, { writeItem }) => {
  const w = writeFighter(writeFighter(new BinaryWriter().int(round), red), blue);
  writeBet(w, betting);
  return [S2C.TOURNAMENT_QUALIFIER, writeAward(w.int(left), prize.reward, prize.items, writeItem).int(seconds(wait)).end()];
};
const GAMES = 5; // bảng của client vẽ năm trận nhỏ
const [NOT_YET, DONE] = [1, 3];
/** bracket: 63 số thứ tự (từ 1) của fighters, 0 là chưa biết. games, reports: mỗi ô thắng một danh sách kết quả các trận nhỏ (0 là bên trên thắng) và mã để xem lại. */
export const bracketInfo = ({ stage, fighters, bracket, games, reports, betting, wait, next, over }) => {
  const w = new BinaryWriter().ints(stage, 0).list(fighters, writeFighter).list(bracket, (_, i) => _.int(i));
  w.list(games.map((list, slot) => paired(list, reports[slot])), (_, list) => _.list(list, writeGame));
  writeBet(w, betting);
  w.list(Array(GAMES).fill(over ? DONE : NOT_YET), (_, state) => _.ints(state, 0));
  return [S2C.TOURNAMENT_BRACKET, w.ints(seconds(wait), seconds(next)).end()];
};
/** Mã vòng theo client: dưới 100 là vòng loại, 100 tới 102 là 1/16 tới tứ kết, rồi bán kết, chung kết. */
const sessionCode = (stage, round) => (stage ? 99 + stage : round);
export const myRecord = (state, record) => [S2C.TOURNAMENT_RECORD, new BinaryWriter().int(state).list(record, (w, r) => w.str(r.name).str(r.zone).int(sessionCode(r.stage, r.round)).list(paired(r.games, r.reports), writeGame)).end()];
export const myBets = (bets) => [S2C.TOURNAMENT_BETS, new BinaryWriter().list(bets, (w, b) => w.str(b.name).str(b.zone).int(sessionCode(b.stage, b.round)).bool(Boolean(b.won)).int(b.money).list([], () => {})).end()];
export const worths = (rows) => [S2C.TOURNAMENT_WORTH, new BinaryWriter().list(rows, (w, r) => w.str(r.name).str(r.zone).int(r.worth)).end()];
export const zones = (names) => [S2C.TOURNAMENT_ZONES, new BinaryWriter().list(names, (w, name) => w.str(name)).end()];
