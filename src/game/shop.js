import { ITEM } from './data/tables.js';
import { knownProp, resalePrice } from './equipment.js';

const MAX_BUY = 999;
const PREVIEW_LEVELS = 20; // hiện trước trang bị sắp mặc được

/** ƯỚC LƯỢNG: giá trang bị theo cấp yêu cầu. Cấp 60 trở lên của trang bị hiếm lấy giá trong bảng của game. */
const WHITE_PRICE = { 1: 500, 20: 6000, 40: 25_000, 60: 60_000, 80: 140_000, 100: 300_000 };
const RARE_PRICE = { 1: 600, 20: 6000, 40: 16_000 };
const SPECIAL_SWORDS = { 10_002: 40_000, 10_003: 80_000, 10_004: 160_000 };
const WEAPON_MARKUP = 1.4;
const GOODS = [
  { id: 250_501, price: 2000, currency: 'fame' },
  { id: 250_502, price: 5000, currency: 'fame' },
  { id: 250_503, price: 12_000, currency: 'fame' },
  { id: 250_504, price: 25_000, currency: 'fame' },
  { id: 250_042, price: 20, currency: 'gold' },
  { id: 250_041, price: 60, currency: 'gold' },
  { id: 250_040, price: 240, currency: 'gold' },
  { id: 250_101, price: 120, currency: 'gold' },
  { id: 250_106, price: 360, currency: 'gold' },
  { id: 250_801, price: 40_000, currency: 'silver' },
  { id: 250_802, price: 90_000, currency: 'silver' },
  { id: 250_803, price: 180_000, currency: 'silver' },
];

const priceOf = (item, prices) => Math.round(prices[item.useLevel] * (item.slot === 0 ? WEAPON_MARKUP : 1));
const byLevelAndSlot = (a, b) => a.item.useLevel - b.item.useLevel || a.item.slot - b.item.slot;

/** Các trang hàng cho một người chơi cấp level. */
export function shopTabs({ items, sales }, level, recruitable) {
  const equips = [...items.values()].filter((i) => i.type === ITEM.EQUIP && i.useLevel <= level + PREVIEW_LEVELS);
  const row = (sale) => ({ ...sale, item: items.get(sale.id) });
  // Bảng của game ghi mã tiền: 3 vàng, 6 uy danh, 22 số thẻ.
  const fromGame = (tab, currency) => (sales[tab] ?? []).map(({ id, price }) => row({ id, price, currency })).filter((r) => r.item);

  const white = equips.filter((i) => i.tier === 1 && WHITE_PRICE[i.useLevel])
    .map((item) => ({ item, price: Math.max(priceOf(item, WHITE_PRICE), resalePrice(item) + 1), currency: 'silver' }));
  const rare = [
    ...equips.filter((i) => i.tier === 3 && RARE_PRICE[i.useLevel]).map((item) => ({ item, price: priceOf(item, RARE_PRICE), currency: 'fame' })),
    ...['Equiplevel60', 'Equiplevel80', 'Equiplevel100'].flatMap((tab) => fromGame(tab, 'fame')).filter((r) => equips.includes(r.item)),
    ...equips.filter((i) => SPECIAL_SWORDS[i.id]).map((item) => ({ item, price: SPECIAL_SWORDS[item.id], currency: 'fame' })),
  ];
  const families = new Set(recruitable.list.map(recruitable.familyOf));
  const tabs = [
    { key: 'equip', name: 'Trang bị', rows: white.sort(byLevelAndSlot) },
    { key: 'rare', name: 'Hàng hiếm', rows: rare.sort(byLevelAndSlot) },
    { key: 'gem', name: 'Ngọc', rows: fromGame('Gemstone', 'gold').filter((r) => r.item.type === ITEM.GEM && knownProp(r.item.prop.type)) },
    { key: 'card', name: 'Thẻ ninja', rows: fromGame('fcard', 'cards').filter((r) => families.has(recruitable.familyOf(r.item.ninja))) },
    { key: 'goods', name: 'Đạo cụ', rows: GOODS.map(row).filter((r) => r.item) },
  ];
  return tabs.filter((t) => t.rows.length);
}

const CARD_SHOP = 'cardshop'; // nút mua thẻ trong bảng Chiêu mộ
const SOLD_TAB = 'sold';

/** Cửa hàng đang mở của một người chơi. */
export class Shop {
  #tabs = [];

  constructor({ inventory, session, pay }) {
    Object.assign(this, { inventory, session, pay });
  }

  open({ fun }) {
    const { game, character } = this.session;
    const tabs = shopTabs(game.data, character.level, game.recruitable);
    const { sold } = this.inventory;
    if (sold.length) tabs.push({ key: SOLD_TAB, name: 'Chuộc lại', rows: sold.map((entry) => ({ ...entry, ...this.inventory.worth(entry), entry })) });
    const first = fun === CARD_SHOP ? 'card' : fun;
    this.#tabs = tabs.sort((a, b) => (b.key === first) - (a.key === first));
    this.session.send(this.inventory.msg.shop(this.#tabs));
  }

  buy({ lablename, id, num }) {
    const row = this.#tabs.find((t) => t.key === lablename)?.rows[id - 1];
    if (!row || !Number.isInteger(num) || num < 1 || num > MAX_BUY) return;
    if (this.inventory.bagFull) {
      this.session.notify('Túi đã đầy', 'Hãy bán bớt hoặc cất vào kho rồi quay lại mua.');
      return;
    }
    if (lablename === SOLD_TAB) this.#buyBack(row);
    else this.#buyNew(row, num);
  }

  #buyBack({ entry, price, currency }) {
    if (!this.inventory.sold.includes(entry) || !this.pay({ [currency]: price })) return;
    this.inventory.restore(entry);
    this.open({ fun: SOLD_TAB }); // vẽ lại trang, client không tự gỡ hàng đã mua
  }

  #buyNew({ item, price, currency }, num) {
    const count = item.maxStack === 1 ? Math.min(num, this.inventory.freeSlots) : num;
    if (!this.pay({ [currency]: price * count })) return;
    this.inventory.add(item, count, { quality: item.qualities?.[0] });
    this.session.story?.happened('buy');
  }
}
