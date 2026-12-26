import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { CURRENCY_CODE } from './currency.js';
import { ITEM } from './data/tables.js';
import { propAt, resalePrice, strengthenCost, suitOf } from './equipment.js';

export const BAG_SIZE = 108; // đủ ba trang, không phải mua thêm ô
export const STORE_SIZE = 162;
const BOUGHT_SLOTS = 72;

/** Mã nơi chứa của client. */
const PLACE_CODE = { bag: 0, worn: 2, store: 4, bench: 6 };

export const guidOf = (entry) => (entry.id ? `item-${entry.id}` : '');
export const idOfGuid = (guid) => (/^item-\d+$/.test(guid) ? Number(guid.slice(5)) : 0);

const equipProps = ({ item, level = 0 }) =>
  item.props.map((p) => ({ type: p.type, base: propAt(p, 0), count: propAt(p, level), nc: propAt(p, level + 1) }));

/** Giống PlayerBuff.ParseBuff. left: số giây còn lại. */
/** effect, shown: hình trên đầu nhân vật và có đang hiện không. Client chỉ cho chọn những bùa có hình. */
const boostObject = (b, left = b.seconds, { effect = 0, shown = false } = {}) => ({
  id: b.id, icon: b.icon, ip: b.location, m: effect, magic: 0, type: b.timing, time: left, dbc: true, at: b.scope, cm: b.clearing,
  ep: b.effects.map((e) => ({ t: e.type, c: e.value })), t: b.kind, level: b.level, isshow: shown, af: 0, afn: '', name: b.name, tips: '',
});

/** Client vẽ viền lấp lánh theo số này. Chỉ trang bị mới có, đúng màu phẩm của nó; món khác gửi màu trắng để không lấp lánh. */
const WHITE = 1;
const glowOf = (item) => (item.type === ITEM.EQUIP ? item.color : WHITE);

const suitTips = (suit) => suit.effects.map((e) => ({ count: e.pieces, talent: e.talent.id, effect: 0 }));

/**
 * Hai cách viết một vật phẩm, giống Item.parseBinary và Item.ParserItemObj của client.
 * entry: { item, count, id, pos, level, quality, gems }; chỉ item là bắt buộc.
 */
