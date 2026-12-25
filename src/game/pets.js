import { DID } from './activity.js';
import { propsPower, statsOfProp, traitsOfProps } from './equipment.js';
import { NEWS } from './herald.js';
import * as sceneMsg from './messages.js';
import * as msg from './pet-messages.js';
import { plainName } from './text.js';
import { PERK } from './vip.js';

const FEATURE = 'pets';
export const FRUIT = 250_018; // Linh thú quả
const MAX_PETS = 40;
const STAR_ODDS = [45, 28, 16, 8, 3]; // ƯỚC LƯỢNG: gọi ra linh thú từ một tới năm sao
const REFUND = 0.8; // trả lại phần quả đã cho ăn khi hạ về cấp 1
const FAST_MS = 350;
const VIP_FEED = 10; // một lần nuôi bằng nguyên bảo bằng mười quả
export const feedPrice = (used) => Math.min(50, 5 + Math.floor(used / 5) * 5);

const FIRST_CONTRACT = 295_030;
/** Hợp đồng triệu hồi thứ i gọi ra loài nào (mã linh thú là loài * 1000 + số sao). */
const FAMILY_OF_CONTRACT = [2, 4, 5, 6, 1, 3, 7, 8, 9, 10, ...Array.from({ length: 9 }, (_, i) => 20 + i), ...Array.from({ length: 9 }, (_, i) => 11 + i)];
const FIRST_RANKED = 295_100; // khế ước hạng C, B, A, S, SS: một loài bất kỳ cùng hạng
const RANKED = 5;
export const isContract = (id) => (id >= FIRST_CONTRACT && id < FIRST_CONTRACT + FAMILY_OF_CONTRACT.length) || (id >= FIRST_RANKED && id < FIRST_RANKED + RANKED);
const familyOf = (kind) => Math.floor(kind / 1000);

