import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { statsOfProp } from './equipment.js';

const FEATURE = 'bonds';
const SLOTS = 3; // ô đầu mở sẵn
export const SLOT_KEY = 119_738; // Chứng nhận ràng buộc
export const SLOT_PRICE = 200; // không có chứng nhận thì trả bằng nguyên bảo
const LOCKED = -1;
const FREE = 0;
const USED = 1;
const NOT_MET = 0;
const READY = 1;
const ACTIVE = 2;

/** Ràng buộc: có đủ những nhẫn giả của một nhóm thì kích hoạt được, rồi gắn cho một nhẫn giả để cộng chỉ số. Bảng jiban.xml. */
export class Bonds {
  constructor(session) {
    Object.assign(this, { session, features: session.features, data: session.game.data.bonds });
    this.state = this.features.get(FEATURE, { active: [], slots: {} });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #key = (id) => this.session.game.recruitable.familyOf(id);
  /** Ô của một nhẫn giả: mã ràng buộc, 0 là trống, -1 là chưa mở. Giữ theo gốc của nhẫn giả nên thăng cấp không mất. */
  #slots = (id) => this.state.slots[this.#key(id)] ?? [FREE, LOCKED, LOCKED];

  #owns(id) {
    const { familyOf } = this.session.game.recruitable;
    return [...this.session.team.owned].some((o) => familyOf(o) === familyOf(id));
  }

  #flagOf(bond) {
    if (this.state.active.includes(bond.id)) return ACTIVE;
    return bond.ninjas.every((id) => this.#owns(id)) ? READY : NOT_MET;
  }

  bonusOf(id) {
    const bonus = {};
    for (const slot of this.#slots(id)) for (const { type, value } of this.data.get(slot)?.props ?? []) for (const stat of statsOfProp(type)) bonus[stat] = (bonus[stat] ?? 0) + value;
    return bonus;
  }

  /** Ba ô để ghi trong thông tin nhẫn giả: [{ use, id }]. */
  describe = (id) => this.#slots(id).map((slot) => ({ use: slot > 0 ? USED : slot, id: Math.max(0, slot) }));

  send() {
    const w = new BinaryWriter();
    w.list([...this.data.values()], (_, bond) => {
      w.int(bond.id).str(bond.name).int(this.#flagOf(bond));
      w.list(bond.ninjas, (__, id) => w.ints(id, this.#owns(id) ? 2 : 1)).list(bond.props, (__, p) => w.ints(p.type, p.value));
    });
    this.session.send([S2C.BONDS, w.end()]);
  }

  activate({ id }) {
    const bond = this.data.get(id);
    if (!bond || this.#flagOf(bond) !== READY) return;
    this.state.active.push(id);
    this.#save();
    this.send();
  }

  /** place đếm từ 1. Mỗi ràng buộc chỉ gắn được cho một người. */
  use({ feId, fightId, place }) {
    const at = place - 1;
    if (!this.state.active.includes(feId) || !this.session.team.has(fightId)) return;
    const slots = [...this.#slots(fightId)];
    if (!(at in slots) || slots[at] === LOCKED) return;
    for (const other of Object.values(this.state.slots)) if (other.includes(feId)) other[other.indexOf(feId)] = FREE;
    const own = this.state.slots[this.#key(fightId)] ?? slots;
    own[at] = feId;
    this.state.slots[this.#key(fightId)] = own;
    this.#changed();
  }

  remove({ fightId, feId }) {
    const slots = this.state.slots[this.#key(fightId)];
    if (!slots?.includes(feId) || feId <= 0) return;
    slots[slots.indexOf(feId)] = FREE;
    this.#changed();
  }

  /** Mở thêm ô cho một người, lần lượt từng ô. */
  openSlot({ fightId, place }) {
    const { team } = this.session;
    if (!team.has(fightId)) return;
    const slots = [...this.#slots(fightId)];
    const next = slots.indexOf(LOCKED);
    if (next < 0 || place !== next + 1 || place > SLOTS) return;
    if (team.inventory.count(SLOT_KEY)) team.inventory.take(SLOT_KEY, 1);
    else if (!team.pay({ gold: SLOT_PRICE })) return void this.session.notify('Chưa mở được ô', `Cần một Chứng nhận ràng buộc, hoặc ${SLOT_PRICE} nguyên bảo.`);
    slots[next] = FREE;
    this.state.slots[this.#key(fightId)] = slots;
    this.#changed();
  }

  #changed() {
    this.#save();
    this.session.team.refresh();
    this.send();
  }
}
