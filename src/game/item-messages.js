import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { CURRENCY_CODE } from './currency.js';
import { ITEM } from './data/tables.js';
import { propAt, resalePrice, strengthenCost, suitOf } from './equipment.js';

export const BAG_SIZE = 108; // đủ ba trang, không phải mua thêm ô
export const STORE_SIZE = 162;
const BOUGHT_SLOTS = 72;

/** Mã nơi chứa của client. */
export const PLACE_CODE = { bag: 0, worn: 2, store: 4 };

const guidOf = (entry) => (entry.id ? `item-${entry.id}` : '');
export const idOfGuid = (guid) => (/^item-\d+$/.test(guid) ? Number(guid.slice(5)) : 0);

const equipProps = ({ item, level = 0 }) =>
  item.props.map((p) => ({ type: p.type, base: propAt(p, 0), count: propAt(p, level), nc: propAt(p, level + 1) }));

const suitTips = (suit) => suit.effects.map((e) => ({ count: e.pieces, talent: e.talent.id, effect: 0 }));

/**
 * Hai cách viết một vật phẩm, giống Item.parseBinary và Item.ParserItemObj của client.
 * entry: { item, count, id, pos, level, quality, gems }; chỉ item là bắt buộc.
 */
export function createItemWriter(data) {
  function writeItem(w, entry) {
    const { item, count = 1, pos = -1, level = 0, quality = 0, gems = [] } = entry;
    w.ints(item.type, pos, item.id).str(guidOf(entry)).ints(item.color, item.icon);
    w.ints(resalePrice(item, level), item.sellType, count, item.maxStack).ints(0, 0);
    if (item.type === ITEM.MATERIAL) return w.int(0);
    if (item.type === ITEM.SCRIPT) return w.int(item.useLevel);
    if (item.type === ITEM.SHARD) return writeItem(w, { item: data.items.get(item.makes) });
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
      type: item.type, pos, id: item.id, guid: guidOf(entry), color: item.color, icon: item.icon,
      sm: resalePrice(item, level), stype: item.sellType, c: count, mc: item.maxStack, di: [], dn: [],
    };
    if (item.type === ITEM.MATERIAL) return { ...base, st: { pd: [] } };
    if (item.type === ITEM.SCRIPT) return { ...base, si: { ul: item.useLevel } };
    if (item.type === ITEM.SHARD) return { ...base, fg: { product: itemObject({ item: data.items.get(item.makes) }) } };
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
    equipFailed: () => [S2C.EQUIP_RESULT, { suc: false }],
    unequipFailed: () => [S2C.UNEQUIP_RESULT, { suc: false }],

    strengthenRate: () => [S2C.STRENGTHEN_RATE, { rate: 100, up: true }],
    refinePending: withGuid(S2C.REFINE_PENDING),
    refined: withGuid(S2C.REFINED),
    refineSaved: (entry, saved) => [S2C.REFINE_SAVED, new BinaryWriter().str(guidOf(entry)).int(saved ? 1 : 0).end()],
    gemMerged: () => [S2C.GEM_MERGED, new BinaryWriter().int(0).end()],
    gemChanged: () => [S2C.GEM_CHANGED, new BinaryWriter().int(0).end()],

    /**
     * tabs: [{ key, name, rows: [{ item, count, price, currency }] }].
     * Hai chỗ phải tránh, vì client gọi một lớp nó quên khai báo rồi hỏng: hộp xác nhận mua (chỉ khi id khác 0),
     * và trang chuộc lại có sẵn (tắt bằng showrepo; đồ vừa bán nằm ở một trang hàng thường).
     */
    shop: (tabs) => [
      S2C.SHOP,
      {
        normal: tabs.map((tab) => ({
          type: 0,
          lable: {
            lablename: tab.key,
            itemlist: tab.rows.map((row, i) => ({
              sortid: i + 1, id: 0, name: row.count > 1 ? `${row.item.name} x${row.count}` : row.item.name, num: -1,
              price: row.price, discount: 100, color: 1, type: CURRENCY_CODE[row.currency], item: itemObject(row),
            })),
          },
        })),
        rand: [], limit: [], repo: [], showrepo: false, lablenames: tabs.map((t) => t.key), dn: tabs.map((t) => t.name), now: '', rft: [],
      },
    ],
  };
}
