import { FINISHES, LORD, OPEN, QUALIFIER, ZONES } from '../data/tournament.js';
import { watch } from '../replay.js';
import { rivalOf } from '../rivals.js';
import { plainName } from '../text.js';
import { prizeOf } from '../rewards.js';
import { weekStart } from '../calendar.js';
import * as msg from './messages.js';

const FEATURE = 'tournament';
const TOP_WORTHS = 20;
const REFRESH_GAP_MS = 1500; // hỏi lại sau khi tới giờ một chút, cho chắc là đã sang vòng mới

/** Phần của một người chơi trong giải đấu liên server: ghi danh, xem đấu, đặt cược, nhận giải. */
export class TournamentDesk {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, cup: session.game.tournament, visits: 0 });
  }

  get #id() { return this.session.character.id; }
  /** bets: [{ week, stage, round, guid, name, zone, money, won }], won là null khi chưa có kết quả. prizeWeek: kỳ gần nhất đã nhận giải; lordWeek: kỳ gần nhất đã nhận danh hiệu vô địch. */
  get state() { return { bets: [], prizeWeek: 0, ...this.session.features.get(FEATURE, {}) }; }
  #save(change) { this.session.features.set(FEATURE, { ...this.state, ...change }); }
  get #rules() { return this.session.game.settings.get('tournament'); }
  /** depth: số vòng chung kết đã thắng, -1 là chỉ dự vòng loại. */
  #prizeOf = (depth) => prizeOf(this.session.game, this.#rules.prizes[depth + 1].prize);
  #betsOf(stage) {
    const { low, middle, high } = this.#rules.bets[stage];
    return [low, middle, high];
  }

  start() {
    this.levelChanged();
    this.#settleBets();
    const champion = this.honor();
    if (champion) this.session.game.herald.championCame(champion);
  }

  /** Mình là nhà vô địch đương nhiệm thì nhận danh hiệu, mỗi kỳ một lần. Trả về kỳ đang giữ ngôi, null nếu không phải mình. */
  honor() {
    const champion = this.cup.champion();
    if (champion?.fighter.guid !== this.#id) return null;
    const { boosts } = this.session.team;
    if (this.state.lordWeek !== champion.week && boosts.data.has(LORD.boost)) {
      boosts.use(LORD.boost, { force: true });
      this.#save({ lordWeek: champion.week });
      this.session.boostsChanged();
    }
    return champion;
  }

  /** Nút của giải hiện từ cấp được xem đấu. */
  levelChanged() {
    if (this.shown || this.session.character.level < OPEN.watch) return;
    this.shown = true;
    this.session.send(msg.tournamentTimes(this.cup.times(), this.cup.phase().name === 'over'));
  }

  // ---- Xem ----

  open() {
    if (this.session.character.level < OPEN.watch) return;
    this.#settleBets();
    this.visits += 1;
    this.#show(this.visits);
  }
  close() { this.visits += 1; }

  /** visit: lần mở bảng nào; đóng rồi thì thôi không tự cập nhật nữa. */
  #show(visit) {
    if (visit !== this.visits) return;
    const phase = this.cup.phase();
    if (phase.name === 'signUp') this.#showSignUp();
    else if (phase.name === 'qualifier') this.#showQualifier(phase);
    else this.#showBracket(phase);
    this.session.later(() => {
      this.#settleBets();
      this.#show(visit);
    }, Math.min(phase.until - this.now() + REFRESH_GAP_MS, 2 ** 31 - 1));
  }

  #showSignUp() {
    this.session.send(msg.signUpInfo({ season: this.cup.season(), signed: this.cup.signed(this.#id), prize: this.#prizeOf(FINISHES.length - 2) }, this.session.game.itemMsg));
  }

  signUp() {
    if (this.session.character.level < OPEN.join) return void this.session.notify('Giải đấu liên server', `Từ cấp ${OPEN.join} mới ghi danh được.`);
    if (this.cup.phase().name !== 'signUp') return void this.session.notify('Giải đấu liên server', 'Đã hết giờ ghi danh của tuần này.');
    this.cup.signUp(this.#id);
    this.#showSignUp();
    return undefined;
  }

  #fighter = (results, index, before) => {
    const fighter = results.field[index];
    return { ...fighter, ...this.cup.worthOf(fighter), record: this.cup.record(results, index, before).reverse() };
  };

  /** Cược của mình cho trận đang nhận cược. */
  #betting(stage, round) {
    const bet = this.state.bets.find((b) => b.week === weekStart(this.now()) && b.stage === stage && (stage || b.round === round));
    return bet ? { bet } : { options: this.#betsOf(stage) };
  }

  /** Đang dự giải thì xem trận của mình, bị loại hay không dự thì xem trận đầu bảng. */
  #featured(results, round) {
    const [red, blue] = results.rounds[round][0];
    return this.cup.matchOf(results, round, this.#id) ?? { red, blue };
  }

  #showQualifier({ round, until }) {
    const results = this.cup.results();
    const { red, blue } = this.#featured(results, round);
    this.session.send(msg.qualifierInfo({
      round: round + 1, red: this.#fighter(results, red, round), blue: this.#fighter(results, blue, round), betting: this.#betting(0, round),
      left: results.rounds[round].length * 2, prize: this.#prizeOf(0), wait: until - this.now(),
    }, this.session.game.itemMsg));
  }

  #showBracket({ name, stage, until }) {
    const { field, seeds, bracket, games, reports = [] } = this.cup.results();
    const over = name === 'over';
    const known = over ? bracket.length : QUALIFIER.places * 2 - QUALIFIER.places / 2 ** (stage - 1); // các ô đã biết tới hết vòng trước
    this.session.send(msg.bracketInfo({
      stage, over, fighters: seeds.map((i) => ({ ...field[i], ...this.cup.worthOf(field[i]) })), bracket: bracket.map((seat, i) => (i < known ? seat : 0)), games: games.map((list, i) => (i < known ? list : [])), reports,
      betting: over ? {} : this.#betting(stage, 0), wait: until - this.now(), next: this.cup.times().next,
    }));
  }

  sendZones() { this.session.send(msg.zones(ZONES)); }

  sendWorths() {
    const results = this.cup.results();
    const rows = (results?.field ?? []).map((f) => ({ ...f, ...this.cup.worthOf(f) })).sort((a, b) => b.worth - a.worth).slice(0, TOP_WORTHS);
    this.session.send(msg.worths(rows));
  }

  sendRecord() {
    const results = this.cup.results();
    const phase = this.cup.phase();
    const me = results?.field.findIndex((f) => f.guid === this.#id) ?? -1;
    const played = me < 0 ? [] : [
      ...this.cup.record(results, me, phase.name === 'qualifier' ? phase.round : results.rounds.length),
      ...(phase.name === 'qualifier' ? [] : this.cup.finals(results, this.#id, phase.name === 'over' ? phase.stage : phase.stage - 1)),
    ];
    this.session.send(msg.myRecord(Number(me >= 0), played));
  }

  /** Xem thông tin một người dự giải. */
  showFighter({ guid }) { this.#profile(this.cup.results()?.field.find((f) => f.guid === guid)); }
  #profile(fighter) {
    if (!fighter) return;
    const { arenaBots } = this.session.game;
    const rank = arenaBots.rankOfGuid(fighter.guid);
    if (rank) arenaBots.get(rank); // bot của giải chỉ tra được theo tên sau khi đã dựng
    this.session.arena.showProfile({ name: fighter.name });
  }

  /** Đội hình của một người dự giải viết thành lời. Bảng thông tin của client chỉ điền đủ khi chính nó hỏi, nên không mở bảng đó từ đây được. */
  #lineup({ guid, name, level }) {
    const { game } = this.session;
    const rank = game.arenaBots.rankOfGuid(guid);
    const team = (rank ? game.arenaBots.get(rank).session : rivalOf(game, guid))?.team;
    const mates = team?.battleSpecs().map((f) => plainName(f.name)).filter((n) => n !== name) ?? [];
    return `${name}, cấp ${level}, ${mates.length ? `ra trận cùng ${mates.join(' và ')}` : 'ra trận một mình'}.`;
  }

  /** Nói chuyện với tượng nhà vô địch, xem statue.js. */
  talk(command) {
    const champion = this.cup.champion();
    if (!champion) return undefined;
    const { fighter, final } = champion;
    if (command === '@tournament_champion') return { tell: this.#lineup(fighter), options: [{ label: 'Quay lại', command: '@main' }] };
    const chosen = final[Number(/^@tournament_final_(\d+)$/.exec(command)?.[1] ?? NaN)];
    const problem = chosen && watch(this.session, chosen);
    if (chosen && !problem) return undefined;
    return { tell: problem ?? `Trận chung kết đánh ba thắng hai, có ${final.length} ván.`, options: final.map((_, i) => ({ label: `Xem ván ${i + 1}`, command: `@tournament_final_${i}` })) };
  }

  // ---- Đặt cược ----

  sendBets() { this.session.send(msg.myBets(this.state.bets.filter((b) => b.week === weekStart(this.now())))); }

  /** type: mức cược thứ mấy trong danh sách. */
  bet({ guid, type }) {
    const { session, cup } = this;
    const phase = cup.phase();
    if (session.character.level < OPEN.watch || !['qualifier', 'finals'].includes(phase.name)) return;
    const [stage, round] = phase.name === 'qualifier' ? [0, phase.round] : [phase.stage, 0];
    const results = cup.results();
    const money = this.#betsOf(stage)[type];
    const fighter = results.field.find((f) => f.guid === guid);
    if (!money || !fighter || this.#betting(stage, round).bet || cup.winnerOf(results, { stage, round, guid }) === null) return;
    if (!session.team.pay({ gold: money })) return void session.notify('Đặt cược', `Không đủ ${money} nguyên bảo hoặc phiếu.`);
    cup.addStake(guid, money);
    this.#save({ bets: [...this.state.bets, { week: weekStart(this.now()), stage, round, guid, name: fighter.name, zone: fighter.zone, money, won: null }] });
    this.#show(this.visits);
  }

  /** Trận đã xong thì trả tiền: đoán đúng được trả gấp mấy lần bằng phiếu. */
  #settleBets() {
    const { bets } = this.state;
    if (!bets.length) return;
    const week = weekStart(this.now());
    const phase = this.cup.phase();
    const isOver = ({ stage, round }) => (stage ? phase.name === 'over' || (phase.name === 'finals' && phase.stage > stage) : phase.name !== 'qualifier' || phase.round > round);
    let gift = 0;
    for (const bet of bets.filter((b) => b.won === null)) {
      const { last } = this.cup;
      const results = bet.week === week ? isOver(bet) && this.cup.results() : last?.week === bet.week && last.results;
      if (!results) continue;
      bet.won = this.cup.winnerOf(results, bet) === bet.guid;
      if (bet.won) gift += bet.money * this.#rules.betRate;
    }
    this.#save({ bets: bets.filter((b) => b.week === week || (b.won === null && this.cup.last?.week === b.week)) });
    if (!gift) return;
    this.session.reward({ gift });
    this.session.notify('Giải đấu liên server', `Bạn đoán đúng và nhận được ${gift} phiếu.`);
  }

  // ---- Giải thưởng ----

  /** Kỳ gần nhất đã kết thúc mà mình có dự và chưa nhận giải. */
  #owed() {
    const { prizeWeek } = this.state;
    const week = weekStart(this.now());
    const done = this.cup.phase().name === 'over' ? { week, results: this.cup.results() } : this.cup.last;
    if (!done || done.week <= prizeWeek) return null;
    const depth = this.cup.depthOf(done.results, this.#id);
    return depth === null ? null : { week: done.week, prize: this.#prizeOf(depth) };
  }
  get hasPrize() { return Boolean(this.#owed()); }

  claim() {
    const owed = this.#owed();
    if (!owed || !this.session.mailbox.hasRoom(owed.prize.items.length)) return;
    this.#save({ prizeWeek: owed.week });
    this.session.mailbox.open('Giải đấu liên server', owed.prize);
  }
}