export function createItemWriter(data) {
  const NO_BOOST = { id: 0, kind: 0, icon: 0, location: 0, level: 0, timing: 0, seconds: 0, clearing: 0, scope: 0, effects: [] };
  const boostOf = (item) => data.boosts.get(item.boost) ?? NO_BOOST;
  const materialsOf = (recipe) =>
    [{ id: recipe.base, count: 1 }, ...recipe.materials].map(({ id, count }) => ({ id, count, icon: data.items.get(id).icon, color: data.items.get(id).color, name: data.items.get(id).name }));

  function writeItem(w, entry) {
    const { item, count = 1, pos = -1, level = 0, quality = 0, gems = [] } = entry;
    w.ints(item.type, pos, item.id).str(guidOf(entry)).ints(glowOf(item), item.icon);
    w.ints(resalePrice(item, level), item.sellType, count, item.maxStack).ints(0, 0);
    if (item.type === ITEM.MATERIAL) return w.int(0);
    if (item.type === ITEM.SCRIPT) return w.int(item.useLevel);
    if (item.type === ITEM.SHARD) return writeItem(w, { item: data.items.get(item.makes) });
    if (item.type === ITEM.CRYSTAL) return w.ints(item.shards, item.chakra);
    if (item.type === ITEM.PORTRAIT) return w.ints(item.prop.type, item.prop.value, item.appr);
    if (item.type === ITEM.TREASURE) return w.str('').str('').ints(0, 0);
    if (item.type === ITEM.BOOST) {
      const b = boostOf(item);
      w.ints(b.id, b.kind, b.icon, b.location, b.level, b.timing, b.seconds, 0, b.clearing, b.scope, 0).str('');
      return w.list(b.effects, (_, e) => w.int(e.type).float(e.value)).int(item.useLevel);
    }
    if (item.type === ITEM.RECIPE) {
      const product = data.items.get(item.makes);
      w.list(materialsOf(item), (_, m) => w.ints(m.id, m.icon, m.color).str(m.name).int(m.count)).ints(item.useLevel, product.type, product.useLevel);
      return w.list(equipProps({ item: product }), (_, p) => w.ints(p.type, p.base, p.count, p.nc));
    }
    if (item.type !== ITEM.EQUIP) return w;
    w.ints(item.useLevel, item.slot, level, strengthenCost(item, level), quality);
    w.list(equipProps(entry), (_, p) => w.ints(p.type, p.base, p.count, p.nc));
    const suit = suitOf(item, data);
    w.bool(suit);
    if (suit) {
      w.str(suit.name).list(suit.items, (_, id) => w.int(id));
      w.list(suitTips(suit), (_, t) => w.ints(t.count, t.talent, t.effect));
    }
    return w.list(gems, (_, id) => w.int(id));
  }

  function itemObject(entry) {
    const { item, count = 1, pos = -1, level = 0, quality = 0, gems = [] } = entry;
    const base = {
      type: item.type, pos, id: item.id, guid: guidOf(entry), color: glowOf(item), icon: item.icon,
      sm: resalePrice(item, level), stype: item.sellType, c: count, mc: item.maxStack, di: [], dn: [],
    };
    if (item.type === ITEM.MATERIAL) return { ...base, st: { pd: [] } };
    if (item.type === ITEM.SCRIPT) return { ...base, si: { ul: item.useLevel } };
    if (item.type === ITEM.SHARD) return { ...base, fg: { product: itemObject({ item: data.items.get(item.makes) }) } };
    if (item.type === ITEM.CRYSTAL) return { ...base, sp: { fragment: item.shards, chakela: item.chakra } };
    if (item.type === ITEM.PORTRAIT) return { ...base, card: { ...item.prop, appr: item.appr } };
    if (item.type === ITEM.TREASURE) return { ...base, tm: { name: '', path: '', x: 0, y: 0 } };
    if (item.type === ITEM.BOOST) return { ...base, stl: { ul: item.useLevel, buff: boostObject(boostOf(item)) } };
    if (item.type === ITEM.RECIPE) {
      const product = data.items.get(item.makes);
      return { ...base, rc: { sts: materialsOf(item), ul: item.useLevel, tp: product.type, eql: product.useLevel, pps: equipProps({ item: product }) } };
    }
    if (item.type !== ITEM.EQUIP) return base;
    const suit = suitOf(item, data);
    return {
      ...base,
      eq: {
        el: item.useLevel, ep: item.slot, sl: level, sm: strengthenCost(item, level), pp: quality, pps: equipProps(entry), gems,
        suit: suit ? { has: true, name: suit.name, items: suit.items, tips: suitTips(suit) } : { has: false },
      },
    };
  }

  const shopItem = (row, i) => ({
    sortid: i + 1, id: 0, name: row.count > 1 ? `${row.item.name} x${row.count}` : row.item.name, num: row.left ?? -1,
    price: row.price, discount: 100, color: 1, type: typeof row.currency === 'number' ? -row.currency : CURRENCY_CODE[row.currency], item: itemObject(row),
  });
  const label = (tab) => ({ lablename: tab.key, itemlist: tab.rows.map(shopItem) });
  const limitTab = (tab, seconds) => ({ type: 2, lable: label(tab), start: 0, end: seconds });

  const withGuid = (cmd) => (entry) => [cmd, writeItem(new BinaryWriter().str(guidOf(entry)), entry).end()];

  return {
    writeItem,
    itemObject,
    bag: (entries) => [S2C.PACKET_INFO, new BinaryWriter().ints(BAG_SIZE, BOUGHT_SLOTS).bool(true).list(entries, writeItem).end()],
    store: (entries) => [S2C.STORAGE_INFO, new BinaryWriter().ints(STORE_SIZE, 0).list(entries, writeItem).end()],

    /** Client tự xếp món mới vào ô trống đầu tiên. */
    added: (entry) => [S2C.ITEM_ADDED, { pt: PLACE_CODE[entry.place], item: itemObject(entry) }],
    /** Không gửi vị trí: lúc này client có thể vừa xếp lại túi. */
    changed: (entry) => [S2C.ITEM_CHANGED, { where: PLACE_CODE[entry.place], gl: entry.wearer, item: itemObject({ ...entry, pos: -1 }) }],
    removed: (entry) => [S2C.ITEM_REMOVED, { pt: PLACE_CODE[entry.place], guid: guidOf(entry) }],
    /** from, to: { place, wearer, pos }. */
    moved: (entry, from, to) => [
      S2C.ITEM_MOVED,
      { guid: guidOf(entry), ft: PLACE_CODE[from.place], fg: from.wearer ?? 0, fp: from.pos ?? 0, tt: PLACE_CODE[to.place], tg: to.wearer ?? 0, tp: to.pos ?? 0 },
    ],
    /** Mặc entry vào chỗ của món replaced. */
    swapped: (entry, replaced, wearer) => [
      S2C.ITEM_SWAPPED,
      { guid1: guidOf(entry), ft: PLACE_CODE.bag, fg: 0, fp: entry.pos, guid2: guidOf(replaced), tt: PLACE_CODE.worn, tg: wearer, tp: entry.item.slot },
    ],
    /** Những món đang nằm trên lò ghép. */
    bench: (entries, size) => [S2C.BENCH, new BinaryWriter().int(size).list(entries, writeItem).end()],
    fused: (done) => [S2C.FUSED, new BinaryWriter().bool(done).end()],

    equipFailed: () => [S2C.EQUIP_RESULT, { suc: false }],
    unequipFailed: () => [S2C.UNEQUIP_RESULT, { suc: false }],

    strengthenRate: () => [S2C.STRENGTHEN_RATE, { rate: 100, up: true }],
    refinePending: withGuid(S2C.REFINE_PENDING),
    refined: withGuid(S2C.REFINED),
    refineSaved: (entry, saved) => [S2C.REFINE_SAVED, new BinaryWriter().str(guidOf(entry)).int(saved ? 1 : 0).end()],
    /** active: [{ boost, left }]. */
    /** active: xem Insignia.list. */
    boosts: (active) => [S2C.BUFF_LIST, { buffs: active.map(({ boost, left, effect, shown }) => boostObject(boost, left, { effect, shown })) }],

    /** Mở bảng rèn. base: món đang có hoặc món mẫu; client tự tìm lại món của người chơi. */
    forge: (entry, base) => {
      const { item } = entry;
      const w = new BinaryWriter().str(guidOf(entry)).ints(0, 0).str(0).ints(...Array(17).fill(0));
      w.list(item.materials, (_, m) => writeItem(w, { item: data.items.get(m.id), count: m.count }).int(m.count)).ints(0, 0);
      writeItem(w, base);
      const makes = { item: data.items.get(item.makes) };
      const { level = 0, quality = 0 } = base;
      for (const kept of [{}, { level }, { quality }, { level, quality }]) writeItem(w, { ...makes, ...kept });
      return [S2C.FORGE, w.end()];
    },

    gemMerged: () => [S2C.GEM_MERGED, new BinaryWriter().int(0).end()],
    gemChanged: () => [S2C.GEM_CHANGED, new BinaryWriter().int(0).end()],

    /** Một dòng hàng vừa đổi, thường là số lượng còn lại. at: vị trí trong trang, đếm từ 0. */
    shopRow: (tab, at) => [S2C.SHOP_ROW, { lablename: tab.key, item: shopItem(tab.rows[at], at) }],
    /** Cả một trang có hạn, gửi khi sự kiện vừa đổi. */
    shopLimitTab: (tab, seconds) => [S2C.SHOP_LIMIT_TAB, limitTab(tab, seconds)],

    /**
     * tabs: [{ key, name, rows: [{ item, count, price, currency, left }], seconds }]. seconds là thời gian còn lại của trang có hạn;
     * left là số còn mua được, chỉ trang có hạn mới hiện. currency là tên tiền, hoặc mã vật phẩm dùng để đổi.
     * Hai chỗ phải tránh, vì client gọi một lớp nó quên khai báo rồi hỏng: hộp xác nhận mua (chỉ khi id khác 0),
     * và trang chuộc lại có sẵn (tắt bằng showrepo; đồ vừa bán nằm ở một trang hàng thường).
     */
    shop: (tabs) => [
      S2C.SHOP,
      {
        normal: tabs.filter((tab) => !tab.endsAt).map((tab) => ({ type: 0, lable: label(tab) })),
        rand: [], limit: tabs.filter((tab) => tab.endsAt).map((tab) => limitTab(tab, tab.seconds)), repo: [], showrepo: false, lablenames: tabs.map((t) => t.key), dn: tabs.map((t) => t.name), now: '', rft: [],
      },
    ],
  };
}