/** Linh thú của một người chơi: gọi bằng khế ước, nuôi bằng quả, và cho đi theo từng nhẫn giả để cộng chỉ số. */
export class Pets {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, features: session.features, data: session.game.data.pets });
    this.state = this.features.get(FEATURE, { serial: 0, list: [] });
    this.timer = null;
    this.draft = null; // kết quả tẩy luyện đang chờ giữ hay bỏ { uid, kind }
  }

  #save = () => this.features.set(FEATURE, this.state);
  #find = (guid) => this.state.list.find((p) => msg.guidOf(p) === guid);
  #ownerKey = (id) => this.session.game.recruitable.familyOf(id);
  #row = ({ kind, level }) => this.data.kinds.get(kind)[level - 1];
  #maxLevel = (pet) => this.data.kinds.get(pet.kind).length;
  #of = (fighterId) => this.state.list.find((p) => p.owner === this.#ownerKey(fighterId));

  // ---- Ảnh hưởng lên nhẫn giả ----

  /** Thuộc tính của linh thú và của các kỹ năng nó có. */
  #propsOf(fighterId) {
    const pet = this.#of(fighterId);
    if (!pet) return [];
    const { props, skills } = this.#row(pet);
    return [...props, ...skills.map((id) => this.data.skills.get(id)?.prop).filter(Boolean)];
  }

  bonusOf(fighterId) {
    const bonus = {};
    for (const { type, value } of this.#propsOf(fighterId)) for (const stat of statsOfProp(type)) bonus[stat] = (bonus[stat] ?? 0) + value;
    return bonus;
  }

  /** Kháng khống chế, kháng mất máu... chỉ có tác dụng lúc ra trận. */
  traitsOf = (fighterId) => traitsOfProps(this.#propsOf(fighterId));

  /** Ghi trong thông tin nhẫn giả, undefined nếu không mang con nào. */
  describe(fighterId) {
    const pet = this.#of(fighterId);
    return pet && { guid: msg.guidOf(pet), kind: pet.kind, level: pet.level };
  }

  /** Đứng cạnh chủ trong trận. Loài không có hình ở đâu cả thì chỉ cộng chỉ số. */
  inBattle(fighterId) {
    const pet = this.#of(fighterId);
    if (!pet) return null;
    const { name, appr, props } = this.#row(pet);
    return this.session.game.art.canShowPet(appr) ? { id: pet.kind, name, level: pet.level, appr, props } : null;
  }

  /** Nút linh thú cạnh ảnh đại diện: thả ra đi theo hoặc cất đi. Chỉ số vẫn được cộng. */
  show({ show }) {
    this.state.hidden = show !== true;
    this.#save();
    this.session.appearanceMayChange();
  }

  /** Linh thú của nhân vật chính đi theo trên bản đồ. */
  get follower() {
    const pet = this.state.hidden ? null : this.#of(sceneMsg.MAIN_FIGHTER_ID);
    if (!pet) return undefined;
    const { name, appr } = this.#row(pet);
    return { name: plainName(name), appr, id: pet.kind, level: pet.level };
  }

  // ---- Danh sách ----

  /** Nhẫn giả đang mang linh thú này, đúng mã hiện tại sau khi thăng cấp. */
  #wearer = ({ owner }) => (owner ? [sceneMsg.MAIN_FIGHTER_ID, ...this.session.team.owned].find((id) => this.#ownerKey(id) === owner) ?? 0 : 0);
  #view(pet) {
    const kind = this.data.kinds.get(pet.kind);
    return { ...pet, row: kind[pet.level - 1], next: kind[pet.level], max: kind.length, wearer: this.#wearer(pet), skills: this.data.skills };
  }

  send = () => this.session.send(msg.pets(this.state.list.map((p) => this.#view(p))));

  #changed() {
    this.#save();
    this.send();
    this.session.team.refresh();
    this.session.appearanceMayChange();
  }

  /** Dùng khế ước. Trả về lý do nếu không gọi được. */
  summon(contract) {
    if (this.state.list.length >= MAX_PETS) return `Chỉ nuôi được ${MAX_PETS} linh thú, hãy bán bớt.`;
    const rank = contract - FIRST_RANKED + 1;
    const families = [...new Set([...this.data.kinds.keys()].map(familyOf))];
    const ranked = families.filter((f) => { const { quality } = this.data.kinds.get(f * 1000 + 1)[0]; return rank === RANKED ? quality >= RANKED : quality === rank; });
    const family = contract >= FIRST_RANKED ? ranked[Math.floor(this.random() * ranked.length)] : FAMILY_OF_CONTRACT[contract - FIRST_CONTRACT];
    const kind = family * 1000 + this.#rollStar();
    if (!this.data.kinds.has(kind)) return 'Khế ước này không gọi được linh thú nào.';
    this.state.serial += 1;
    const pet = { uid: this.state.serial, kind, level: 1, exp: 0, fed: 0, owner: 0 };
    this.state.list.push(pet);
    this.#changed();
    this.session.notify('Triệu hồi thành công', `Bạn có thêm linh thú ${plainName(this.#row(pet).name)}.`);
    return null;
  }

  #rollStar() {
    let left = this.random() * STAR_ODDS.reduce((a, b) => a + b);
    return STAR_ODDS.findIndex((odds) => (left -= odds) < 0) + 1;
  }

  bind({ guid, fightid }) {
    const pet = this.#find(guid);
    if (!pet || !this.session.team.has(fightid)) return;
    const need = this.data.kinds.get(pet.kind)[0].needLevel;
    if (this.session.character.level < need) return void this.session.notify('Chưa mang được', `Linh thú này cần cấp ${need}.`);
    const old = this.#of(fightid);
    if (old) old.owner = 0;
    pet.owner = this.#ownerKey(fightid);
    this.#changed();
    return undefined;
  }

  unbind({ guid }) {
    const pet = this.#find(guid);
    if (!pet?.owner) return;
    pet.owner = 0;
    this.#changed();
  }

  sell({ guid }) {
    const pet = this.#find(guid);
    if (!pet || pet.owner) return;
    this.state.list = this.state.list.filter((p) => p !== pet);
    const { currency, price } = this.#row(pet);
    this.session.gain({ [currency]: price });
    this.session.team.sendWallet();
    this.#changed();
  }

  // ---- Nuôi ----

  /** Một quả cho 10-20 kinh nghiệm, dễ trúng gấp đôi, hiếm khi trúng gấp mười. Trả về false nếu không nuôi được. */
  train({ guid, viptrain = false }) {
    const pet = this.#find(guid);
    const { session } = this;
    if (!pet || pet.level >= this.#maxLevel(pet)) return false;
    let meals = 1;
    if (viptrain) {
      const used = this.features.used('petFeed');
      if (used >= session.wallet.perk(PERK.PET_TRAIN) || !session.team.pay({ gold: feedPrice(used) })) return false;
      this.features.use('petFeed');
      meals = VIP_FEED;
    } else {
      if (!session.team.inventory.count(FRUIT)) return false;
      session.team.inventory.take(FRUIT, 1);
      pet.fed += 1;
      session.activity?.record(DID.PET);
    }
    const luck = this.random();
    const times = luck < 0.03 ? 10 : luck < 0.28 ? 2 : 1;
    const gained = Math.round((10 + this.random() * 10) * meals * times);
    pet.exp += gained;
    let grew = false;
    while (pet.level < this.#maxLevel(pet) && pet.exp >= this.#row(pet).exp) {
      pet.exp -= this.#row(pet).exp;
      pet.level += 1;
      grew = true;
    }
    const top = pet.level >= this.#maxLevel(pet);
    if (top) {
      pet.exp = 0;
      session.game.herald?.say(NEWS.PET, session.character.name, plainName(this.#row(pet).name));
    }
    this.#save();
    session.send(msg.petTrained({ crit: times > 1 ? times : 0, gained, top, pet: this.#view(pet) }));
    if (grew) session.team.refresh();
    return !top;
  }

  /** Cho ăn liên tục tới khi hết quả, lên cấp tối đa, hoặc bấm dừng. */
  startFast({ guid }) {
    if (this.timer || !this.#find(guid)) return;
    this.timer = setInterval(() => { if (!this.train({ guid })) this.stopFast(); }, FAST_MS);
    this.timer.unref();
  }

  stopFast() {
    clearInterval(this.timer);
    this.timer = null;
    this.session.send(msg.fastTrainingStopped());
  }

  /** Về cấp 1, trả lại phần lớn quả đã ăn. */
  downgrade({ guid }) {
    const pet = this.#find(guid);
    if (!pet || pet.level === 1) return;
    const fruit = Math.floor(pet.fed * REFUND);
    Object.assign(pet, { level: 1, exp: 0, fed: 0 });
    const item = this.session.game.data.items.get(FRUIT);
    if (fruit && item) this.session.gain({}, [{ item, count: fruit }]);
    this.#save();
    this.session.send(msg.petDowngraded(fruit, this.#view(pet)));
    this.#changed();
  }

  // ---- Tẩy luyện số sao ----

  /** Đã nuôi linh thú mà khế ước này gọi ra chưa. */
  has = (contract) => this.state.list.some((p) => this.#contractOf(p) === contract);
  #contractOf = ({ kind }) => FIRST_CONTRACT + FAMILY_OF_CONTRACT.indexOf(familyOf(kind));

  sendStarCost({ guid }) {
    const pet = this.#find(guid);
    if (pet) this.session.send(msg.starCost(this.#contractOf(pet)));
  }

  /** Tốn một khế ước cùng loài, thử lại số sao; cấp linh thú giữ nguyên. Xem kết quả rồi mới chọn giữ. */
  rerollStar({ guid }) {
    const pet = this.#find(guid);
    const { inventory } = this.session.team;
    if (!pet) return;
    const contract = this.#contractOf(pet);
    if (!inventory.count(contract)) return void this.session.notify('Thiếu khế ước', 'Tẩy luyện cần một khế ước cùng loài.');
    inventory.take(contract, 1);
    this.draft = { uid: pet.uid, kind: familyOf(pet.kind) * 1000 + this.#rollStar() };
    this.session.send(msg.starRolled(this.#view({ ...pet, kind: this.draft.kind })));
  }

  keepStar({ guid }) {
    const pet = this.#find(guid);
    if (!pet || this.draft?.uid !== pet.uid) return;
    pet.kind = this.draft.kind;
    this.draft = null;
    this.session.send(msg.starKept(this.#view(pet)));
    this.#changed();
  }

  // ---- Dành cho trang quản lý ----

  get isFull() { return this.state.list.length >= MAX_PETS; }
  list = () => this.state.list.map((pet) => ({ id: pet.uid, kind: pet.kind, level: pet.level, wearer: this.#wearer(pet) }));
  ofFighter = (id) => this.#of(id)?.uid ?? 0;

  /** Thêm một con vào chuồng. Người gọi phải chắc là chuồng còn chỗ. Trả về mã của nó. */
  adopt({ kind, level }) {
    this.state.serial += 1;
    this.state.list.push({ uid: this.state.serial, kind, level, exp: 0, fed: 0, owner: 0 });
    this.#save();
    return this.state.serial;
  }

  /** Đổi số sao hoặc cấp. Trả về false nếu không có con này. */
  alter(uid, { kind, level }) {
    const pet = this.state.list.find((p) => p.uid === uid);
    if (!pet) return false;
    if (kind) pet.kind = kind;
    if (level) Object.assign(pet, { level, exp: 0 });
    pet.level = Math.min(this.#maxLevel(pet), pet.level);
    this.#save();
    return true;
  }

  release(uid) {
    const before = this.state.list.length;
    this.state.list = this.state.list.filter((p) => p.uid !== uid);
    this.#save();
    return this.state.list.length < before;
  }

  /** Cho một người mang con này, uid 0 là không mang con nào. Trả về false nếu không có con đó. */
  give(uid, fighterId) {
    const pet = this.state.list.find((p) => p.uid === uid);
    if (uid && !pet) return false;
    const old = this.#of(fighterId);
    if (old) old.owner = 0;
    if (pet) pet.owner = this.#ownerKey(fighterId);
    this.#save();
    return true;
  }
}

/** Linh thú này đáng giá bao nhiêu lực chiến, tính cả kỹ năng của nó. */
export const petPower = (row, skills) => propsPower([...row.props, ...row.skills.map((id) => skills.get(id)?.prop).filter(Boolean)]);
