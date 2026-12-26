import { FUNC, STAT_FUNCS, applyRate } from './buffs.js';

const EVERY_ATTACK = new Set(['attack0', 'attack1', 'attack2', 'specialAttack']);
const FOREVER = 90; // từ ngần này lượt trở lên coi như cả trận

/** Một nhẫn giả hoặc quái đang trong trận: máu, chakra, hồi chiêu và các buff. */
export class Combatant {
  /** spec: chỉ số cuối, loadout (xem loadout.js), traits (đã gộp của mình và của đội). */
  constructor(spec, isRed) {
    this.spec = spec;
    this.isRed = isRed;
    this.id = spec.battleId;
    this.name = spec.name;
    this.school = spec.school;
    this.traits = spec.traits ?? {};
    this.maxHp = spec.hp;
    this.rateHp = spec.rateHp ?? spec.hp; // đòn trừ theo phần trăm máu tối đa thì tính trên số này; boss thế giới máu quá dày nên để thấp hơn
    this.hp = spec.startHp ?? spec.hp; // boss thế giới và đội đang đánh nó mang máu từ trận trước sang
    this.energy = spec.chakra;
    this.slots = spec.loadout.map((entry) => ({ ...entry, readyIn: 0 })); // đúng thứ tự trên thanh kỹ năng
    this.skills = this.slots.filter((s) => s.skill);
    this.passives = this.slots.filter((s) => s.passive);
    this.buffs = [];
    this.badges = spec.badges ?? []; // icon của thiên phú, đồ đỏ, huyết kế; không ảnh hưởng gì tới tính toán
    this.shown = new Set(); // mã những icon loại này client đang hiện
    this.stacks = {}; // chỉ số tích lũy dần từ thiên phú
    this.gains = new Map(); // từng thiên phú loại đó -> đã tích lũy bao nhiêu
    this.arriving = []; // buff cộng dồn của đồng đội, đợi vào sân mới hiện icon
    this.stood = 0; // đã trụ trên sân mấy hiệp, tính từ lúc vào sân hoặc từ lần hồi sinh gần nhất
    this.poison = 0; // phần máu tối đa sẽ mất ở đầu lượt tới, vì vừa đánh vào người có da độc
    this.marks = 0; // số lần bị đánh dấu, mỗi lần nhận thêm sát thương
    this.markedAt = 0; // lượt bị đánh dấu gần nhất
    this.stance = null; // trạng thái ngẫu nhiên lúc vào sân: { stat, value, until }
    this.shields = this.traits.fatalShields ?? 0; // còn đỡ được mấy đòn chí mạng
    this.base = {
      speed: spec.speed,
      attack0: spec.attack[0],
      attack1: spec.attack[1],
      attack2: spec.attack[2],
      defense0: spec.defense[0],
      defense1: spec.defense[1],
      defense2: spec.defense[2],
      specialAttack: spec.specialAttack,
      specialDefense: spec.specialDefense,
      crit: spec.crit,
      toughness: spec.toughness,
      hit: spec.hit,
      dodge: spec.dodge,
      block: spec.block,
      pierce: spec.pierce,
      lethal: spec.lethal,
    };
  }

  /**
   * Boss thế giới nổi giận khi trận kéo dài: đòn mạnh dần và khó né dần, để đội né giỏi hay hồi máu giỏi không đánh mãi được.
   * rage: { from: từ lượt nào, each: mỗi lượt sau đó tăng thêm bao nhiêu phần }. Trả về phần tăng thêm ở lượt này.
   */
  fury(turns) {
    const { rage } = this.spec;
    return rage ? Math.max(0, turns - rage.from) * rage.each : 0;
  }

  get alive() {
    return this.hp > 0;
  }

  stat = (key) => {
    const base = this.base[key];
    let value = base + applyRate(base, this.stacks[key] ?? 0);
    if (EVERY_ATTACK.has(key)) value += base * this.momentum;
    for (const buff of this.buffs) {
      const effect = STAT_FUNCS.get(buff.func);
      if (effect?.stats.includes(key)) value += effect.sign * applyRate(base, buff.value);
    }
    if (key === 'dodge' && this.traits.dodgePerLostTenth) {
      value += Math.min(10, Math.floor((1 - this.hp / this.maxHp) * 10)) * this.traits.dodgePerLostTenth;
    }
    return Math.max(0, value);
  };

  /** Phần công tăng thêm nhờ trụ lâu trên sân. */
  get momentum() {
    return this.stood * (this.traits.attackPerRound ?? 0);
  }

  /** Một thiên phú tích lũy thêm một nấc. Trả về false nếu đã tới mức tối đa. Mỗi thiên phú có mức tối đa riêng, cùng cộng vào một chỉ số thì cộng dồn với nhau. */
  gain(rule) {
    const before = this.gains.get(rule) ?? 0;
    const next = Math.min(rule.max, before + rule.per);
    if (next <= before) return false;
    this.gains.set(rule, next);
    this.addStack(rule.stat, next - before);
    return true;
  }

  addStack(stat, amount) {
    this.stacks[stat] = (this.stacks[stat] ?? 0) + amount;
  }

  /** Khống chế, kháng khống chế... gồm cả phần tích lũy trong trận. */
  ward = (key) => (this.traits[key] ?? 0) + (this.stacks[key] ?? 0);

  has = (func) => this.buffs.some((b) => b.func === func);
  hasBuff = (id) => this.buffs.some((b) => b.id === id);
  all = (func) => this.buffs.filter((b) => b.func === func);
  sum = (func) => this.all(func).reduce((total, b) => total + b.value, 0);

  get stunned() {
    return this.has(FUNC.STUN);
  }

  get silenced() {
    return this.has(FUNC.SILENCE);
  }

  /** Thêm buff. Cùng loại thì thay cái cũ, trừ buff cộng dồn. Một lượt là cả hai bên cùng ra đòn, nên đếm theo nửa lượt. */
  addBuff(info, { value, rounds, chance, cap, effectId }) {
    const old = this.buffs.find((b) => b.id === info.id);
    const buff = {
      id: info.id,
      func: info.func,
      icon: info.icon,
      location: info.location,
      value: info.stacks && old ? old.value + value : value,
      chance,
      cap,
      rounds,
      effectId,
      left: rounds === 0 || rounds >= FOREVER ? Infinity : rounds * 2,
      fresh: true,
    };
    this.buffs = [...this.buffs.filter((b) => b.id !== info.id), buff];
    return buff;
  }

  removeBuff(id) {
    this.buffs = this.buffs.filter((b) => b.id !== id);
  }

  /** Hết nửa lượt. Trả về mã những buff vừa hết hạn. */
  tickBuffs() {
    const expired = [];
    for (const b of this.buffs) {
      if (b.fresh) b.fresh = false;
      else b.left -= 1;
      if (b.left <= 0) expired.push(b.id);
    }
    for (const id of expired) this.removeBuff(id);
    return expired;
  }

  tickCooldowns() {
    for (const slot of this.slots) slot.readyIn = Math.max(0, slot.readyIn - 1);
  }

  /** Thay đổi máu trong giới hạn. Trả về lượng thật sự thay đổi. */
  changeHp(amount) {
    const before = this.hp;
    this.hp = Math.max(0, Math.min(this.maxHp, Math.round(before + amount)));
    return this.hp - before;
  }

  /** Chakra không có mức tối đa: có bao nhiêu mang vào trận bấy nhiêu, và cứ thế hồi thêm. */
  changeEnergy(amount) {
    const before = this.energy;
    this.energy = Math.max(0, Math.round(before + amount));
    return this.energy - before;
  }
}
