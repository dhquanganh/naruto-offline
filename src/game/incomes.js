import { DAY_MS, midnight, weekStart } from './calendar.js';
import { GIFTS, PEAKS, RACES, RACE_RIVALS } from './data/incomes.js';
import { PRIZE, RUN, incomeChanged, incomeList } from './income-messages.js';
import { awardHint } from './messages.js';
import { thingsOf } from './rewards.js';
import { CLAIM_DAYS, OPENING_DAYS } from './metrics.js';

const FEATURE = 'incomes';
const FOREVER = new Date(2099, 0, 1).getTime();
const SPECIALS = 3;
const RANK_MARK = 100; // mã nhận giải theo hạng, để không trùng mã của các mốc
const FIRST_RIVAL = 60; // hạng bot của người dẫn đầu các đối thủ khai mở
const ONCE_KEY = 'ever';

export const prizeFor = (prizes, rank) => prizes.find((p) => rank <= p.upTo);
/** Đối thủ thứ mấy trong cuộc đua nào nhanh chậm khác nhau, cố định cho mỗi cuộc đua. */
const pace = (race, i) => 1 - i * 0.035 - (((race.id * 31 + i * 17) % 10) / 100);

/** Hoạt động khai mở, quà nạp và quà tiêu phí: những nút ở hàng trên màn hình chính dùng chung một gói tin. */
export class Incomes {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, metrics: session.metrics });
    this.claimed = session.features.get(FEATURE, {}); // mã kỳ -> { mã hoạt động: [mã phần thưởng] }
    this.metrics.watchers.push((metric) => this.#changed(metric));
  }

  #things = (items) => thingsOf(this.session.game, items);
  #settings = (key) => this.session.game.settings.get(key);

  // ---- Đã nhận gì ----

  #taken = (key, id) => this.claimed[key]?.[id] ?? [];
  #take(key, id, mark) {
    // Kỳ đã qua thì không cần nhớ nữa.
    const live = new Set([ONCE_KEY, 'opening', ...['day', 'week'].map((p) => this.#periodOf(p).key)]);
    this.claimed = Object.fromEntries(Object.entries(this.claimed).filter(([k]) => live.has(k)));
    (this.claimed[key] ??= {})[id] = [...this.#taken(key, id), mark];
    this.session.features.set(FEATURE, this.claimed);
  }

  #stateOf = (reached, taken) => (taken ? PRIZE.TAKEN : reached ? PRIZE.READY : PRIZE.LOCKED);

  // ---- Quà theo mốc ----

  #periodOf(period) {
    const now = this.now();
    if (period === 'day') return { key: `d${midnight(now)}`, starts: midnight(now), ends: midnight(now, 1) - 1000 };
    if (period === 'week') return { key: `w${weekStart(now)}`, starts: weekStart(now), ends: midnight(weekStart(now), 7) - 1000 };
    return { key: ONCE_KEY, starts: midnight(now), ends: FOREVER };
  }

  #gift(gift) {
    const { key, starts, ends } = this.#periodOf(gift.period);
    const value = this.metrics.shown(gift.period, gift.metric);
    const taken = this.#taken(key, gift.id);
    const goals = this.#settings(gift.event)[gift.part].map((g, i) => ({ mark: i + 1, state: this.#stateOf(value >= g.value, taken.includes(i + 1)), value: g.value, reward: g.prize.reward, items: this.#things(g.prize.items) }));
    return { id: gift.id, name: gift.name, values: [value], starts, prizeAt: starts, ends, goals, key };
  }

  // ---- Khai mở server ----

  get #isOver() { return this.now() >= this.metrics.openingEnd; }
  /** Hết bảy ngày và thêm mấy ngày nhận thưởng thì cả nhóm biến mất. */
  get #hasOpening() { return this.now() < midnight(this.metrics.openingEnd, CLAIM_DAYS); }

  #mine(race) {
    const { character, team, features } = this.session;
    const final = this.#isOver && features.get('openingEnd', {})[race.id];
    if (final !== undefined && final !== false) return final;
    if (race.value === 'level') return character.level;
    if (race.value === 'power') return Math.round(team.score);
    return this.metrics.shown('opening', race.value);
  }

  /** Cấp và lực chiến là số lúc này chứ không cộng dồn, nên lần đầu vào game sau khi hết kỳ phải chốt lại. */
  #settle() {
    if (!this.#isOver || this.session.features.get('openingEnd', null)) return;
    this.session.features.set('openingEnd', Object.fromEntries(RACES.map((race) => [race.id, this.#mine(race)])));
  }

  /** Các đối thủ cùng khai mở, tiến đều theo số ngày đã qua. */
  #rivals(race, peak) {
    const passed = Math.min(1, (this.now() - this.metrics.openingStart) / (OPENING_DAYS * DAY_MS));
    const grown = race.value === 'level' ? passed ** 0.5 : passed ** 1.2;
    return Array.from({ length: RACE_RIVALS }, (_, i) => ({
      name: this.session.game.arenaBots.nameOf(FIRST_RIVAL + i * 7), value: Math.max(race.value === 'level' ? 1 : 0, Math.round(peak * grown * Math.max(0.05, pace(race, i)))),
    }));
  }

  #race(race) {
    const { races, ranks: prizes } = this.#settings('opening');
    const { peak, goals } = races[RACES.indexOf(race)];
    const value = this.#mine(race);
    const over = this.#isOver;
    const taken = this.#taken('opening', race.id);
    const me = { name: this.session.character.name, value, me: true };
    const table = [me, ...this.#rivals(race, peak)].sort((a, b) => b.value - a.value || Number(Boolean(b.me)) - Number(Boolean(a.me)));
    const place = value > 0 ? table.indexOf(me) + 1 : 0;
    const rank = (row, i) => {
      const mark = RANK_MARK + i + 1;
      const mine = row.me && place > 0;
      return { mark, name: row.name, values: race.value === 'level' ? [row.value, 0] : [row.value], state: mine && over ? this.#stateOf(true, taken.includes(mark)) : PRIZE.LOCKED, items: this.#things(prizeFor(prizes, i + 1)?.items) };
    };
    const ranks = table.slice(0, prizes.at(-1).upTo).map(rank);
    return {
      id: race.id, place, values: race.value === 'level' ? [value, 0] : [value], starts: this.metrics.openingStart, prizeAt: this.metrics.openingEnd, ends: midnight(this.metrics.openingEnd, CLAIM_DAYS),
      state: over ? RUN.OVER : RUN.ON, ranks, specials: ranks.slice(0, SPECIALS), key: 'opening',
      goals: goals.map((g, i) => ({ mark: i + 1, state: this.#stateOf(value >= g.value, taken.includes(i + 1)), value: g.value, items: this.#things(g.items) })),
    };
  }

  // ---- Gửi và nhận ----

  #build(id) {
    const race = RACES.find((r) => r.id === id);
    if (race) return this.#hasOpening ? this.#race(race) : null;
    const gift = GIFTS.find((g) => g.id === id);
    return gift ? this.#gift(gift) : null;
  }

  #all() {
    const gifts = GIFTS.map((g) => this.#gift(g));
    const races = this.#hasOpening ? RACES.map((r) => this.#race(r)) : [];
    // Một hoạt động có mã trong khoảng này thì client mới hiện biểu tượng Bảng đỉnh cao; nội dung bảng do peaks.js gửi.
    const peak = { id: PEAKS.GOLD, starts: weekStart(this.now()), ends: midnight(weekStart(this.now()), 7) };
    return [...gifts, ...races, peak];
  }

  /** Trang quản lý vừa đổi mốc hoặc quà. */
  refresh() {
    this.shown = this.#readyCount();
    this.send();
  }

  send() {
    for (const packet of incomeList(this.#all(), this.session.game.itemMsg)) this.session.send(packet);
  }

  start() {
    this.#settle();
    this.refresh();
  }

  #readyCount = () => this.#all().reduce((sum, i) => sum + [...(i.goals ?? []), ...(i.ranks ?? [])].filter((p) => p.state === PRIZE.READY).length, 0);

  /** Vừa đạt thêm một mốc thì gửi lại để nút sáng lên. */
  #changed() {
    if (this.shown === undefined || this.checking) return;
    this.checking = true;
    this.session.later(() => {
      this.checking = false;
      const ready = this.#readyCount();
      if (ready !== this.shown) this.send();
      this.shown = ready;
    }, 300);
  }

  claim({ id, mark }) {
    const income = this.#build(id);
    const prize = income && [...income.goals, ...(income.ranks ?? [])].find((p) => p.mark === mark);
    if (prize?.state !== PRIZE.READY) return;
    const { session } = this;
    this.#take(income.key, id, mark);
    session.reward(prize.reward ?? {}, prize.items);
    session.send(awardHint(prize.reward ?? {}, prize.items, session.game.itemMsg));
    session.send(incomeChanged(this.#build(id), session.game.itemMsg));
    this.shown = this.#readyCount();
  }
}
