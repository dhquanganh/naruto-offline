import * as itemModel from '../models/item.model.js';
import { CURRENCY } from './currency.js';
import { ITEM } from './data/tables.js';
import { EQUIP_SLOTS, resalePrice, rollQuality } from './equipment.js';
import { BAG_SIZE, STORE_SIZE, guidOf, idOfGuid } from './item-messages.js';

const SIZE = { bag: BAG_SIZE, store: STORE_SIZE };
const SOLD_MAX = 20;
/** Món đang nằm trên lò ghép vẫn lưu là ở trong túi, nên thoát game giữa chừng thì nó tự về túi. */
const saved = (entry) => (entry.place === 'bench' ? { ...entry, place: 'bag', pos: -1 } : entry);

/**
 * Túi, kho, lò ghép (bench) và đồ đang mặc của một người chơi. Mỗi món là
 * { id, item, count, place, wearer, pos, level, quality, refined, gems }.
 * Client tự dời vật phẩm sau mỗi thông báo, nên ở đây phải chọn ô trống giống hệt client: ô đầu tiên.
 */
export class Inventory {
  #entries = new Map();

  constructor(session, store = itemModel) {
    this.session = session;
    this.characterId = session.character.id;
    this.data = session.game.data;
    this.msg = session.game.itemMsg;
    this.store = store;
    this.sold = [];
    const loaded = store.list(this.characterId).map(({ itemId, ...e }) => ({ ...e, item: this.data.items.get(itemId) })).filter((e) => e.item);
    for (const e of loaded) this.#entries.set(e.id, e);
    for (const place of ['bag', 'store']) {
      const taken = new Set();
      for (const e of this.in(place)) {
        if (e.pos >= 0 && !taken.has(e.pos)) taken.add(e.pos);
        else e.pos = -1;
      }
      for (const e of this.in(place)) if (e.pos < 0) this.#place(e, place);
    }
  }

  // ---- Tra cứu ----

  byId = (id) => this.#entries.get(id) ?? null;
  in = (place) => [...this.#entries.values()].filter((e) => e.place === place);
  wornBy = (ninjaId) => this.in('worn').filter((e) => e.wearer === ninjaId);
  /** Món theo mã client gửi lên, chỉ tính những nơi cho phép. */
  find(guid, ...places) {
    const entry = typeof guid === 'string' ? this.#entries.get(idOfGuid(guid)) : null;
    return entry && places.includes(entry.place) ? entry : null;
  }

  /** Client tính cả đồ trong kho khi kiểm tra điều kiện. */
  #stacks = (itemId) => [...this.in('bag'), ...this.in('store')].filter((e) => e.item.id === itemId);
  /** Số ô còn trống. Món trên lò ghép vẫn giữ một ô trong túi, để lúc nào cũng có chỗ mà về. */
  #free = (place) => SIZE[place] - this.in(place).length - (place === 'bag' ? this.in('bench').length : 0);
  /** Số ô còn trống trong túi và kho. */
  get room() { return this.#free('bag') + this.#free('store'); }

  /** Còn chứa được bao nhiêu món này, kể cả vào những chồng đang có. */
  spaceFor = (item) => this.room * item.maxStack + this.#stacks(item.id).reduce((sum, e) => sum + Math.max(0, item.maxStack - e.count), 0);

  count = (itemId) => this.#stacks(itemId).reduce((sum, e) => sum + e.count, 0);

  #freePos(place) {
    const taken = new Set(this.in(place).map((e) => e.pos));
    for (let pos = 0; pos < SIZE[place]; pos += 1) if (!taken.has(pos)) return pos;
    return -1;
  }
  get freeSlots() { return this.#free('bag'); }
  get bagFull() { return this.freeSlots <= 0; }

  send() {
    this.session.send(this.msg.bag(this.in('bag')));
    this.session.send(this.msg.store(this.in('store')));
  }

  // ---- Thay đổi ----

  /** Lưu một món đã sửa và báo cho client. */
  changed(entry) {
    this.#save(entry);
    if (entry.place !== 'bench') this.session.send(this.msg.changed(entry));
    else for (const m of [this.msg.removed(entry), this.msg.added(entry)]) this.session.send(m); // client không biết sửa món trên lò
  }

  #save = (entry) => this.store.update(saved(entry));

  #place(entry, place) {
    Object.assign(entry, { place, wearer: 0, pos: -1 });
    entry.pos = this.#freePos(place);
    this.store.update(entry);
  }

  /** Trả về món vừa tạo, null nếu hết chỗ. */
  #create(item, count, extra) {
    const place = ['bag', 'store'].find((p) => this.#free(p) > 0);
    return place ? this.#createAt(place, this.#freePos(place), item, count, extra) : null;
  }

  #createAt(place, pos, item, count, extra) {
    const entry = { count, place, wearer: 0, pos, level: 0, quality: 0, refined: null, gems: [], ...extra, item };
    entry.id = this.store.insert(this.characterId, { ...saved(entry), itemId: item.id });
    this.#entries.set(entry.id, entry);
    this.session.send(this.msg.added(entry));
    return entry;
  }

