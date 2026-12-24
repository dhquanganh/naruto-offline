import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';

export const PACKET_SIZE = 40;
const TYPE_MATERIAL = 3;

/** Giống Item.parseBinary của client. pos: ô trong túi. */
export function writeItem(w, item, count, pos = 0) {
  w.ints(item.type, pos, item.id).str(`item-${item.id}`).ints(item.color, item.icon);
  w.ints(item.price, item.sellType, count, item.maxStack).ints(0, 0);
  return item.type === TYPE_MATERIAL ? w.int(0) : w.int(item.useLevel);
}

/** Cùng nội dung với writeItem, dùng trong các gói JSON. */
export const itemObject = (item, count) => ({
  type: item.type, pos: 0, id: item.id, guid: `item-${item.id}`, color: item.color, icon: item.icon,
  sm: item.price, stype: item.sellType, c: count, mc: item.maxStack, di: [], dn: [], st: { pd: [] }, si: { ul: item.useLevel },
});

/** items: mảng { item, count }. */
export const packetInfo = (items) => [
  S2C.PACKET_INFO,
  new BinaryWriter().ints(PACKET_SIZE, 0).bool(false).list([...items.entries()], (w, [pos, { item, count }]) => writeItem(w, item, count, pos)).end(),
];
