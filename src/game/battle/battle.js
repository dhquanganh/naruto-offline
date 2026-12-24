import { CHAKRA_MAX, CHAKRA_PER_TURN, damage, rollHit } from '../formulas.js';

export const RED_WIN = 0;
export const BLUE_WIN = 1;
export const DRAW = 2;

const MAX_TURNS = 200;
const STUN_BUFF = 10_001;
// Loại hiệu ứng phụ trong bảng kỹ năng.
const EFFECT_BUFF = 3;
const EFFECT_QTE = 4;
const EFFECT_COMBO = 5;

/**
 * Một trận 1 đấu 1. Đỏ là người chơi, xanh là quái. Client xin từng lượt; mỗi lượt là hành động của một bên.
 * Lớp này chỉ tính toán, việc đóng gói nằm ở encode.js.
 */
export class Battle {
  constructor({ red, blue, skills, random = Math.random }) {
    this.random = random;
    this.skills = skills;
    this.red = this.#prepare(red);
    this.blue = this.#prepare(blue);
    this.redActs = red.speed >= blue.speed;
    this.auto = false;
    this.queued = null;
    this.turns = 0;
    this.result = null;
  }

  #prepare(fighter) {
    return {
      ...fighter,
      maxHp: fighter.hp,
      energy: Math.min(CHAKRA_MAX, fighter.chakra),
      stunned: 0,
      skills: fighter.skills.map((id) => this.skills.get(id)).filter(Boolean).map((skill) => ({ skill, readyIn: 0 })),
    };
  }

  #usable = (fighter, slot) => slot && slot.readyIn === 0 && fighter.energy >= slot.skill.cost;

  /** Người chơi bấm kỹ năng: xếp hàng cho lượt kế tiếp. Trả về kỹ năng, hoặc null nếu chưa dùng được. */
  queueSkill(index, poweredUp) {
    const slot = this.red.skills[index];
    if (this.result !== null || !this.#usable(this.red, slot)) return null;
    this.queued = { slot, poweredUp: Boolean(poweredUp) };
    return slot.skill;
  }

  #choose(fighter, isRed) {
    if (isRed && this.queued) {
      const { queued } = this;
      this.queued = null;
      return queued;
    }
    if (isRed && !this.auto) return null;
    const slot = fighter.skills.findLast((s) => s.skill.power > 0 && this.#usable(fighter, s));
    return slot ? { slot, poweredUp: false } : null;
  }

  /** Tính một lượt. Trả về mô tả để client phát lại. */
  nextTurn() {
    if (this.result !== null) throw new Error('Trận đấu đã kết thúc');
    const isRed = this.redActs;
    const [self, enemy] = isRed ? [this.red, this.blue] : [this.blue, this.red];
    this.redActs = !isRed;
    this.turns += 1;

    const turn = { isRed, stunned: self.stunned > 0, skill: null, hits: [], buffs: [], energyGain: 0 };
    if (turn.stunned) self.stunned -= 1;
    else this.#attack(turn, self, enemy, this.#choose(self, isRed));

    // Giảm ở cuối lượt, khớp với cách client đếm: hồi 3 lượt nghĩa là dùng lại được ở lượt thứ ba sau đó.
    for (const slot of self.skills) slot.readyIn = Math.max(0, slot.readyIn - 1);
    turn.energyGain = Math.min(CHAKRA_PER_TURN, CHAKRA_MAX - self.energy);
    self.energy += turn.energyGain;
    turn.red = { hp: this.red.hp, energy: this.red.energy };
    turn.blue = { hp: this.blue.hp, energy: this.blue.energy };

    if (enemy.hp === 0) this.result = isRed ? RED_WIN : BLUE_WIN;
    else if (this.turns >= MAX_TURNS) this.result = DRAW;
    return turn;
  }

  #attack(turn, self, enemy, choice) {
    let power = 1;
    let times = 1;
    if (choice) {
      const { slot, poweredUp } = choice;
      const { skill } = slot;
      turn.skill = skill;
      turn.poweredUp = poweredUp;
      self.energy -= skill.cost;
      slot.readyIn = skill.cooldown;
      power = skill.power;
      for (const e of skill.effects) {
        if (e.type === EFFECT_QTE && poweredUp) power *= e.value;
        // Đòn liên hoàn: mỗi nhịp gây value phần sát thương.
        if (e.type === EFFECT_COMBO) {
          times = Math.max(1, e.rounds);
          power *= e.value;
        }
      }
    }
    for (let i = 0; i < times && enemy.hp > 0; i += 1) {
      const roll = rollHit(self, enemy, this.random);
      const dealt = roll.missed ? 0 : Math.min(enemy.hp, damage(self, enemy, { power, special: Boolean(choice), ...roll }, this.random));
      enemy.hp -= dealt;
      turn.hits.push({ ...roll, damage: dealt });
    }
    if (choice && enemy.hp > 0 && turn.hits.some((h) => !h.missed)) this.#applyBuffs(turn, enemy, choice.slot.skill);
  }

  // Hiện mới có choáng. Các buff khác trong bảng dữ liệu chưa được tính.
  #applyBuffs(turn, enemy, skill) {
    for (const e of skill.effects) {
      if (e.type !== EFFECT_BUFF || e.buff !== STUN_BUFF || !e.onEnemy) continue;
      if (this.random() * 10_000 >= e.chance) continue;
      enemy.stunned = Math.max(enemy.stunned, e.rounds);
      turn.buffs.push(e);
    }
  }

  /** Bỏ qua phần xem: tính nốt trận. */
  finish() {
    this.auto = true;
    while (this.result === null) this.nextTurn();
    return this.result;
  }
}
