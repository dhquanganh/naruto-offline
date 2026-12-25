import * as characterModel from '../models/character.model.js';
import * as worldModel from '../models/world.model.js';
import { pointsOf, profileOf } from './arena-bots.js';
import { BOT_COUNT } from './data/arena.js';
import { PEAKS, PEAK_SHOWN, peakPrizes } from './data/incomes.js';
import { battleScore } from './formulas.js';
import { prizeFor } from './incomes.js';
import { PRIZE, peakList } from './income-messages.js';
import { MAIN_FIGHTER_ID as MAIN, awardHint } from './messages.js';
import { Metrics, midnight, weekStart } from './metrics.js';
import { sessionFor } from './roster.js';

const STORE = 'peaks';
const FEATURE = 'peaks';
const HOUR = 3_600_000;
const CLAIM_HOURS = 20; // nhận thưởng tới 20 giờ thứ Hai
const TYPES = ['top', 'ranks', 'free']; // mã phần thưởng client gửi lên
const MOST = 2_000_000_000;
const higher = (a, b) => b.value - a.value || a.rank - b.rank;
const climbOf = (rank) => (BOT_COUNT + 1 - rank) / BOT_COUNT;

/** Bảng đỉnh cao hằng tuần của cả server: bảy bảng đua, chốt lúc hết Chủ nhật, nhận thưởng tới tối thứ Hai. */
export class Peaks {
  constructor(game) {
    this.game = game;
  }

  now = () => this.game.clock();
  #isClaiming = () => this.now() < weekStart(this.now()) + CLAIM_HOURS * HOUR;

  // ---- Số của từng người ----

  /** last: lấy số của tuần vừa hết. */
  #valueOf(id, session, last) {
    const { character, team, features } = session;
    const metrics = session.metrics ?? new Metrics(session, { now: this.now });
    const weekly = (metric) => (last ? metrics.lastWeek(metric) : metrics.get('week', metric));
    const arena = features.get('arena', null);
    const value = {
      [PEAKS.GOLD]: () => character.gold,
      [PEAKS.ARENA]: () => (arena?.fights ? arena.points : 0),
      [PEAKS.POWER]: () => team.score,
      [PEAKS.FARM]: () => weekly('farmSilver'),
      [PEAKS.MATE]: () => Math.max(0, ...team.members.filter((m) => m.id !== MAIN).map((m) => battleScore(m.stats))),
      [PEAKS.FLOWER]: () => weekly('flowers'),
    }[id]();
    return Math.min(MOST, Math.round(value));
  }

  /** Bot tiến dần trong tuần ở những bảng cộng dồn. */
  #botValue(id, rank, last) {
    const passed = last ? 1 : Math.min(1, (this.now() - weekStart(this.now())) / (7 * 24 * HOUR));
    const climb = climbOf(rank);
    const luck = 0.75 + (((rank * 7919 + id) % 50) / 100);
    const value = {
      [PEAKS.GOLD]: () => 250_000 * climb ** 4 * luck,
      [PEAKS.ARENA]: () => pointsOf(rank),
      [PEAKS.POWER]: () => this.game.ranking.powerOfBot(rank),
      [PEAKS.FARM]: () => 60_000_000 * climb ** 3 * luck * passed,
      [PEAKS.MATE]: () => this.game.ranking.powerOfBot(rank) * 0.38,
      [PEAKS.FLOWER]: () => 900 * climb ** 3 * luck * passed,
    }[id]();
    return Math.round(value);
  }

  #bots(id, last) {
    return Array.from({ length: BOT_COUNT }, (_, i) => ({ rank: i + 1, name: this.game.arenaBots.nameOf(i + 1), level: profileOf(i + 1).level, value: this.#botValue(id, i + 1, last) }));
  }

  /** Cả bảng, đã xếp hạng. */
  #table(id, last = false) {
    if (id === PEAKS.GUILD) return this.game.guilds.table().map(({ guild, power, place }) => ({ rank: place, name: guild.name, level: guild.level, value: Math.min(MOST, power), members: Object.keys(guild.members) }));
    const players = characterModel.listActive().map((c) => ({ character: c.id, name: c.name, level: c.level, value: this.#valueOf(id, sessionFor(this.game, c), last) })).filter((p) => p.value > 0);
    return [...players, ...this.#bots(id, last)].map((row, i) => ({ rank: i, ...row })).sort(higher).map((row, i) => ({ ...row, rank: i + 1 }));
  }

  /** Kết quả tuần trước, chốt một lần rồi giữ nguyên. */
  #results(id) {
    const week = weekStart(this.now());
    let state = worldModel.get(STORE);
    if (state?.week !== week) state = { week, tables: {} };
    if (!state.tables[id]) {
      const table = this.#table(id, true);
      state.tables[id] = { rows: table.slice(0, PEAK_SHOWN), players: table.filter((r) => r.character || r.members) };
      worldModel.save(STORE, state);
    }
    return state.tables[id];
  }

  // ---- Một người mở bảng ----

  #taken(session, id) {
    const { week, taken } = session.features.get(FEATURE, { week: 0, taken: {} });
    return week === weekStart(this.now()) ? taken[id] ?? [] : [];
  }

  #prizes(session, id, place) {
    const { data } = session.game;
    const things = ({ items = [] } = {}) => items.map(([item, count]) => ({ item: data.items.get(item), count })).filter((i) => i.item);
    const all = peakPrizes(id);
    const taken = this.#taken(session, id);
    const state = (type, ok) => (taken.includes(type) ? PRIZE.TAKEN : ok && this.#isClaiming() ? PRIZE.READY : PRIZE.LOCKED);
    return {
      top: { items: things(all.top), state: state(0, place === 1) },
      ranks: { items: things(prizeFor(all.ranks, place || Infinity) ?? all.ranks.at(-1)), state: state(1, place > 0) },
      free: { items: things(all.free), state: state(2, true) },
    };
  }

  #page(session, id) {
    const claiming = this.#isClaiming();
    const { character } = session;
    const table = claiming ? null : this.#table(id);
    const { rows, players } = claiming ? this.#results(id) : { rows: table.slice(0, PEAK_SHOWN), players: table };
    const mine = players.find((r) => r.character === character.id || r.members?.includes(character.id)) ?? { rank: 0, name: character.name, level: character.level, value: 0 };
    return { rows, mine, prizes: this.#prizes(session, id, mine.rank) };
  }

  open(session, { id }) {
    if (!Object.values(PEAKS).includes(id)) return;
    const week = weekStart(this.now());
    const from = this.#isClaiming() ? midnight(week, -7) : week;
    session.send(peakList({ id, starts: from + CLAIM_HOURS * HOUR, ends: midnight(from, 7), claimFrom: midnight(from, 7), claimTo: midnight(from, 7) + CLAIM_HOURS * HOUR, ...this.#page(session, id) }, this.game.itemMsg));
  }

  claim(session, { id, type }) {
    if (!Object.values(PEAKS).includes(id) || !TYPES[type]) return;
    const prize = this.#page(session, id).prizes[TYPES[type]];
    if (prize.state !== PRIZE.READY) return;
    const { taken = {}, week } = session.features.get(FEATURE, {});
    const now = weekStart(this.now());
    session.features.set(FEATURE, { week: now, taken: { ...(week === now ? taken : {}), [id]: [...this.#taken(session, id), type] } });
    session.reward({}, prize.items);
    session.send(awardHint({}, prize.items, this.game.itemMsg));
    this.open(session, { id });
  }
}
