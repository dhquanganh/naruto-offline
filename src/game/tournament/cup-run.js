import * as characterModel from '../../models/character.model.js';
import { Battle, ENEMY_BATTLE_ID, RED_WIN, BLUE_WIN } from '../battle/battle.js';
import { Recording } from '../battle/recording.js';
import { CUP_POOL, cupRank } from '../cup-bots.js';
import { QUALIFIER, WINS_NEEDED, ZONES } from '../data/tournament.js';
import { playerOf } from '../rivals.js';
import { sessionFor } from '../roster.js';

export const OWNER = 'cup'; // chủ của các bản ghi, xem replay.model.js
const BACKGROUND = 1001;

/** Trộn một danh sách. */
function shuffled(list, random) {
  const rest = [...list];
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return rest;
}

/** Đánh cả một kỳ giải. Mọi trận đều đánh thật và được ghi lại để ai cũng xem được. */
export class CupRun {
  #sides = new Map(); // mã người dự -> đội của họ, tính một lần cho cả giải

  /** week: đầu tuần của kỳ này; signed: mã các nhân vật đã ghi danh. */
  constructor(game, { week, signed, random }) {
    Object.assign(this, { game, week, signed, random });
  }

  #sessionOf(guid) {
    const rank = this.game.arenaBots.rankOfGuid(guid);
    if (rank) return this.game.arenaBots.get(rank).session;
    const character = characterModel.findById(guid);
    return character && sessionFor(this.game, character);
  }

  #entryOf(guid, zone) {
    const session = this.#sessionOf(guid);
    if (!session) return null;
    const { character: { name, level, sex, heroId }, team, transform } = session;
    const hero = this.game.data.ninjas.get(heroId);
    return { guid, name, level, sex, appr: transform.form?.appr ?? hero.appr, school: hero.school, score: Math.round(team.score), zone, guild: this.game.guilds.of(guid)?.name ?? '' };
  }

  #sideOf(guid) {
    if (!this.#sides.has(guid)) {
      const session = this.#sessionOf(guid);
      this.#sides.set(guid, { specs: session.team.battleSpecs({ pvp: true }), arts: session.team.battleArts(), owner: playerOf(session) });
    }
    return this.#sides.get(guid);
  }

  /** Một trận: { win: a có thắng không, report: mã bản ghi }. Hết lượt mà chưa ai gục thì người lực chiến cao hơn thắng. */
  #fight(a, b) {
    const [red, blue] = [a, b].map((f) => this.#sideOf(f.guid));
    const fresh = (specs, shift = 0) => specs.map((spec) => ({ ...spec, battleId: shift + spec.battleId, traits: structuredClone(spec.traits) })); // vài thiên phú đếm ngược ngay trong túi của mình
    const battle = new Battle({ red: fresh(red.specs), blue: fresh(blue.specs, ENEMY_BATTLE_ID), arts: red.arts, foeArts: blue.arts, data: this.game.data, random: this.random, timeUp: a.score >= b.score ? RED_WIN : BLUE_WIN });
    const recording = new Recording(battle, { red: red.owner, blue: blue.owner, effects: this.game.battleEffects.of(battle), background: BACKGROUND }).playOut();
    return { win: battle.result === RED_WIN, report: recording.save(OWNER, this.week) };
  }

  /** Bot lấp cho đủ số người, mạnh dần đều từ mức yếu nhất tới mức mạnh nhất trong cài đặt. */
  #botRanks(count) {
    const { weakest, strongest } = this.game.settings.get('tournament');
    const numbers = shuffled(Array.from({ length: CUP_POOL }, (_, i) => i), this.random).slice(0, count);
    return numbers.map((no, i) => cupRank(no, weakest + ((strongest - weakest) * i) / Math.max(1, count - 1)));
  }

  /** Tính từng chút: cứ mỗi người, mỗi trận thì nhường một lần. Giá trị trả về cuối cùng là kết quả cả giải. */
  *steps() {
    const field = [];
    for (const id of this.signed.slice(0, QUALIFIER.field)) field.push(this.#entryOf(id, ZONES[0]));
    for (const rank of this.#botRanks(QUALIFIER.field - field.filter(Boolean).length)) {
      field.push(this.#entryOf(`bot-${rank}`, ZONES[1 + (rank % (ZONES.length - 1))]));
      yield;
    }
    const people = shuffled(field.filter(Boolean), this.random);
    const { rounds, best } = yield* this.#qualify(people);
    return { field: people, rounds, ...(yield* this.#knockOut(people, best)) };
  }

  /** Vòng loại. rounds: mỗi vòng một danh sách [a, b, người thắng, mã bản ghi], tính theo số thứ tự trong field. */
  *#qualify(field) {
    const lost = field.map(() => 0);
    const won = field.map(() => 0);
    const rounds = [];
    const alive = () => field.map((_, i) => i).filter((i) => lost[i] < QUALIFIER.losses);
    while (rounds.length < QUALIFIER.rounds && alive().length > QUALIFIER.places) {
      const waiting = shuffled(alive(), this.random).sort((a, b) => won[b] - lost[b] - won[a] + lost[a]); // gặp người cùng thành tích
      const matches = [];
      for (let i = 0; i + 1 < waiting.length; i += 2) {
        const [a, b] = [waiting[i], waiting[i + 1]];
        const { win, report } = this.#fight(field[a], field[b]);
        won[win ? a : b] += 1;
        lost[win ? b : a] += 1;
        matches.push([a, b, win ? a : b, report]);
        yield;
      }
      rounds.push(matches);
    }
    const best = field.map((_, i) => i).sort((a, b) => lost[a] - lost[b] || won[b] - won[a] || field[b].score - field[a].score).slice(0, QUALIFIER.places);
    return { rounds, best };
  }

  /**
   * Vòng chung kết. bracket: 32 chỗ của vòng 1/16, rồi 16, 8, 4, 2 người thắng, cuối cùng là quán quân; mỗi ô là số thứ tự trong seeds, từ 1.
   * games, reports: ứng với từng ô của bracket, kết quả các trận nhỏ (0 là người bên trên thắng) và mã bản ghi của chúng.
   */
  *#knockOut(field, best) {
    const seeds = shuffled(best, this.random);
    const bracket = seeds.map((_, i) => i + 1);
    const [games, reports] = [seeds.map(() => []), seeds.map(() => [])];
    for (let from = 0, size = QUALIFIER.places; size > 1; from += size, size /= 2) {
      for (let i = 0; i < size; i += 2) {
        const [a, b] = [bracket[from + i], bracket[from + i + 1]];
        const [list, ids] = [[], []];
        while (Math.max(...[0, 1].map((side) => list.filter((g) => g === side).length)) < WINS_NEEDED) {
          const { win, report } = this.#fight(field[seeds[a - 1]], field[seeds[b - 1]]);
          list.push(win ? 0 : 1);
          ids.push(report);
          yield;
        }
        bracket.push(list.filter((g) => g === 0).length >= WINS_NEEDED ? a : b);
        games.push(list);
        reports.push(ids);
      }
    }
    return { seeds, bracket, games, reports };
  }
}
