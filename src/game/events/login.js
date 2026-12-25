import { BOOKMARK_GIFT, HOLIDAY_LOGIN } from '../data/fun.js';
import { S2C } from '../commands.js';
import { BinaryWriter } from '../codec.js';
import { holidayAt } from '../holiday.js';
import { PRIZE, writeIncome } from '../income-messages.js';
import { awardHint } from '../messages.js';
import { midnight } from '../metrics.js';
import * as msg from './messages.js';

const FEATURE = 'holidayLogin';
const BOOKMARK = 'bookmark';
const DAYS = HOLIDAY_LOGIN.length;

const giver = (session) => ({ reward, items }) => {
  const things = items.map(([id, count]) => ({ item: session.game.data.items.get(id), count })).filter((i) => i.item);
  return { reward, items: things };
};
function give(session, prize) {
  session.reward(prize.reward, prize.items);
  session.send(awardHint(prize.reward, prize.items, session.game.itemMsg));
}

/** Quà đăng nhập bảy ngày kể từ hôm bắt đầu một dịp lễ, kể cả khi dịp lễ ngắn hơn. */
export class HolidayLogin {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, prizeOf: giver(session) });
  }

  /** Dịp lễ bắt đầu chưa quá bảy ngày. */
  #event() {
    const now = this.now();
    for (let back = 0; back < DAYS; back += 1) {
      const holiday = holidayAt(midnight(now, -back) + 1);
      if (holiday) return now < midnight(holiday.startsAt, DAYS) ? { id: holiday.id, starts: holiday.startsAt, ends: midnight(holiday.startsAt, DAYS) - 1000 } : null;
    }
    return null;
  }

  #state(event) {
    const state = this.session.features.get(FEATURE, {});
    return state.id === event.id ? state : { id: event.id, days: 0, last: 0, claimed: [] };
  }

  start() {
    const event = this.#event();
    if (!event) return;
    const state = this.#state(event);
    const today = midnight(this.now());
    if (state.last !== today) this.session.features.set(FEATURE, { ...state, days: state.days + 1, last: today });
    this.#send(event);
  }

  #send(event) {
    const { days, claimed } = this.#state(event);
    const goals = HOLIDAY_LOGIN.map((p, i) => ({ mark: i + 1, value: i + 1, state: claimed.includes(i + 1) ? PRIZE.TAKEN : days > i ? PRIZE.READY : PRIZE.LOCKED, ...this.prizeOf(p) }));
    this.session.send([S2C.HOLIDAY_LOGIN, writeIncome(new BinaryWriter(), { id: 0, values: [days], starts: event.starts, prizeAt: event.starts, ends: event.ends, goals }, this.session.game.itemMsg).end()]);
  }

  claim({ mark }) {
    const event = this.#event();
    const state = event && this.#state(event);
    if (!state || !HOLIDAY_LOGIN[mark - 1] || state.days < mark || state.claimed.includes(mark)) return;
    this.session.features.set(FEATURE, { ...state, claimed: [...state.claimed, mark] });
    give(this.session, this.prizeOf(HOLIDAY_LOGIN[mark - 1]));
    this.#send(event);
  }
}

/** Quà lưu trang game, mỗi nhân vật một lần. */
export class Bookmark {
  constructor(session) {
    Object.assign(this, { session, prizeOf: giver(session) });
  }

  get #isTaken() { return this.session.features.get(BOOKMARK, { taken: false }).taken; }

  start() { this.session.send(msg.bookmarkGift(this.#isTaken ? null : this.prizeOf(BOOKMARK_GIFT), this.session.game.itemMsg)); }

  claim() {
    if (this.#isTaken) return;
    this.session.features.set(BOOKMARK, { taken: true });
    give(this.session, this.prizeOf(BOOKMARK_GIFT));
    this.start();
  }
}
