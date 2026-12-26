import * as replayModel from '../../models/replay.model.js';
import * as worldModel from '../../models/world.model.js';
import { WEEK_MS, midnight, weekStart } from '../calendar.js';
import { QUALIFIER, TIMES } from '../data/tournament.js';
import { CupRun, OWNER } from './cup-run.js';

const STORE = 'tournament';
const FIRST_SEASON = new Date(2026, 11, 14).getTime(); // tuần đầu tiên có giải này
const STAGES = TIMES.stages.length;
const SLICE_MS = 25; // mỗi lần tính chừng này rồi nhường cho người đang chơi
const REST_MS = 60;
const WATCH_MS = 15_000;

/**
 * Giải đấu của cả server, mỗi tuần một kỳ. Hết giờ ghi danh thì tính một lần toàn bộ các trận rồi cất vào database, sau đó cứ tới giờ nào thì
 * hé lộ kết quả tới giờ đó. Trận có người chơi thật được đánh bằng đúng đội hình của họ lúc hết giờ ghi danh.
 */
export class Tournament {
  constructor(game, { random = Math.random } = {}) {
    Object.assign(this, { game, random });
  }

  now = () => this.game.clock();

  times(week = weekStart(this.now())) {
    return { from: week, signUpEnds: week + TIMES.signUpEnds, stages: TIMES.stages.map((t) => week + t), next: midnight(week, 7) };
  }
  season = (week = weekStart(this.now())) => Math.max(1, 1 + Math.round((week - FIRST_SEASON) / WEEK_MS));

  /** Đang ở đâu trong lịch: { name: 'signUp' }, { name: 'qualifier', round }, { name: 'finals', stage }, hoặc { name: 'over' }. stage: vòng sắp đánh, từ 1. */
  phase() {
    const now = this.now();
    const { signUpEnds, stages } = this.times();
    if (now < signUpEnds) return { name: 'signUp', until: signUpEnds };
    const { rounds } = this.results();
    const round = Math.floor((now - signUpEnds) / TIMES.round);
    if (round < rounds.length) return { name: 'qualifier', round, until: signUpEnds + (round + 1) * TIMES.round };
    const stage = stages.findIndex((t) => now < t) + 1;
    return stage ? { name: 'finals', stage, until: stages[stage - 1] } : { name: 'over', stage: STAGES, until: this.times().next };
  }

  // ---- Lưu trữ ----