  /**
   * Thêm vật phẩm: vào chồng có sẵn, rồi vào túi, hết chỗ thì vào kho. Mảnh đủ số thì thành trang bị.
   * Trả về số lượng không còn chỗ chứa.
   */
  add(item, count = 1, extra = {}) {
    let left = count;
    for (const e of this.#stacks(item.id)) {
      const moved = Math.min(left, item.maxStack - e.count);
      if (moved <= 0) continue;
      e.count += moved;
      left -= moved;
      this.changed(e);
    }
    while (left > 0) {
      const size = Math.min(left, item.maxStack);
      const quality = item.type === ITEM.EQUIP ? extra.quality ?? rollQuality(item) : 0;
      if (!this.#create(item, size, { ...extra, quality })) return left;
      left -= size;
    }
    if (item.type === ITEM.SHARD) this.#joinShards(item);
    return 0;
  }

  #joinShards(item) {
    while (this.count(item.id) >= item.maxStack) {
      this.take(item.id, item.maxStack);
      this.add(this.data.items.get(item.makes));
    }
  }

  /** Bớt count món khỏi một chồng, hết thì bỏ hẳn. */
  consume(entry, count = 1) {
    entry.count -= count;
    if (entry.count > 0) {
      this.changed(entry);
      return;
    }
    this.#entries.delete(entry.id);
    this.store.remove(entry.id);
    this.session.send(this.msg.removed(entry));
  }

  /** Trừ vật phẩm theo mã. Người gọi phải kiểm tra đủ số lượng trước. */
  take(itemId, count) {
    let left = count;
    for (const e of this.#stacks(itemId)) {
      if (!left) return;
      const part = Math.min(left, e.count);
      left -= part;
      this.consume(e, part);
    }
  }

  // ---- Xếp túi và kho ----

  savePositions(place, { p }) {
    if (!Array.isArray(p)) return;
    const wanted = new Map();
    for (const { guid, pos } of p) {
      const entry = this.find(guid, place);
      if (entry && Number.isInteger(pos) && pos >= 0 && pos < SIZE[place] && !wanted.has(pos)) wanted.set(pos, entry);
    }
    const listed = new Set(wanted.values());
    const moved = [...wanted].filter(([pos, entry]) => entry.pos !== pos);
    for (const [pos, entry] of moved) entry.pos = pos;
    for (const [, entry] of moved) this.store.update(entry);
    // Món client không nhắc tới mà bị chiếm chỗ thì dời sang ô trống.
    for (const e of this.in(place)) if (!listed.has(e) && wanted.has(e.pos)) this.#place(e, place);
  }

  stack({ guid, tguid }) {
    const from = this.find(guid, 'bag', 'store');
    const to = this.find(tguid, from?.place);
    if (!from || !to || from === to || from.item !== to.item) return;
    const moved = Math.min(from.count, to.item.maxStack - to.count);
    if (moved <= 0) return;
    to.count += moved;
    this.changed(to);
    this.consume(from, moved);
  }

  toStore = ({ guid }) => this.#transfer(guid, 'bag', 'store');
  fromStore = ({ guid }) => this.#transfer(guid, 'store', 'bag');
  #transfer(guid, from, to) {
    const entry = this.find(guid, from);
    if (!entry || this.#free(to) <= 0) return;
    this.#place(entry, to);
    this.session.send(this.msg.moved(entry, { place: from }, { place: to }));
  }

