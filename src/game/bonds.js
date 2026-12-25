import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { statsOfProp, traitsOfProps } from './equipment.js';
import { MAIN_FIGHTER_ID } from './messages.js';

const FEATURE = 'bonds';
const SLOTS = 3; // ô đầu mở sẵn
export const SLOT_KEY = 119_738; // Chứng nhận ràng buộc
const SLOT_PRICE = 200; // không có chứng nhận thì trả bằng nguyên bảo
const LOCKED = -1;
const FREE = 0;
const USED = 1;
const NOT_MET = 0;
const READY = 1;
const ACTIVE = 2;
const WORN = 3; // đang gắn cho một người: nút "Đang dùng", bấm vào thì client mở đúng người đó

/** Ràng buộc: có đủ những nhẫn giả của một nhóm thì kích hoạt được, rồi gắn cho một nhẫn giả để cộng chỉ số. Bảng jiban.xml. */
export class Bonds {
  /** free: không xét có đủ người hay không, dành cho bot đấu trường. */
  constructor(session, { free = false } = {}) {
    Object.assign(this, { session, free, features: session.features, data: session.game.data.bonds });
    this.state = this.features.get(FEATURE, { active: [], slots: {} });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #key = (id) => this.session.game.recruitable.familyOf(id);
  /** Ô của một nhẫn giả: mã ràng buộc, 0 là trống, -1 là chưa mở. Giữ theo gốc của nhẫn giả nên thăng cấp không mất. */
  #slots = (id) => this.state.slots[this.#key(id)] ?? [FREE, LOCKED, LOCKED];

  #owns(id) {
    if (id === MAIN_FIGHTER_ID) return true;
    const { familyOf } = this.session.game.recruitable;
    return [...this.session.team.owned].some((o) => familyOf(o) === familyOf(id));
  }

  /** Phải đang sở hữu đủ cả nhóm. Mất một người (hết hạn thuê, cho rời đội) thì tắt, có lại thì bật tiếp. */
  #isComplete = (bond) => this.free || bond.ninjas.every((id) => this.#owns(id));
  #isWorn = (bond) => Object.entries(this.state.slots).some(([key, slots]) => slots.includes(bond.id) && this.#owns(Number(key)));

  #flagOf(bond) {
    if (!this.#isComplete(bond)) return NOT_MET;
    if (!this.state.active.includes(bond.id)) return READY;
    return this.#isWorn(bond) ? WORN : ACTIVE;
  }

  /** Những ràng buộc đang có tác dụng với một người. */
  #worn = (id) => this.#slots(id).map((slot) => this.data.get(slot)).filter((bond) => bond && this.#isComplete(bond));

  bonusOf(id) {
    const bonus = {};
    for (const { type, value } of this.#worn(id).flatMap((bond) => bond.props)) for (const stat of statsOfProp(type)) bonus[stat] = (bonus[stat] ?? 0) + value;
    return bonus;
  }

  traitsOf = (id) => traitsOfProps(this.#worn(id).flatMap((bond) => bond.props));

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
    const bond = this.data.get(feId);
    if (!bond || this.#flagOf(bond) < ACTIVE || !this.session.team.has(fightId)) return;
    const slots = [...this.#slots(fightId)];
    if (!(at in slots) || slots[at] === LOCKED) return;
    for (const other of Object.values(this.state.slots)) if (other.includes(feId)) other[other.indexOf(feId)] = FREE;
    const own = this.state.slots[this.#key(fightId)] ?? slots;
    own[at] = feId;
    this.state.slots[this.#key(fightId)] = own;
    this.#changed(fightId);
  }

  remove({ fightId, feId }) {
    const slots = this.state.slots[this.#key(fightId)];
    if (!slots?.includes(feId) || feId <= 0) return;
    slots[slots.indexOf(feId)] = FREE;
    this.#changed(fightId);
  }

  // ---- Dành cho trang quản lý ----

  slotsOf = (id) => this.#slots(id);
  /** Những người còn thiếu để có ràng buộc này. */
  lacking = (bond) => bond.ninjas.filter((id) => !this.#owns(id));
  /** Đang gắn cho người khác không. */
  isFree = (bond) => !this.#isWorn(bond);

  /** slots: mã ràng buộc từng ô, 0 là trống, -1 là chưa mở. Mỗi ràng buộc chỉ một người có, nên gắn cho người này thì gỡ khỏi người kia. */
  put(id, slots) {
    const wanted = slots.filter((slot) => slot > 0);
    for (const own of Object.values(this.state.slots)) own.forEach((slot, i) => { if (wanted.includes(slot)) own[i] = FREE; });
    this.state.slots[this.#key(id)] = [...slots];
    this.state.active = [...new Set([...this.state.active, ...wanted])];
    this.#save();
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
    this.#changed(fightId);
  }

  /** Trang Ràng buộc của bảng Chỉ số chỉ vẽ lại khi nhận gói đổi một người, và lấy tên ràng buộc từ danh sách gửi trước đó. */
  #changed(id) {
    this.#save();
    this.session.team.refresh();
    this.send();
    this.session.team.sendMember(id);
  }
}
