import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { COINS } from './data/festival.js';
import { today } from './features.js';
import { awardHint, awardObject, writeAward } from './messages.js';

const WEEK = 'loginWeek';
const ONLINE = 'online';
const MINUTE = 60_000;
/** Quà bảy ngày đăng nhập đầu tiên. ƯỚC LƯỢNG, như quà online bên dưới. */
const WEEK_PRIZES = [
  { reward: { gift: 50, silver: 50_000 }, items: [[250_120, 2]] },
  { reward: { gift: 50, arcana: 300 }, items: [[250_501, 5]] },
  { reward: { gift: 80, silver: 150_000 }, items: [[250_101, 1], [269_000, 2]] },
  { reward: { gift: 80, transform: 500 }, items: [[250_012, 2]] },
  { reward: { gift: 100, silver: 300_000 }, items: [[250_121, 2]] },
  { reward: { gift: 100, gateShards: 10 }, items: [[110_001, 30]] },
  { reward: { gift: 200, silver: 500_000 }, items: [[250_122, 2], [250_040, 3]] },
];
/** Quà online mỗi ngày: chơi đủ số phút kể từ món trước thì nhận. */
const ONLINE_PRIZES = [
  { minutes: 1, reward: { silver: 20_000 }, items: [[250_017, 2]] },
  { minutes: 5, reward: { arcana: 100 }, items: [[260_034, 1]] },
  { minutes: 10, reward: { silver: 50_000 }, items: [[250_042, 1]] },
  { minutes: 20, reward: { gift: 10 }, items: [[110_001, 5]] },
  { minutes: 30, reward: { gift: 20 }, items: [[250_041, 1]] },
  { minutes: 60, reward: { gift: 40 }, items: [[250_040, 1], [250_013, 3]] },
];
const LOCKED = 0;
const READY = 1;
const TAKEN = 2;

/** Quà đăng nhập bảy ngày và quà online. */
export class LoginGifts {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, features: session.features, since: now() });
    this.timer = null;
  }

  #items = (items) => items.map(([id, count]) => ({ item: this.session.game.data.items.get(id), count })).filter((i) => i.item);

  /** Quà online kèm tiền sự kiện của tuần. */
  #onlineItems = (prize, step) => [...this.#items(prize.items), ...(this.session.festival?.coins(COINS.ONLINE[step]) ?? [])];

  #give({ reward, items }, list = this.#items(items)) {
    this.session.reward(reward, list);
    this.session.send(awardHint(reward, list, this.session.game.itemMsg));
  }

  start() {
    const week = this.#week();
    if (week.last !== today() && week.days < WEEK_PRIZES.length) this.features.set(WEEK, { ...week, last: today(), days: week.days + 1 });
    this.sendWeek();
    this.sendOnline();
  }

  stop() {
    clearTimeout(this.timer);
    const state = this.#online();
    this.features.set(ONLINE, { ...state, played: this.#played(state) }); // thời gian đã chơi được giữ cho lần sau
  }

  // ---- Bảy ngày đầu ----

  #week = () => this.features.get(WEEK, { days: 0, claimed: [], last: '' });

  /** Nhận hết thì không gửi nữa, client tự bỏ nút. */
  sendWeek() {
    const { days, claimed } = this.#week();
    const { itemMsg } = this.session.game;
    const w = new BinaryWriter().ints(0, 0).int(0).str('').int(0).str('').str('').str('');
    w.int(claimed.length < WEEK_PRIZES.length ? 1 : 2).int(0).int(0);
    w.list([...WEEK_PRIZES.entries()], (_, [i, p]) => {
      w.ints(i + 1, claimed.includes(i + 1) ? TAKEN : days > i ? READY : LOCKED, i + 1);
      writeAward(w, p.reward, this.#items(p.items), itemMsg.writeItem);
    });
    this.session.send([S2C.LOGIN_WEEK, w.str('').end()]);
  }

  claimWeek({ mark }) {
    const week = this.#week();
    if (!WEEK_PRIZES[mark - 1] || week.days < mark || week.claimed.includes(mark)) return;
    this.features.set(WEEK, { ...week, claimed: [...week.claimed, mark] });
    this.#give(WEEK_PRIZES[mark - 1]);
    this.sendWeek();
  }

  // ---- Quà online ----

  #online() {
    const state = this.features.get(ONLINE, { day: '' });
    if (state.day === today()) return state;
    if (state.day) this.since = this.now(); // vừa sang ngày mới
    return { day: today(), step: 0, played: 0 };
  }

  #played = (state) => state.played + this.now() - this.since;

  sendOnline() {
    const state = this.#online();
    const prize = ONLINE_PRIZES[state.step];
    clearTimeout(this.timer);
    const left = prize ? Math.max(0, prize.minutes * MINUTE - this.#played(state)) : 0;
    const award = prize ? awardObject(prize.reward, this.#onlineItems(prize, state.step), this.session.game.itemMsg.itemObject) : awardObject({}, [], null);
    this.session.send([S2C.ONLINE_GIFT, { state: prize ? 1 : 0, lefttime: Math.ceil(left / 1000), cangetprize: Boolean(prize) && left === 0, prizename: '', award }]);
    if (!left) return;
    this.timer = setTimeout(() => this.sendOnline(), left);
    this.timer.unref();
  }

  claimOnline() {
    const state = this.#online();
    const prize = ONLINE_PRIZES[state.step];
    if (!prize || this.#played(state) < prize.minutes * MINUTE) return;
    this.since = this.now();
    this.features.set(ONLINE, { ...state, step: state.step + 1, played: 0 });
    this.#give(prize, this.#onlineItems(prize, state.step));
    this.sendOnline();
  }
}