  #state() {
    const state = worldModel.get(STORE);
    const week = weekStart(this.now());
    if (state?.week === week) return state;
    // Kỳ trước còn giữ lại để trao giải và trả tiền cược.
    return { week, signed: [], results: null, stakes: {}, last: state?.results ? { week: state.week, results: state.results } : state?.last ?? null };
  }

  signed = (id) => this.#state().signed.includes(id);
  signUp(id) {
    const state = this.#state();
    if (state.signed.includes(id)) return;
    state.signed.push(id);
    worldModel.save(STORE, state);
  }
  addStake(guid, money) {
    const state = this.#state();
    const stake = state.stakes[guid] ?? { fans: 0, money: 0 };
    state.stakes[guid] = { fans: stake.fans + 1, money: stake.money + money };
    worldModel.save(STORE, state);
  }

  /** Kết quả của kỳ này, tính khi có người hỏi lần đầu sau giờ ghi danh. null nếu chưa hết giờ. */
  results() {
    const state = this.#state();
    if (state.results || this.now() < this.times().signUpEnds) return state.results;
    return this.#rush(state.week, state.signed);
  }
  /** Kỳ trước: { week, results }, null nếu không có. */
  get last() { return this.#state().last; }

  // ---- Đánh cả giải ----

  /** Kỳ cần tính lúc này: kỳ tuần này khi hết giờ ghi danh; hoặc kỳ tuần trước nếu server chưa từng có giải nào, để có nhà vô địch dựng tượng. */
  #due() {
    const { week, signed, results, last } = this.#state();
    if (!results && this.now() >= this.times(week).signUpEnds) return { week, signed };
    return results || last ? null : { week: midnight(week, -7), signed: [] };
  }

  #begin({ week, signed }) {
    this.job = { week, steps: new CupRun(this.game, { week, signed, random: this.random }).steps() };
    return this.job;
  }

  #finish(job, results) {
    this.job = null;
    const state = this.#state();
    if (job.week === state.week) state.results = results;
    else if (!state.last || state.last.week < job.week) state.last = { week: job.week, results };
    worldModel.save(STORE, state);
    replayModel.removeBefore(OWNER, midnight(state.week, -7)); // chỉ giữ kỳ này và kỳ trước
    return results;
  }

  /** Tính nốt ngay, vì có người đang cần kết quả. */
  #rush(week, signed) {
    if (this.job && this.job.week !== week) this.job = null;
    const job = this.job ?? this.#begin({ week, signed });
    for (;;) {
      const { done, value } = job.steps.next();
      if (done) return this.#finish(job, value);
    }
  }

  /** Tính dần sau lưng, mỗi lần một chút. Xong thì gọi done. */
  prepare(done = () => {}) {
    if (this.job) return;
    const due = this.#due();
    if (!due) return void done();
    const job = this.#begin(due);
    const work = () => {
      if (this.job !== job) return; // đã có người cần gấp nên tính xong rồi
      const end = performance.now() + SLICE_MS;
      while (performance.now() < end) {
        const step = job.steps.next();
        if (!step.done) continue;
        this.#finish(job, step.value);
        done();
        return;
      }
      this.timer = setTimeout(work, REST_MS).unref();
    };
    work();
  }
  /** Theo dõi theo giờ: tính sẵn kết quả từng kỳ, và có nhà vô địch mới thì báo cho mọi người. */
  watch() {
    this.#look();
    this.watching ??= setInterval(() => this.#look(), WATCH_MS).unref();
  }
  #look = () => this.prepare(() => {
    const champion = this.champion();
    if (!champion || champion.week === this.crowned) return;
    const isNew = this.crowned !== undefined;
    this.crowned = champion.week;
    for (const player of this.game.players()) player.championChanged();
    if (isNew) this.game.herald.crowned(champion);
  });

  stop() {
    clearInterval(this.watching);
    clearTimeout(this.timer);
    this.job = null;
  }

  // ---- Đọc kết quả ----

  /** Trận của một người ở một vòng loại: { red, blue, winner } là số thứ tự trong field, null nếu không đánh vòng đó. */
  matchOf(results, round, guid) {
    const me = results.field.findIndex((f) => f.guid === guid);
    const match = results.rounds[round]?.find(([a, b]) => a === me || b === me);
    return match ? { red: match[0], blue: match[1], winner: match[2] } : null;
  }

  /** Các trận vòng loại đã xong của một người, tới trước vòng before. */
  record(results, index, before) {
    return results.rounds.slice(0, before).flatMap((matches, round) => matches.filter(([a, b]) => a === index || b === index).map(([a, b, winner, report]) => {
      const other = results.field[a === index ? b : a];
      return { name: other.name, zone: other.zone, round, stage: 0, win: winner === index, games: [Number(winner !== index)], reports: [report] };
    }));
  }

  /** Các trận vòng chung kết đã xong của một người. stages: số vòng đã đánh. */
  finals(results, guid, stages) {
    const seat = results.seeds.findIndex((i) => results.field[i].guid === guid) + 1;
    const list = [];
    for (let stage = 1, from = 0, size = QUALIFIER.places; seat && stage <= stages; stage += 1, from += size, size /= 2) {
      const at = results.bracket.slice(from, from + size).indexOf(seat);
      if (at < 0) break;
      const other = results.field[results.seeds[results.bracket[from + (at ^ 1)] - 1]];
      const slot = from + size + (at >> 1);
      const isRed = at % 2 === 0;
      list.push({ name: other.name, zone: other.zone, stage, round: 0, win: results.bracket[slot] === seat, games: results.games[slot].map((g) => (isRed ? g : 1 - g)), reports: results.reports?.[slot] ?? [] });
    }
    return list;
  }

  /** Số vòng chung kết đã thắng khi giải kết thúc; -1 là chỉ dự vòng loại, null là không dự. */
  depthOf(results, guid) {
    if (!results.field.some((f) => f.guid === guid)) return null;
    if (!results.seeds.some((i) => results.field[i].guid === guid)) return -1;
    return this.finals(results, guid, STAGES).filter((r) => r.win).length;
  }

  /** Người thắng của một trận mà người có guid tham gia, null nếu chưa biết kết quả. */
  winnerOf(results, { stage, round, guid }) {
    if (!stage) {
      const match = this.matchOf(results, round, guid);
      return match && results.field[match.winner].guid;
    }
    const game = this.finals(results, guid, stage).find((r) => r.stage === stage);
    return game ? (game.win ? guid : 'other') : null;
  }

  /** Nhà vô địch gần nhất: { week, season, fighter, second, final: các bản ghi trận chung kết }, null nếu chưa có kỳ nào xong. Kỳ này còn đang tính thì trả về kỳ trước. */
  champion() {
    const state = this.#state();
    const isOver = state.results && this.now() >= this.times(state.week).stages.at(-1);
    const { week, results } = isOver ? state : state.last ?? {};
    if (!results) return null;
    const { field, seeds, bracket, reports } = results;
    const [one, two] = bracket.slice(-3, -1).map((seat) => field[seeds[seat - 1]]);
    const fighter = field[seeds[bracket.at(-1) - 1]];
    return { week, season: this.season(week), fighter, second: fighter === one ? two : one, final: reports?.at(-1) ?? [] };
  }

  /** "Giá trị" của một người: theo lực chiến và số tiền được đặt. */
  worthOf(fighter) {
    const stake = this.#state().stakes[fighter.guid] ?? { fans: 0, money: 0 };
    return { fans: Math.round(fighter.score / 60_000) + stake.fans, worth: Math.round(fighter.score / 400) + stake.money };
  }
}
