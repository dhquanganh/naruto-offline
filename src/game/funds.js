import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { GROWTH_FROM, GROWTH_PLANS, HOLIDAY_PLANS } from './data/funds.js';
import { today } from './features.js';
import { awardHint } from './messages.js';

const FEATURE = 'funds';
const GROWTH = 1;
const HOLIDAY = 2;
const WAITING = 0;
const READY = 1;
const TAKEN = 2;
const LOAD_WAITS = [800, 2500];
const NO_DEADLINE = 99 * 86_400; // bản một người mua lúc nào cũng được, nhưng bảng của client luôn hiện đồng hồ

const writePrize = (w, { need, gift, state }) => w.ints(need, gift, state);
/** Hai gói để chọn mua. until: Quỹ trưởng thành cần số giây còn lại, Quỹ ngày lễ lại cần thời điểm kết thúc. */
const offers = (type, plans, until) => [S2C.FUND_OFFERS, new BinaryWriter().int(type).list(plans, (w, p) => {
  const total = p.prizes.reduce((sum, [, gift]) => sum + gift, 0);
  return w.list(p.prizes, (_, [need, gift]) => writePrize(w, { need, gift, state: WAITING })).ints(p.price, p.id, Math.round((total / p.price) * 100)).str(p.name);
}).int(until).end()];
/** Các mốc của gói đã mua. value: cấp, hoặc số ngày đã đăng nhập. */
const progress = (type, value, prizes, boughtAt, name) => [S2C.FUND_PRIZES, new BinaryWriter().ints(type, value).list(prizes, writePrize).int(Math.floor(boughtAt / 1000)).str(name).end()];

/** Quỹ trưởng thành (hoàn phiếu theo cấp, mỗi nhân vật một lần) và Quỹ ngày lễ (hoàn theo ngày đăng nhập, mỗi dịp lễ một lần). */
export class Funds {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, features: session.features, opened: new Set() });
    this.state = this.features.get(FEATURE, { [GROWTH]: null, [HOLIDAY]: null });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #plans = (type) => (type === GROWTH ? GROWTH_PLANS : HOLIDAY_PLANS);
  #planOf = (type) => this.#plans(type).find((p) => p.id === this.state[type]?.plan);
  #value = (type) => (type === GROWTH ? this.session.character.level : this.state[HOLIDAY]?.days ?? 0);

  #prizes(type) {
    const { claimed } = this.state[type];
    const value = this.#value(type);
    return this.#planOf(type).prizes.map(([need, gift]) => ({ need, gift, state: claimed.includes(need) ? TAKEN : value >= need ? READY : WAITING }));
  }

  #isRunning = (type) => Boolean(this.#planOf(type)) && this.#prizes(type).some((p) => p.state !== TAKEN);

  /** Còn mua được không. Quỹ ngày lễ chỉ bán trong dịp lễ, và gói cũ phải nhận xong đã. */
  #onSale(type) {
    if (this.#isRunning(type)) return false;
    if (type === GROWTH) return !this.state[GROWTH] && this.session.character.level >= GROWTH_FROM;
    const { current } = this.session.holiday;
    return Boolean(current) && this.state[HOLIDAY]?.holiday !== current.id;
  }

  // ---- Gửi cho client ----

  /** Vào game: tính thêm một ngày cho Quỹ ngày lễ. */
  start() {
    const fund = this.state[HOLIDAY];
    if (fund && fund.last !== today()) {
      Object.assign(fund, { days: fund.days + 1, last: today() });
      this.#save();
    }
    this.sendButtons();
  }

  sendButtons() {
    const shown = [GROWTH, HOLIDAY].map((type) => Number(this.#isRunning(type) || this.#onSale(type)));
    this.shown = shown.join();
    this.session.send([S2C.FUND_BUTTONS, new BinaryWriter().ints(...shown).end()]);
  }

  /** Lên cấp có thể làm nút hiện ra. */
  levelChanged() {
    if (this.shown === undefined) return;
    const now = [GROWTH, HOLIDAY].map((type) => Number(this.#isRunning(type) || this.#onSale(type))).join();
    if (now !== this.shown) this.sendButtons();
  }

  /** Người chơi bấm nút. Client bỏ qua câu trả lời tới trước khi tải xong giao diện, nên lần đầu phải gửi nhắc lại. */
  open({ type }) {
    if (type !== GROWTH && type !== HOLIDAY) return;
    this.send({ type });
    if (this.opened.has(type)) return;
    this.opened.add(type);
    for (const wait of LOAD_WAITS) this.session.later(() => this.send({ type }), wait);
  }

  send({ type }) {
    const { session, state } = this;
    if (this.#isRunning(type)) session.send(progress(type, this.#value(type), this.#prizes(type), state[type].boughtAt, state[type].name));
    else if (this.#onSale(type)) session.send(offers(type, this.#offers(type), type === GROWTH ? NO_DEADLINE : Math.floor(session.holiday.current.endsAt / 1000)));
    else session.notify('Quỹ', 'Bạn đã nhận đủ mọi mốc của quỹ này.');
  }

  #offers = (type) => (type === GROWTH ? GROWTH_PLANS : HOLIDAY_PLANS.map((p) => ({ ...p, name: `Quỹ ${this.session.holiday.current.name}, ${p.name}` })));

  // ---- Mua, nhận ----

  buy({ type, prizetype }) {
    if ((type !== GROWTH && type !== HOLIDAY) || !this.#onSale(type)) return;
    const { session } = this;
    const plan = this.#offers(type).find((p) => p.id === prizetype);
    if (!plan) return;
    if (!session.team.pay({ gold: plan.price })) {
      session.notify('Không đủ nguyên bảo', `${plan.name} giá ${plan.price} nguyên bảo hoặc phiếu.`);
      return;
    }
    this.state[type] = { plan: plan.id, name: plan.name, boughtAt: this.now(), claimed: [], ...(type === HOLIDAY && { holiday: session.holiday.current.id, days: 1, last: today() }) };
    this.#save();
    this.send({ type });
    this.sendButtons();
  }

  claim({ type, prizeid }) {
    if (!this.state[type] || !this.#planOf(type)) return;
    const prize = this.#prizes(type).find((p) => p.need === prizeid);
    if (prize?.state !== READY) return;
    this.state[type].claimed.push(prizeid);
    this.#save();
    const reward = { gift: prize.gift };
    this.session.reward(reward);
    this.session.send(awardHint(reward, [], this.session.game.itemMsg));
    if (this.#isRunning(type)) this.send({ type });
    this.sendButtons();
  }
}
