import { CURRENCY } from './currency.js';
import { THING } from './data/fun.js';
import { GUILD_HALL } from './data/guilds.js';
import { ITEM } from './data/tables.js';
import { knownProp, resalePrice } from './equipment.js';
import { Slot } from './events/slot.js';
import { plainName } from './text.js';

const MAX_BUY = 999;
const PREVIEW_LEVELS = 20; // hiện trước trang bị sắp mặc được

/** ƯỚC LƯỢNG: giá trang bị theo cấp yêu cầu. Cấp 60 trở lên của trang bị hiếm lấy giá trong bảng của game. */
const WHITE_PRICE = { 1: 500, 20: 6000, 40: 25_000, 60: 60_000, 80: 140_000, 100: 300_000, 120: 600_000 };
const RARE_PRICE = { 1: 600, 20: 6000, 40: 16_000 };
/** Vũ khí đặc biệt không rèn được: ba thanh đầu game bán bằng điểm, số còn lại là quà sự kiện. */
const SPECIAL_SWORDS = {
  10_002: 40_000, 10_003: 80_000, 10_004: 160_000, 10_001: 2_000_000, 9014: 3_000_000, 9015: 3_000_000, 9060: 5_000_000, 9061: 5_000_000, 9062: 5_000_000,
};
const WEAPON_MARKUP = 1.4;
const GOODS = [
  { id: 250_501, price: 2000, currency: 'fame' },
  { id: 250_502, price: 5000, currency: 'fame' },
  { id: 250_503, price: 12_000, currency: 'fame' },
  { id: 250_504, price: 25_000, currency: 'fame' },
  { id: 250_506, price: 120_000, currency: 'fame' },
  { id: 250_042, price: 20, currency: 'gold' },
  { id: 250_041, price: 60, currency: 'gold' },
  { id: 250_040, price: 240, currency: 'gold' },
  { id: 250_101, price: 120, currency: 'gold' },
  { id: 250_106, price: 360, currency: 'gold' },
  // Lệnh thuyền của Đại hải trình.
  { id: 119_747, price: 5000, currency: 'silver' },
  { id: 119_748, price: 40_000, currency: 'silver' },
  { id: 119_749, price: 10, currency: 'gold' },
  { id: 119_750, price: 30, currency: 'gold' },
  { id: 119_751, price: 80, currency: 'gold' },
];
/** Đồ của sự kiện, giá sửa ở trang quản lý. */
const eventGoods = (settings) => [{ id: THING.FOOD_ORDER, price: settings.get('slot').orderPrice, currency: 'gold' }, { id: THING.BLACK_PEARL, price: settings.get('realm').pearlPrice, currency: 'gold' }];
/** Thẻ mà bảng hàng của game không bán ở đâu: giá bằng số thẻ, theo hạng của nhẫn giả. */
const CARD_PRICE = { 3: 20, 4: 100, 5: 300, 6: 600, 7: 2000, 8: 4000 };

const GIFT_GOLD = 5; // lễ kim, client cũng gộp chung với vàng
/** Mã tiền trong bảng hàng -> tên tiền, hoặc mã vật phẩm dùng để đổi. null nếu bản offline không có loại đó. */
const currencyOf = (code) => (code < 0 ? -code : code === GIFT_GOLD ? 'gold' : CURRENCY[code] ?? null);

const priceOf = (item, prices) => Math.round(prices[item.useLevel] * (item.slot === 0 ? WEAPON_MARKUP : 1));
const byLevelAndSlot = (a, b) => a.item.useLevel - b.item.useLevel || a.item.slot - b.item.slot;
const unique = (rows) => rows.filter((r, i) => rows.findIndex((o) => o.item === r.item) === i);

/** Hàng thêm ở trang quản lý đứng trước, và thay cho món cùng loại có sẵn. */
const withExtra = (extra, rows) => [...extra, ...rows.filter((r) => !extra.some((e) => e.item === r.item))];

