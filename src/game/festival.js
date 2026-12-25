import { WEEK_MS, midnight, weekStart } from './calendar.js';
import { ANCHOR, COIN_PRICE, COIN_STOCK, COINS, COINS_PER_TOP_UP, COUPON, COUPONS_PER_BADGE, JADE, LEFT_OUT, VIP_TIERS } from './data/festival.js';
import { awardHint } from './messages.js';
import { plainName } from './text.js';

const FEATURE = 'festival';
const DAYS = 7;

/** Sự kiện của tuần này. week: số tuần kể từ mốc, dùng để biết đã sang sự kiện khác. */
export function festivalAt(festivals, time) {
  const monday = weekStart(time);
  const week = Math.round((monday - ANCHOR.monday) / WEEK_MS);
  const first = festivals.findIndex((f) => f.code === ANCHOR.code);
  const index = (((first + week) % festivals.length) + festivals.length) % festivals.length;
  return { ...festivals[index], week, endsAt: midnight(monday, DAYS) };
}

/** Sự kiện hằng tuần của một người chơi: tiền sự kiện rơi khắp nơi, đổi ở trang Sự kiện của Cửa hàng, mỗi món mua có giới hạn. */
export class Festival {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, features: session.features, data: session.game.data });
  }

  get current() { return festivalAt(this.data.festivals, this.now()); }
  get secondsLeft() { return Math.max(0, Math.ceil((this.current.endsAt - this.now()) / 1000)); }
  get coinName() { return plainName(this.data.items.get(this.current.coin).name); }

  /** Sang sự kiện khác thì số đã mua tính lại từ đầu. */
  #state() {
    const { week } = this.current;
    const state = this.features.get(FEATURE, {});
    return state.week === week ? state : { week, bought: {}, redeemed: false, greeted: false, loginDay: state.loginDay };
  }

  #save = (change) => this.features.set(FEATURE, { ...this.#state(), ...change });

  // ---- Tiền sự kiện ----

  #things = (id, count) => (count > 0 && this.data.items.has(id) ? [{ item: this.data.items.get(id), count: Math.round(count) }] : []);
  /** Tiền sự kiện dưới dạng vật phẩm, để ghép vào phần thưởng của hệ thống khác. */
  coins = (count) => this.#things(this.current.coin, count);
  jades = (count) => this.#things(JADE, count);

  /** Phát ngay và hiện lên màn hình, dùng khi bảng thưởng của hệ thống đó không còn chỗ. */
  give(items) {
    if (!items.length) return;
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
  }

  toppedUp = (gold) => this.give(this.coins(gold * COINS_PER_TOP_UP));

  // ---- Vào game, đổi sự kiện ----

  start() {
    this.#greet();
    this.#waitForNext();
  }

  /** Báo sự kiện mới, và tặng quà đăng nhập của ngày. */
  #greet() {
    const { session, coinName } = this;
    const state = this.#state();
    const today = new Date(this.now()).toLocaleDateString('sv');
    const isNew = !state.greeted;
    const lines = [];
    if (state.loginDay !== today) {
      const gift = this.coins(COINS.LOGIN);
      session.gain({}, gift);
      if (gift.length) lines.push(`Quà đăng nhập hôm nay: ${COINS.LOGIN} ${coinName}.`);
    }
    this.#save({ greeted: true, loginDay: today });
    if (isNew) lines.unshift(`Sự kiện tuần này dùng ${coinName}. Nhặt ở ải, càn quét, phó bản, chiến dịch, boss, đấu trường và quà online, rồi đổi quà ở trang Sự kiện của Cửa hàng. Tiền của sự kiện trước đổi sang được 1 ăn 1.`);
    if (lines.length) session.notify(isNew ? `Sự kiện mới: ${coinName}` : 'Quà đăng nhập', lines.join('<br>'));
  }

  #waitForNext() {
    this.session.later(() => {
      this.#greet();
      this.#waitForNext();
    }, this.current.endsAt - this.now() + 1000);
  }

  // ---- Hàng bán ----

  #tab(key, name, rows) {
    const { items } = this.data;
    const { bought } = this.#state();
    const { week, endsAt } = this.current;
    return {
      key, name, week, endsAt,
      rows: rows.filter((r) => items.has(r.id) && !LEFT_OUT.includes(r.id)).map((r) => {
        const count = `${key}:${r.id}`;
        return { item: items.get(r.id), price: r.price, currency: r.currency, count: 1, counter: count, left: Math.max(0, r.stock - (bought[count] ?? 0)) };
      }),
    };
  }

  /** Trang Sự kiện, và trang VIP cho người đủ bậc. rows chưa đổi mã tiền sang tên, việc đó của shop.js. */
  tabs(vipLevel) {
    const { coin, rows, vip } = this.current;
    const [exchange, ...others] = rows;
    const tier = VIP_TIERS.find((t) => vipLevel >= t && vip[t]);
    const buyCoins = { id: coin, price: COIN_PRICE, currency: 'gold', stock: COIN_STOCK };
    // Hai dòng cùng bán tiền sự kiện, nên dòng mua bằng nguyên bảo phải có bộ đếm riêng.
    // Hàng thêm ở trang quản lý đứng ngay sau hai dòng đó, và thay cho món cùng loại có sẵn.
    const extra = this.session.game.settings.get('shop').event.map(({ id, price, stock }) => ({ id, price, stock, currency: -coin }));
    const main = this.#tab('event', 'Sự kiện', [exchange, ...extra, ...others.filter((r) => !extra.some((e) => e.id === r.id))]);
    const [paid] = this.#tab('eventgold', '', [buyCoins]).rows;
    main.rows.splice(1, 0, ...(paid ? [paid] : []));
    return [main, ...(tier ? [this.#tab('eventvip', `VIP${tier}`, vip[tier])] : [])];
  }

  isOver = (tab) => tab.week !== undefined && tab.week !== this.current.week;

  bought(row, count) {
    const { bought } = this.#state();
    this.#save({ bought: { ...bought, [row.counter]: (bought[row.counter] ?? 0) + count } });
    row.left -= count;
  }

  /** Đủ phiếu thì đổi lấy huy hiệu VIP của sự kiện, mỗi sự kiện một lần. Trả về lý do nếu chưa đổi được. */
  redeemCoupons() {
    const { inventory } = this.session.team;
    const badge = this.data.items.get(this.current.badge);
    if (this.#state().redeemed) return 'Sự kiện này đã đổi phiếu một lần rồi.';
    if (!badge || inventory.count(COUPON) < COUPONS_PER_BADGE) return `Cần ${COUPONS_PER_BADGE} phiếu để đổi lấy ${badge ? plainName(badge.name) : 'huy hiệu'}.`;
    inventory.take(COUPON, COUPONS_PER_BADGE);
    this.#save({ redeemed: true });
    this.give([{ item: badge, count: 1 }]);
    return null;
  }
}
