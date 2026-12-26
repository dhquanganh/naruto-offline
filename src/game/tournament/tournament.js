import * as characterModel from '../../models/character.model.js';
import * as worldModel from '../../models/world.model.js';
import { Battle, RED_WIN } from '../battle/battle.js';
import { BOT_COUNT, ELITE_BOTS } from '../data/arena.js';
import { QUALIFIER, TIMES, WINS_NEEDED, ZONES } from '../data/tournament.js';
import { sessionFor } from '../roster.js';
import { WEEK_MS, midnight, weekStart } from '../calendar.js';

const STORE = 'tournament';
const FIRST_SEASON = new Date(2026, 11, 14).getTime(); // tuần đầu tiên có giải này
const BOT_KEY = /^bot-(\d+)$/;
const rankOf = (guid) => Number(BOT_KEY.exec(guid)?.[1] ?? 0);
const STAGES = TIMES.stages.length;
const GAP = 6; // chênh lực chiến gấp rưỡi thì gần như chắc thắng

/** Trộn một danh sách. */
function shuffled(list, random) {
  const rest = [...list];
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return rest;
}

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
  season = () => Math.max(1, 1 + Math.round((weekStart(this.now()) - FIRST_SEASON) / WEEK_MS));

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
    state.results = this.#play(state.signed);
    worldModel.save(STORE, state);
    return state.results;
  }
  /** Kỳ trước: { week, results }, null nếu không có. */
  get last() { return this.#state().last; }

  // ---- Đánh cả giải ----

  #entry(guid) {
    const { arenaBots, data, guilds } = this.game;
    const rank = rankOf(guid);
    if (rank) {
      const { name, level, appr, hero, score } = arenaBots.get(rank);
      return { guid, name, level, appr, school: hero.school, score: Math.round(score), zone: ZONES[1 + (rank % (ZONES.length - 1))], guild: '' };
    }
    const character = characterModel.findById(guid);
    if (!character) return null;
    const { team, transform } = sessionFor(this.game, character);
    const hero = data.ninjas.get(character.heroId);
    return { guid, name: character.name, level: character.level, appr: transform.form?.appr ?? hero.appr, school: hero.school, score: Math.round(team.score), zone: ZONES[0], guild: guilds.of(guid)?.name ?? '' };
  }

  /** Một trận: true nếu a thắng. */
  #fight(a, b) {
    const [human, bot] = [a, b].map((f) => !rankOf(f.guid));
    if (human !== bot) {
      const [player, other] = human ? [a, b] : [b, a];
      const character = characterModel.findById(player.guid);
      if (character) {
        const { team } = sessionFor(this.game, character);
        const battle = new Battle({ red: team.battleSpecs({ pvp: true }), blue: this.game.arenaBots.fighters(rankOf(other.guid)), arts: team.battleArts(), foeArts: this.game.arenaBots.artsOf(rankOf(other.guid)), data: this.game.data });
        return (battle.finish() === RED_WIN) === human;
      }
    }
    return this.random() < 1 / (1 + (Math.max(1, b.score) / Math.max(1, a.score)) ** GAP);
  }

  #play(signed) {
    const players = signed.map((id) => this.#entry(id)).filter(Boolean).slice(0, QUALIFIER.field);
    const needed = QUALIFIER.field - players.length;
    const gap = Math.floor((BOT_COUNT * 0.6) / Math.max(1, needed));
    // Mười người đầu đấu trường không dự giải, có họ thì không ai khác vô địch được.
    const bots = Array.from({ length: needed }, (_, i) => this.#entry(`bot-${ELITE_BOTS + 1 + i * gap + Math.floor(this.random() * gap)}`));
    const field = shuffled([...players, ...bots], this.random);
    const lost = field.map(() => 0);
    const won = field.map(() => 0);
    const rounds = [];
    const alive = () => field.map((_, i) => i).filter((i) => lost[i] < QUALIFIER.losses);
    while (rounds.length < QUALIFIER.rounds && alive().length > QUALIFIER.places) {
      const waiting = shuffled(alive(), this.random).sort((a, b) => won[b] - lost[b] - won[a] + lost[a]); // gặp người cùng thành tích
      const matches = [];
      for (let i = 0; i + 1 < waiting.length; i += 2) {
        const [a, b] = [waiting[i], waiting[i + 1]];
        const winner = this.#fight(field[a], field[b]) ? a : b;
        won[winner] += 1;
        lost[winner === a ? b : a] += 1;
        matches.push([a, b, winner]);
      }
      rounds.push(matches);
    }
    const best = field.map((_, i) => i).sort((a, b) => lost[a] - lost[b] || won[b] - won[a] || field[b].score - field[a].score).slice(0, QUALIFIER.places);
    const seeds = shuffled(best, this.random);
    // bracket: 32 chỗ của vòng 1/16, rồi 16, 8, 4, 2 người thắng, cuối cùng là quán quân. Mỗi ô là số thứ tự trong seeds, từ 1.
    const bracket = seeds.map((_, i) => i + 1);
    const games = seeds.map(() => []);
    for (let from = 0, size = QUALIFIER.places; size > 1; from += size, size /= 2) {
      for (let i = 0; i < size; i += 2) {
        const [a, b] = [bracket[from + i], bracket[from + i + 1]];
        const list = [];
        while (Math.max(...[0, 1].map((side) => list.filter((g) => g === side).length)) < WINS_NEEDED) list.push(this.#fight(field[seeds[a - 1]], field[seeds[b - 1]]) ? 0 : 1);
        bracket.push(list.filter((g) => g === 0).length >= WINS_NEEDED ? a : b);
        games.push(list);
      }
    }
    return { field, rounds, seeds, bracket, games };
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
    return results.rounds.slice(0, before).flatMap((matches, round) => matches.filter(([a, b]) => a === index || b === index).map(([a, b, winner]) => {
      const other = results.field[a === index ? b : a];
      return { name: other.name, zone: other.zone, round, stage: 0, win: winner === index, games: [Number(winner !== index)] };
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
      list.push({ name: other.name, zone: other.zone, stage, round: 0, win: results.bracket[slot] === seat, games: results.games[slot].map((g) => (isRed ? g : 1 - g)) });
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

  /** "Giá trị" của một người: theo lực chiến và số tiền được đặt. */
  worthOf(fighter) {
    const stake = this.#state().stakes[fighter.guid] ?? { fans: 0, money: 0 };
    return { fans: Math.round(fighter.score / 60_000) + stake.fans, worth: Math.round(fighter.score / 400) + stake.money };
  }
}