/** Các trang hàng cho một người chơi cấp level. game: GameServer. */
export function shopTabs({ data: { items, sales, recruits, ninjas }, recruitable, settings }, level) {
  const equips = [...items.values()].filter((i) => i.type === ITEM.EQUIP && i.useLevel <= level + PREVIEW_LEVELS);
  const row = (sale) => ({ ...sale, item: items.get(sale.id) });
  const fromGame = (...tabs) => tabs.flatMap((tab) => sales[tab] ?? [])
    .map(({ id, price, currency }) => row({ id, price, currency: currencyOf(currency) }))
    .filter((r) => r.item && r.currency);

  const white = equips.filter((i) => i.tier === 1 && WHITE_PRICE[i.useLevel])
    .map((item) => ({ item, price: Math.max(priceOf(item, WHITE_PRICE), resalePrice(item) + 1), currency: 'silver' }));
  const rare = [
    ...equips.filter((i) => i.tier === 3 && RARE_PRICE[i.useLevel]).map((item) => ({ item, price: priceOf(item, RARE_PRICE), currency: 'fame' })),
    ...fromGame('Equiplevel60', 'Equiplevel80', 'Equiplevel100', 'Equiplevel120').filter((r) => equips.includes(r.item)),
    ...equips.filter((i) => SPECIAL_SWORDS[i.id]).map((item) => ({ item, price: SPECIAL_SWORDS[item.id], currency: 'fame' })),
  ];

  // Thẻ của mọi nhân vật chiêu mộ được: theo bảng của game, ai không có trong đó thì bán bằng số thẻ.
  const needed = new Set(recruitable.list.flatMap((id) => recruits.get(id).items.map((i) => i.id)));
  const cards = fromGame('fcard', 'xiaocard', 'wuyingcard', 'SSScard').filter((r) => needed.has(r.item.id) || !r.item.ninja);
  const missing = [...needed].filter((id) => !cards.some((r) => r.item.id === id)).map((id) => items.get(id)).filter((item) => ninjas.has(item?.ninja))
    .map((item) => ({ item, price: CARD_PRICE[ninjas.get(item.ninja).rank], currency: 'cards' }));

  const crossServer = fromGame('Crossserver').filter((r) => r.item.type === ITEM.MATERIAL && !r.item.ninja && !cards.some((c) => c.item === r.item));
  const tabs = [
    { key: 'equip', name: 'Trang bị', rows: white.sort(byLevelAndSlot) },
    { key: 'rare', name: 'Hàng hiếm', rows: rare.sort(byLevelAndSlot) },
    { key: 'forge', name: 'Công thức', rows: fromGame('EquipVIP50', 'EquipVIP90', 'EquipVIP100').filter((r) => r.item.type === ITEM.RECIPE) },
    { key: 'gem', name: 'Ngọc', rows: fromGame('Gemstone').filter((r) => r.item.type === ITEM.GEM && knownProp(r.item.prop.type)) },
    { key: 'card', name: 'Thẻ ninja', rows: [...cards, ...missing] },
    { key: 'form', name: 'Biến hình', rows: fromGame('changeshop').filter((r) => r.item.type === ITEM.BOOST) },
    { key: 'goods', name: 'Đạo cụ', rows: unique([...[...GOODS, ...eventGoods(settings)].map(row).filter((r) => r.item), ...fromGame('Material').filter((r) => r.price > 0), ...crossServer]) },
    { key: 'boost', name: 'Bùa, bình', rows: fromGame('Buffshop').filter((r) => r.item.type !== ITEM.EQUIP) },
    { key: 'guild', name: 'Cống hiến', rows: settings.get('guild').shop.map(row).filter((r) => r.item) },
    { key: 'points', name: 'Đổi điểm', rows: settings.get('slot').shop.map((r) => row({ ...r, currency: 'points' })).filter((r) => r.item) },
  ];
  const extra = settings.get('shop').goods.map(row).filter((r) => r.item);
  return tabs.map((t) => ({ ...t, rows: withExtra(extra.filter((r) => r.tab === t.key), t.rows) })).filter((t) => t.rows.length);
}

/** Nút cửa hàng nằm trong các bảng khác: Chiêu mộ, Biến hình, Đấu trường. Mỗi nút chỉ mở trang của nó. */
const TAB_OF_BUTTON = { cardshop: 'card', changeshop: 'form', epshop: 'rare', Jfshop: 'points', guild: 'guild' };
const SOLD_TAB = 'sold';
const OWN_SHOPS = ['form', 'points', 'guild']; // những trang chỉ mở từ nút riêng: khung cửa hàng chỉ đủ chỗ cho mười trang

/** Cửa hàng đang mở của một người chơi. */
export class Shop {
  #tabs = [];

  constructor({ inventory, session, pay }) {
    Object.assign(this, { inventory, session, pay });
  }

