import { DID } from './activity.js';
import { ITEM } from './data/tables.js';
import { rollQuality, strengthenCost } from './equipment.js';
import { NEWS } from './herald.js';
import { plainName } from './text.js';
import { PERK } from './vip.js';

const FAMED_COLOR = 4; // đồ từ màu tím trở lên thì cả server biết
const REFINE_LEVEL = 40; // client khóa trang Tẩy luyện trước cấp này
const GEMS_PER_MERGE = 3;

/** Cường hóa, tẩy luyện, ngọc và rèn. pay trừ tiền và báo client; changed được gọi sau khi một món đã đổi. */
export class Workshop {
  constructor({ inventory, session, pay, changed }) {
    Object.assign(this, { inventory, session, pay, changed });
    this.msg = inventory.msg;
  }

  #equip(guid) {
    const entry = this.inventory.find(guid, 'bag', 'worn');
    return entry?.item.type === ITEM.EQUIP ? entry : null;
  }

  #save(entry) {
    this.inventory.changed(entry);
    this.changed(entry);
  }

  // ---- Cường hóa: luôn thành công, tối đa bằng cấp nhân vật ----

  sendRate = () => this.session.send(this.msg.strengthenRate());

  strengthen({ guid, fast }) {
    const entry = this.#equip(guid);
    const { character } = this.session;
    if (!entry || entry.level >= character.level) return;
    let cost = 0;
    let steps = 0;
    while (entry.level + steps < character.level && (fast || !steps)) {
      const next = strengthenCost(entry.item, entry.level + steps);
      if (cost + next > character.silver) break;
      cost += next;
      steps += 1;
    }
    if (!steps || !this.pay({ silver: cost })) return;
    entry.level += steps;
    this.session.metrics?.add('strengthenSilver', cost);
    this.#save(entry);
    this.session.story?.happened('strengthen');
    this.session.activity?.record(DID.STRENGTHEN, { amount: steps });
  }

  // ---- Tẩy luyện: thử vận may với phẩm chất, xem kết quả rồi mới chọn giữ hay bỏ ----

  refineQuery({ guid }) {
    const entry = this.#equip(guid);
    if (entry && entry.refined !== null) this.session.send(this.msg.refinePending({ ...entry, quality: entry.refined }));
  }

  refine({ guid }) {
    const entry = this.#equip(guid);
    if (!entry || this.session.character.level < REFINE_LEVEL || !this.pay({ silver: entry.item.refineCost })) return;
    const quality = rollQuality(entry.item);
    entry.refined = quality === entry.quality ? null : quality; // không đổi thì client không cho chọn
    this.inventory.store.update(entry);
    this.session.send(this.msg.refined({ ...entry, quality }));
    this.session.activity?.record(DID.WASH);
  }

  refineSave({ guid, issave }) {
    const entry = this.#equip(guid);
    if (!entry || entry.refined === null) return;
    if (issave) entry.quality = entry.refined;
    entry.refined = null;
    this.#save(entry);
    this.session.send(this.msg.refineSaved(entry, issave));
  }

  // ---- Rèn trang bị đặc biệt từ công thức ----

  /** Món dùng để rèn: ưu tiên món đang mặc, giống cách client tìm. */
  #baseOf = ({ base }) => [...this.inventory.in('worn'), ...this.inventory.in('bag'), ...this.inventory.in('store')].find((e) => e.item.id === base);

  openRecipe(entry) {
    const { items } = this.inventory.data;
    this.session.send(this.msg.forge(entry, this.#baseOf(entry.item) ?? { item: items.get(entry.item.base) }));
  }

  forge({ itemguid, holdlevel, holdquality, isuseyb }) {
    const recipe = this.inventory.find(itemguid, 'bag');
    if (recipe?.item.type !== ITEM.RECIPE) return;
    const { base: baseId, makes, materials, keepLevel, keepQuality, skipMaterials } = recipe.item;
    const base = this.#baseOf(recipe.item);
    const product = this.inventory.data.items.get(makes);
    if (!base || product.useLevel > this.session.character.level) return;
    if (isuseyb ? !skipMaterials : !materials.every((m) => this.inventory.count(m.id) >= m.count + (m.id === baseId ? 1 : 0))) return;
    const gold = (holdlevel ? keepLevel : 0) + (holdquality ? keepQuality : 0) + (isuseyb ? skipMaterials : 0);
    if (!this.pay({ gold })) return;
    const { wearer, level, quality, gems } = base;
    this.inventory.consume(base);
    this.inventory.consume(recipe);
    if (!isuseyb) for (const m of materials) this.inventory.take(m.id, m.count);
    for (const id of gems) this.inventory.add(this.inventory.data.items.get(id));
    this.inventory.add(product, 1, { level: holdlevel ? level : 0, quality: holdquality ? quality : rollQuality(product) });
    if (wearer) this.changed(base);
    if (product.color >= FAMED_COLOR) this.session.game?.herald.say(NEWS.FORGED, this.session.character.name, plainName(product.name));
  }

  // ---- Ngọc ----

  embed({ guid, eqguid }) {
    const gem = this.inventory.find(guid, 'bag');
    const entry = this.#equip(eqguid);
    if (gem?.item.type !== ITEM.GEM || !entry || entry.gems.length >= entry.item.sockets) return;
    const { items } = this.inventory.data;
    if (gem.item.useLevel > this.session.character.level || entry.gems.some((id) => items.get(id).family === gem.item.family)) return;
    entry.gems.push(gem.item.id);
    this.inventory.consume(gem);
    this.#save(entry);
    this.session.send(this.msg.gemChanged());
    this.session.achievements?.refresh();
  }

  remove({ guid, itemId }) {
    const entry = this.#equip(guid);
    const at = entry ? entry.gems.indexOf(itemId) : -1;
    if (at < 0 || this.inventory.bagFull) return;
    entry.gems.splice(at, 1);
    this.#save(entry);
    this.inventory.add(this.inventory.data.items.get(itemId));
    this.session.send(this.msg.gemChanged());
  }

  /** Ba viên cùng loại ghép thành một viên cấp cao hơn. */
  merge({ guid, count }) {
    const gem = this.inventory.find(guid, 'bag');
    if (gem?.item.type !== ITEM.GEM || !Number.isInteger(count) || count < 1) return;
    const { item } = gem;
    const next = [...this.inventory.data.items.values()].find((i) => i.type === ITEM.GEM && i.family === item.family && i.level === item.level + 1);
    if (!next || this.inventory.count(item.id) < count * GEMS_PER_MERGE || !this.pay({ silver: count * item.mergeCost })) return;
    this.inventory.take(item.id, count * GEMS_PER_MERGE);
    this.inventory.add(next, count);
    this.session.send(this.msg.gemMerged());
  }

  /** Ghép một lần mọi ngọc trong túi thấp hơn cấp này, lên tới cấp này. Chỉ dành cho VIP có đặc quyền ghép nhanh. */
  mergeAll({ level }) {
    if (!Number.isInteger(level) || !this.session.wallet.perk(PERK.FAST_GEM)) return;
    const gems = [...this.inventory.data.items.values()].filter((i) => i.type === ITEM.GEM);
    let merged = false;
    for (let at = 1; at < level; at += 1) {
      for (const item of gems.filter((i) => i.level === at)) {
        const next = gems.find((i) => i.family === item.family && i.level === at + 1);
        const count = next ? Math.floor(this.inventory.count(item.id) / GEMS_PER_MERGE) : 0;
        if (!count || !this.pay({ silver: count * item.mergeCost })) continue;
        this.inventory.take(item.id, count * GEMS_PER_MERGE);
        this.inventory.add(next, count);
        merged = true;
      }
    }
    if (merged) this.session.send(this.msg.gemMerged());
  }
}