  // ---- Lò ghép, xem fusion.js ----

  /** Món đang nằm ở ô đó, nếu có, về túi trước: client cũng làm theo thứ tự này. */
  toBench(entry, pos) {
    const old = this.in('bench').find((e) => e.pos === pos);
    if (old) this.fromBench(old);
    this.session.send(this.msg.moved(entry, { place: 'bag' }, { place: 'bench', pos }));
    Object.assign(entry, { place: 'bench', pos });
    this.#save(entry);
  }

  fromBench(entry) {
    this.session.send(this.msg.moved(entry, { place: 'bench' }, { place: 'bag' }));
    this.#place(entry, 'bag');
  }

  addToBench = (item, pos, extra) => this.#createAt('bench', pos, item, 1, extra);

  // ---- Mặc và tháo ----

  /** Trả về true nếu đã mặc. */
  equip({ guid, ft, pos }) {
    const entry = this.find(guid, 'bag');
    const { session } = this;
    if (entry?.item.type !== ITEM.EQUIP || pos !== entry.item.slot || pos >= EQUIP_SLOTS || !session.team.has(ft) || entry.item.useLevel > session.character.level) {
      session.send(this.msg.equipFailed());
      return false;
    }
    const replaced = this.wornBy(ft).find((e) => e.pos === pos);
    session.send(replaced ? this.msg.swapped(entry, replaced, ft) : this.msg.moved(entry, entry, { place: 'worn', wearer: ft, pos }));
    Object.assign(entry, { place: 'worn', wearer: ft, pos });
    this.store.update(entry);
    if (replaced) this.#place(replaced, 'bag');
    return true;
  }

  /** Dành cho trang quản lý: đeo một món trong túi cho một người, theo đúng luật của game. */
  dress = (entry, wearer) => this.equip({ guid: guidOf(entry), ft: wearer, pos: entry.item.slot });

  /** Tạo một món rồi đeo luôn, món cũ về túi. Người gọi phải chắc là túi còn chỗ. */
  dressNew = (item, wearer, extra) => this.dress(this.#create(item, 1, extra), wearer);

  /** Trả về mã người vừa tháo, 0 nếu không tháo được. */
  unequip({ guid }) {
    const entry = this.find(guid, 'worn');
    if (!entry || this.bagFull) {
      this.session.send(this.msg.unequipFailed());
      return 0;
    }
    const { wearer } = entry;
    this.takeOff(entry);
    return wearer;
  }

  /** Tháo một món đang mặc vào túi. Người gọi phải chắc là túi còn chỗ. */
  takeOff(entry) {
    const { wearer, pos } = entry;
    this.session.send(this.msg.moved(entry, { place: 'worn', wearer, pos }, { place: 'bag' }));
    this.#place(entry, 'bag');
  }

  /** Nhẫn giả thăng cấp thì đổi mã, đồ đang mặc phải theo sang. */
  changeWearer(from, to) {
    for (const e of this.wornBy(from)) {
      e.wearer = to;
      this.store.update(e);
    }
  }

  // ---- Bán và chuộc lại ----

  /** Giá bán của cả chồng, cũng là giá chuộc lại. */
  worth = ({ item, count, level }) => ({ currency: CURRENCY[-item.sellType] ?? 'silver', price: resalePrice(item, level) * count });

  /** Trả về số tiền nhận được. */
  sell({ guids }) {
    const total = {};
    for (const guid of new Set(Array.isArray(guids) ? guids : [])) {
      const entry = this.find(guid, 'bag');
      if (!entry) continue;
      const { currency, price } = this.worth(entry);
      total[currency] = (total[currency] ?? 0) + price;
      this.sold = [{ ...entry }, ...this.sold].slice(0, SOLD_MAX);
      this.consume(entry, entry.count);
    }
    return total;
  }

  /** Lấy lại một món đã bán, còn nguyên cường hóa và ngọc. */
  restore(entry) {
    const { item, count, level, quality, gems } = entry;
    this.sold = this.sold.filter((e) => e !== entry);
    this.#create(item, count, { level, quality, gems });
  }
}