  /** Trang Sự kiện và trang VIP của tuần này. */
  #eventTabs() {
    const { festival, wallet } = this.session;
    const named = (row) => ({ ...row, currency: typeof row.currency === 'string' ? row.currency : currencyOf(row.currency) });
    return (festival?.tabs(wallet.vip.level) ?? []).map((tab) => ({ ...tab, seconds: festival.secondsLeft, rows: tab.rows.map(named).filter((r) => r.currency) }));
  }

  /** Client đếm ngược tới 0 thì hỏi lại trang đó: gửi hàng của sự kiện kế tiếp. */
  tabEnded({ lablename }) {
    const tab = this.#eventTabs().find((t) => t.key === lablename);
    if (!tab) return;
    this.#tabs = this.#tabs.map((t) => (t.key === lablename ? tab : t));
    this.session.send(this.inventory.msg.shopLimitTab(tab, tab.seconds));
  }

  open({ fun }) {
    const only = TAB_OF_BUTTON[this.session.place?.key === GUILD_HALL ? 'guild' : fun]; // đứng trong tổng đàn thì nút nào cũng mở cửa hàng của bang
    const { game, character } = this.session;
    const tabs = [...this.#eventTabs(), ...shopTabs(game, character.level)];
    const { sold } = this.inventory;
    if (sold.length) tabs.push({ key: SOLD_TAB, name: 'Chuộc lại', rows: sold.map((entry) => ({ ...entry, ...this.inventory.worth(entry), entry })) });
    this.#tabs = tabs.filter((t) => (only ? t.key === only : !OWN_SHOPS.includes(t.key))).sort((a, b) => (b.key === fun) - (a.key === fun));
    this.session.send(this.inventory.msg.shop(this.#tabs));
  }

  buy({ lablename, id, num }) {
    const tab = this.#tabs.find((t) => t.key === lablename);
    const row = tab?.rows[id - 1];
    if (!row || !Number.isInteger(num) || num < 1 || num > MAX_BUY) return;
    if (this.inventory.bagFull) {
      this.session.notify('Túi đã đầy', 'Hãy bán bớt hoặc cất vào kho rồi quay lại mua.');
      return;
    }
    if (lablename === SOLD_TAB) this.#buyBack(row);
    else if (row.counter) this.#buyLimited(tab, row, num);
    else this.#buyNew(row, num);
  }

  /** Hàng sự kiện: mỗi món chỉ mua được chừng ấy trong một kỳ. */
  #buyLimited(tab, row, num) {
    const { festival } = this.session;
    if (festival.isOver(tab)) {
      this.session.notify('Sự kiện đã kết thúc', 'Cửa hàng đã chuyển sang sự kiện mới.');
      return this.open({ fun: tab.key });
    }
    const bought = this.#buyNew(row, Math.min(num, row.left));
    if (!bought) return undefined;
    festival.bought(row, bought);
    return this.session.send(this.inventory.msg.shopRow(tab, tab.rows.indexOf(row)));
  }

  /** currency: tên tiền hoặc mã vật phẩm. Client chỉ tự kiểm tra tiền, nên thiếu vật phẩm thì phải báo. */
  #charge(currency, amount) {
    if (currency === 'gateChakra') return this.session.gates.spendChakra(amount);
    if (typeof currency === 'string') return this.pay({ [currency]: amount });
    if (this.inventory.count(currency) >= amount) {
      this.inventory.take(currency, amount);
      return true;
    }
    const name = plainName(this.inventory.data.items.get(currency).name);
    this.session.notify('Chưa đủ nguyên liệu', `Cần ${amount} ${name}, bạn đang có ${this.inventory.count(currency)}. ${this.session.festival?.current.coin === currency ? 'Nhặt thêm ở ải, phó bản, boss, đấu trường và quà online.' : 'Thắng ở bãi luyện tập để kiếm thêm.'}`);
    return false;
  }

  #buyBack({ entry, price, currency }) {
    if (!this.inventory.sold.includes(entry) || !this.#charge(currency, price)) return;
    this.inventory.restore(entry);
    this.open({ fun: SOLD_TAB }); // vẽ lại trang, client không tự gỡ hàng đã mua
  }

  /** Trả về số đã mua. */
  #buyNew({ item, price, currency }, num) {
    const count = item.maxStack === 1 ? Math.min(num, this.inventory.freeSlots) : num;
    if (count < 1 || !this.#charge(currency, price * count)) return 0;
    this.inventory.add(item, count, { quality: item.qualities?.[0] });
    this.session.story?.happened('buy');
    if (currency === 'points') Slot.tellBuy(this.session.game, { name: this.session.character.name, item });
    return count;
  }
}
