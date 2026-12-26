import { CHAKRA_PER_TURN, chance, damage, rollHit } from '../formulas.js';
import { stackBadge } from './badges.js';
import { FUNC, RESISTED_BY, SAMEHADA, SEAL_ARTS, applyRate, ignoredStats } from './buffs.js';
import { Combatant } from './combatant.js';
import { isDrain, onlyDrains } from './drains.js';
import { EFFECT } from './effects.js';
import { combine } from './traits.js';

export const RED_WIN = 0;
export const ENEMY_BATTLE_ID = 1_000_000; // để không trùng mã nhẫn giả của người chơi
export const BLUE_WIN = 1;
export const DRAW = 2;

const MAX_TURNS = 300;
const BODY = 0; // hệ thể thuật
const DEFENSES = ['defense0', 'defense1', 'defense2', 'specialDefense'];
const MARK_ROUNDS = 3; // đánh dấu của Sasori hết hiệu lực sau chừng này hiệp không bị đánh thêm
const IGNITE_ROW = 9015; // Bình Hổ Phách: "gây mất lên đến 10% HP"
const IGNITE_MAX = 0.1;

export { EFFECT };
/** Hồi chakra với tỉ lệ 0: phần chỉ có khi bấm đúng QTE, như kỹ năng hồi phục của Sakura. */
export const isQteBonus = (e) => e.type === EFFECT.CHAKRA && e.value > 0 && !e.chance;
/** Loại kỹ năng bị động. 1 và 2 đều chặn trọn một đòn. */
const PASSIVE_SURVIVE = 4;
const PASSIVE_EXPLODE = 5;

/** Loại buff xấu -> [thiên phú làm dễ dính hơn, thiên phú kháng]. */
const WARDS = { [FUNC.STUN]: ['controlHit', 'resistControl'], [FUNC.SILENCE]: ['silenceHit', 'resistSilence'], [FUNC.DAMAGE_OVER_TIME]: [null, 'resistBleed'] };

/** Đánh vào người có da độc thì có thể dính một trong những thứ này ở lượt sau. Bảng không ghi mức: ƯỚC LƯỢNG. */
const CURSES = [{ buff: 10_051, value: 0 }, { buff: 10_038, value: 0.3 }, { buff: 10_011, value: 0.3 }, { buff: 10_060, value: 0.5 }];
const SEAL = 10_048; // phong ấn: không hành động được
const effectOf = (buff, value, rounds) => ({ type: EFFECT.BUFF, buff, value, rounds, onEnemy: true, chance: 10_000, effectId: 0, cap: 0, proc: 0 });

export const HEAL_EFFECT = -10; // hiệu ứng hồi máu của bảng kỹ năng, diễn một lần
/** Máu và chakra đổi thì chỉ dùng được hiệu ứng diễn một lần (mã âm). Loại lặp là của buff, không có gì gỡ nó xuống. */
const onceOnly = (effectId) => Math.min(0, effectId);
const BASE_HIT = 10_000;
const TINY = 1e-9; // sai số khi cộng trừ số lẻ
const HP_LOW = 0.5;
/** Máy dùng cấm thuật: mất chừng này máu thì hồi máu (nếu hồi được ít nhất một phần), thì đặt sẵn hồi sinh. */
const [ART_HEAL_AT, ART_HEAL_MIN, ART_REVIVE_AT] = [0.45, 0.05, 0.3];
const SUPPORT_CHANCE = 0.5; // tự đánh thì cứ hai lần có chiêu hỗ trợ sẵn sàng, dùng một lần

const find = (effects, type) => effects.find((e) => e.type === type);
const cut = (amount, cap) => (cap > 0 ? Math.min(amount, cap) : amount);

/** Phần điều khiển của một bên có cấm thuật: máy tự chọn kỹ năng (auto) hay cấm thuật (autoArts) không, kỹ năng và cấm thuật vừa bấm. */
const controlOf = (arts, byMachine = false) => ({ auto: byMachine, autoArts: byMachine, skill: null, art: null, arts: arts.map((art) => ({ art, readyIn: 0 })) });

/**
 * Một động tác ra đòn. suites: phản hồi của từng nhịp đánh.
 * Số nhịp báo cho client phải đúng bằng số nhịp thật có: đối thủ gục giữa chừng thì dừng ở đó, thiên phú đánh hai lần thì là hai. Client ghép từng
 * nhịp với một nhãn trong hoạt ảnh; báo thừa thì nó diễn cảnh đổi người hai lần rồi hết hình "Trận thứ mấy", báo thiếu thì chờ mãi, kiểu nào trận cũng đứng.
 */
const createAction = (skill, poweredUp = false) => ({ skill, poweredUp, suites: [], get combo() { return this.suites.length > 1 ? this.suites.length : 0; } });

/**
 * Một trận đấu giữa hai đội, mỗi bên lần lượt đưa từng người ra. Đỏ là người chơi, xanh là máy hoặc một người chơi khác.
 * Client xin từng lượt; mỗi lượt là hành động của một bên. Lớp này chỉ tính toán và ghi lại diễn biến,
 * việc đóng gói nằm ở encode.js.
 */
export class Battle {
  /** red, blue: danh sách nhẫn giả theo thứ tự ra trận. data: bảng dữ liệu (cần buffs). arts: cấm thuật của người chơi; rivalArts: cấm thuật của bên xanh khi bên đó cũng do người cầm; foeArts: khi bên đó là một đội do máy cầm. drains: từng bên có rút được phần trăm máu tối đa của đối thủ không, xem drains.js. */
  constructor({ red, blue, data, arts = [], rivalArts = null, foeArts = null, drains = { red: true, blue: true }, random = Math.random, maxTurns = MAX_TURNS, timeUp = DRAW }) {
    this.timeUp = timeUp; // kết quả khi hết số lượt mà chưa ai gục
    this.random = random;
    this.data = data;
    this.drains = drains;
    this.teams = { red: this.#team(red, true), blue: this.#team(blue, false) };
    this.current = { red: 0, blue: 0 };
    this.controls = { red: controlOf(arts), blue: rivalArts ? controlOf(rivalArts) : foeArts && controlOf(foeArts, true) };
    this.turns = 0;
    this.maxTurns = maxTurns;
    this.result = null;
    this.#startDuel();
  }

  #team(specs, isRed) {
    const team = combine(...specs.map((s) => s.traits?.team));
    const auras = specs.flatMap((s) => s.badges ?? []).filter((b) => b.aura);
    return specs.map((spec) => {
      const badges = [...new Map([...(spec.badges ?? []), ...auras].map((b) => [b.id, b])).values()];
      return new Combatant({ ...spec, ...this.#auraStats(spec, team), traits: combine(spec.traits?.self, team), badges }, isRed);
    });
  }

  /** Phần chỉ số mà thiên phú của đồng đội cộng cho cả đội. */
  #auraStats(spec, team) {
    const rate = (key) => 1 + (team[`${key}Rate`] ?? 0);
    const flat = Object.fromEntries(['crit', 'toughness', 'hit', 'dodge', 'block', 'pierce', 'lethal'].map((k) => [k, Math.round((spec[k] + (team[k] ?? 0)) * rate(k))]));
    return {
      ...flat,
      hp: Math.round(spec.hp * rate('hp')),
      attack: spec.attack.map((v) => Math.round(v * rate('attack'))),
      defense: spec.defense.map((v) => Math.round(v * rate('defense'))),
      specialAttack: Math.round(spec.specialAttack * rate('specialAttack')),
      specialDefense: Math.round(spec.specialDefense * rate('specialDefense')),
      chakra: spec.chakra + (team.startChakra ?? 0),
    };
  }

  /** Bên đỏ có đang tự đánh không. */
  get auto() { return this.controls.red.auto; }
  set auto(value) { this.controls.red.auto = value; }

  /** Phần máu cả đội người chơi đã mất, từ 0 tới 1. */
  get redLoss() {
    const sum = (key) => this.teams.red.reduce((total, f) => total + f[key], 0);
    return 1 - sum('hp') / sum('maxHp');
  }

  get red() {
    return this.teams.red[this.current.red];
  }

  get blue() {
    return this.teams.blue[this.current.blue];
  }

  /** Hai người mới gặp nhau: ai nhanh hơn đánh trước. */
  #startDuel() {
    const { red, blue } = this;
    this.duelTurns = 0;
    this.strikes = { red: 0, blue: 0 };
    this.redActs = red.stat('speed') >= blue.stat('speed');
    for (const control of this.#sides) control.skill = null;
    for (const [self, enemy] of [[red, blue], [blue, red]]) {
      if (self.greeted) continue;
      self.greeted = true;
      const { stealChakra, randomStance, stanceRounds } = self.traits;
      if (stealChakra) self.changeEnergy(-enemy.changeEnergy(-enemy.energy * stealChakra));
      if (randomStance) {
        self.stance = { stat: this.random() < 0.5 ? 'specialAttack' : 'specialDefense', value: randomStance, until: this.turns + stanceRounds * 2 };
        self.addStack(self.stance.stat, randomStance);
      }
    }
  }

  /** Lượt thứ mấy của cặp đấu hiện tại, bắt đầu từ 1. */
  get round() {
    return Math.floor(this.duelTurns / 2) + 1;
  }

  /** Thiên phú kiểu "có hiệu lực N lượt đầu". */
  #during = (fighter, key) => this.round <= (fighter.traits[key] ?? 0);

  // ---- Lệnh của người chơi. side: 'red' hoặc 'blue' ----

  get #sides() { return Object.values(this.controls).filter(Boolean); }

  #canDrain = (fighter) => this.drains[fighter.isRed ? 'red' : 'blue'];

  #usable(fighter, slot) {
    if (!this.#canDrain(fighter) && onlyDrains(slot.skill, this.data.buffs)) return false; // dùng cũng chỉ phí một lượt
    return slot.readyIn === 0 && fighter.energy >= slot.skill.cost && !fighter.silenced;
  }

  /** Xếp kỹ năng cho lượt kế tiếp. Trả về kỹ năng, hoặc null nếu chưa dùng được. */
  queueSkill(index, poweredUp, side = 'red') {
    const slot = this[side].slots[index];
    if (this.result !== null || !slot?.skill || !this.#usable(this[side], slot)) return null;
    this.controls[side].skill = { slot, poweredUp: Boolean(poweredUp) };
    return slot.skill;
  }

  queueArt(index, side = 'red') {
    const control = this.controls[side];
    const slot = control.arts[index];
    if (this.result !== null || control.art || slot?.readyIn !== 0) return null;
    if (this.#during(this[side === 'red' ? 'blue' : 'red'], 'sealArts') || this[side].hasBuff(SEAL_ARTS)) return null;
    control.art = slot;
    return slot.art;
  }

  // ---- Một lượt ----

  /** Tính một lượt. Trả về diễn biến để client phát lại. */
  nextTurn() {
    if (this.result !== null) throw new Error('Trận đấu đã kết thúc');
    const isRed = this.redActs;
    const [self, enemy] = isRed ? [this.red, this.blue] : [this.blue, this.red];
    this.redActs = !isRed;
    this.turns += 1;

    // begin: icon mới hiện hoặc hết hạn; ticks: máu và chakra thay đổi đầu lượt của người ra đòn; end: phản hồi cuối lượt.
    // prior: phần trước của lượt, khi người ra đòn được đánh thêm một lần.
    const turn = { isRed, begin: [], ticks: [], art: null, action: null, end: [], change: null, prior: null };
    this.#syncBadges(turn);
    this.#startOfTurn(turn, self, enemy);
    if (self.alive) {
      this.#pickArt(self, enemy, isRed ? 'red' : 'blue');
      this.#useArt(turn, self, enemy);
      if (!self.stunned) this.#act(turn, self, enemy);
    }
    this.#endOfTurn(turn, self, enemy);
    this.#settle(turn, self, enemy);
    return turn;
  }

  /** Icon của thiên phú, đồ đỏ và huyết kế: hiện khi vào sân, gỡ khi hết thời hạn. Người mới vào còn hiện cả phần đã cộng dồn. */
  #syncBadges(turn) {
    for (const f of [this.red, this.blue]) {
      const show = (buff) => {
        if (!buff || f.shown.has(buff.id)) return;
        f.shown.add(buff.id);
        turn.begin.push({ red: f.isRed, kind: 'buffAdd', buff });
      };
      for (const badge of f.badges) {
        if (!badge.rounds || this.round <= badge.rounds) show(badge);
        else if (f.shown.delete(badge.id)) turn.begin.push({ red: f.isRed, kind: 'buffRemove', id: badge.id });
      }
      for (const [stat, value] of Object.entries(f.stacks)) if (value > TINY) show(stackBadge(stat, value, this.data));
      for (const buff of f.arriving.splice(0)) turn.begin.push({ red: f.isRed, kind: 'buffAdd', buff });
    }
  }

  /** Client không tự dọn icon khi đổi người, để nguyên thì người vào sau trông như bị dính hết. */
  #clearIcons(turn, fighter) {
    for (const id of new Set([...fighter.shown, ...fighter.buffs.map((b) => b.id)])) turn.end.push({ red: fighter.isRed, kind: 'buffRemove', id });
    fighter.shown.clear();
  }

  #startOfTurn(turn, self, enemy) {
    const { traits } = self;
    const hp = (amount) => {
      const changed = amount && self.alive ? self.changeHp(amount) : 0;
      if (changed) turn.ticks.push({ type: 'hp', value: changed });
    };
    const chakra = (amount) => {
      const changed = amount ? self.changeEnergy(amount) : 0;
      if (changed) turn.ticks.push({ type: 'energy', value: changed });
    };

    if (self.stance && this.turns > self.stance.until) this.#endStance(turn, self);
    if (this.turns - self.markedAt > MARK_ROUNDS * 2) self.marks = 0;

    // Thiên phú đảo ngược biến mọi hiệu ứng mất máu theo lượt thành hồi máu.
    const lose = (amount) => hp(traits.bleedHeals ? this.#healing(self, enemy, amount) : -amount);
    for (const b of self.all(FUNC.DAMAGE_OVER_TIME)) lose(cut(applyRate(b.everywhere ? self.maxHp : self.rateHp, b.value), b.cap));
    if (self.poison) lose(self.rateHp * self.poison);
    self.poison = 0;
    if (enemy.traits.auraHp && this.#canDrain(enemy)) lose(self.rateHp * enemy.traits.auraHp);
    if (!self.alive) return;

    for (const b of self.all(FUNC.HEAL_OVER_TIME)) hp(this.#healing(self, enemy, cut(applyRate(self.maxHp, b.value), b.cap)));
    if (traits.regenHp) hp(this.#healing(self, enemy, cut(self.maxHp * traits.regenHp, traits.regenHpCap)));
    if (traits.regenNow) hp(this.#healing(self, enemy, cut(self.hp * traits.regenNow, traits.regenNowCap)));
    if (traits.regenLost) hp(this.#healing(self, enemy, (self.maxHp - self.hp) * traits.regenLost));
    if (traits.regenPerChakra) hp(this.#healing(self, enemy, self.energy * traits.regenPerChakra));

    chakra(-self.sum(FUNC.CHAKRA_DRAIN) - (enemy.traits.auraChakra ?? 0));
    if (traits.evadeForChakra && self.energy >= traits.evadeForChakra) chakra(-traits.evadeForChakra);
    if (this.#canGainChakra(self, enemy)) {
      const samehada = self.hasBuff(SAMEHADA) ? 10 : 0;
      chakra(self.sum(FUNC.CHAKRA_REGEN) + (traits.regenChakra ?? 0) + samehada);
      if ((samehada || traits.siphon) && this.random() < 0.25) chakra(Math.min(75, -enemy.changeEnergy(-Math.min(75, enemy.energy * 0.1))));
    }
    if (traits.cleanse && this.random() < traits.cleanse) {
      const bad = self.buffs.find((b) => b.fromEnemy);
      if (bad) {
        self.removeBuff(bad.id);
        turn.end.push({ red: self.isRed, kind: 'buffRemove', id: bad.id });
      }
    }
  }

  /** Trạng thái ngẫu nhiên lúc vào sân đã hết hạn. Đồng đội còn cộng dồn chỉ số đó thì icon ở lại với số mới. */
  #endStance(turn, fighter) {
    const { stat, value } = fighter.stance;
    fighter.stance = null;
    fighter.addStack(stat, -value);
    const badge = stackBadge(stat, fighter.stacks[stat], this.data);
    if (!badge) return;
    if (fighter.stacks[stat] > TINY) turn.begin.push({ red: fighter.isRed, kind: 'buffAdd', buff: badge });
    else if (fighter.shown.delete(badge.id)) turn.begin.push({ red: fighter.isRed, kind: 'buffRemove', id: badge.id });
  }

  #canGainChakra = (self, enemy) => !self.silenced && !this.#during(enemy, 'enemyNoChakra');

  /** Huyết kế: dùng kỹ năng xong thì có thể bớt vài hiệp hồi chiêu, mỗi trận chỉ được vài lần. */
  #cutCooldown(self, slot) {
    const cut = self.traits.cooldownCut;
    if (!cut?.left || !slot.readyIn) return;
    let roll = this.random();
    const rounds = cut.chances.findIndex((p) => (roll -= p) < 0) + 1;
    if (!rounds) return;
    cut.left -= 1;
    slot.readyIn = Math.max(0, slot.readyIn - rounds);
    slot.shortened = true;
  }

  /** Client tự đếm hồi chiêu, nên kỹ năng xong sớm hơn thì phải báo. */
  #tellShortened(turn) {
    for (const fighter of [this.red, this.blue]) {
      for (const slot of fighter.skills) {
        if (!slot.shortened || slot.readyIn) continue;
        slot.shortened = false;
        turn.end.push({ red: fighter.isRed, kind: 'clearCooldown', skill: slot.skill.id });
      }
    }
  }

  /** Lượng máu hồi được sau khi tính các hiệu ứng cản hồi máu. */
  #healing(self, enemy, amount) {
    if (this.#during(enemy, 'enemyNoHeal')) return 0;
    const less = self.sum(FUNC.LESS_HEALING) + (enemy.traits.enemyNoHealRate ?? 0);
    return amount * Math.max(0, 1 + (self.traits.healRate ?? 0) - less);
  }

  // ---- Ra đòn ----

  #choose(self, enemy, isRed) {
    const control = this.controls[isRed ? 'red' : 'blue'];
    if (control?.skill) {
      const { skill } = control;
      control.skill = null;
      if (this.#usable(self, skill.slot)) return skill;
    }
    if (control && !control.auto) return null;
    const ready = self.skills.filter((slot) => this.#usable(self, slot));
    const heals = (slot) => slot.skill.effects.some((e) => !e.onEnemy && e.type === EFFECT.HP && e.value > 0);
    const wounded = self.hp < self.maxHp * HP_LOW;
    // Chiêu chỉ để tăng ích hoặc giảm ích, mà ít nhất một hiệu ứng đang không có.
    const support = ready.find(
      ({ skill }) => !skill.power && !heals({ skill }) && skill.effects.some((e) => e.type === EFFECT.BUFF && !(e.onEnemy ? enemy : self).hasBuff(e.buff)),
    );
    const slot =
      (wounded && ready.find(heals)) ||
      (support && this.random() < SUPPORT_CHANCE && support) ||
      ready.findLast((s) => s.skill.power > 0) ||
      support;
    return slot ? { slot, poweredUp: false } : null;
  }

  #act(turn, self, enemy) {
    const choice = this.#choose(self, enemy, turn.isRed);
    const skill = choice?.slot.skill ?? null;
    const effects = skill?.effects ?? [];
    const side = turn.isRed ? 'red' : 'blue';
    this.strikes[side] += 1;

    const action = createAction(skill, choice?.poweredUp);
    turn.action = action;
    if (skill) {
      self.changeEnergy(-skill.cost);
      choice.slot.readyIn = skill.cooldown;
      this.#cutCooldown(self, choice.slot);
      if (skill.cost) turn.end.push({ red: self.isRed, kind: 'energy', value: -skill.cost });
      this.#gainStacks(turn, self);
    }

    const plan = this.#plan(self, enemy, skill, action.poweredUp, side);
    if (plan.power > 0) this.#strike(turn, self, enemy, plan);
    if (skill) this.#skillEffects(turn, self, enemy, effects, plan);
    const again = plan.landed && enemy.alive && self.alive && self.traits.doubleStrike && this.random() < self.traits.doubleStrike;
    if (again && !skill) this.#strike(turn, self, enemy, { ...plan, landed: 0, total: 0 });
    if (plan.landed) this.#afterAttack(turn, self, enemy, skill, again && Boolean(skill));
    const burn = skill && self.alive && this.#canDrain(enemy) ? Math.floor(skill.cost / (enemy.traits.skillBurnChakra ?? Infinity)) * enemy.traits.skillBurn : 0;
    if (burn > 0) this.#changeHp(turn, self, -self.rateHp * burn);
  }

  /** Tác dụng của thiên phú và đồ đỏ sau cả đòn đánh, dù đòn có mấy nhịp cũng chỉ tính một lần. again: chắc chắn được đánh thêm một đòn. */
  #afterAttack(turn, self, enemy, skill, again = false) {
    const { traits } = self;
    this.#drainChakra(turn, self, enemy, skill);
    if (enemy.alive && traits.sealChance && self.energy > enemy.energy && this.random() < traits.sealChance) this.#applyBuff(turn, enemy, self, effectOf(SEAL, 0, 1));
    if (self.alive && enemy.traits.toxicCurse && this.random() < enemy.traits.toxicCurse) {
      const { buff, value } = CURSES[Math.floor(this.random() * CURSES.length)];
      this.#applyBuff(turn, self, enemy, effectOf(buff, value, 1));
    }
    if (skill && enemy.alive) for (const { row, value, everywhere } of traits.venoms ?? []) this.#afflict(turn, enemy, row, value, everywhere);
    if (!self.alive) return;
    if (!skill && traits.chakraOnNormal && this.#canGainChakra(self, enemy)) {
      const gained = self.changeEnergy(traits.chakraOnNormal);
      if (gained) turn.end.push({ red: self.isRed, kind: 'energy', value: gained });
    }
    for (const mend of traits.mends ?? []) if (this.random() < mend.chance) this.#changeHp(turn, self, this.#healing(self, enemy, self.maxHp * mend.rate));
    if (!turn.prior && enemy.alive && (again || (traits.extraStrike && this.random() < traits.extraStrike))) this.#strikeAgain(turn, self, enemy);
  }

  /** Hút chakra của kỹ năng (một số cố định, hoặc một phần của số đối thủ đang có) và của thiên phú. */
  #drainChakra(turn, self, enemy, skill) {
    const steal = find(skill?.effects ?? [], EFFECT.STEAL_CHAKRA);
    const stolen = steal && chance(steal.chance || 10_000, this.random) ? applyRate(enemy.energy, steal.value) : 0;
    const taken = -enemy.changeEnergy(-(stolen + enemy.energy * (self.traits.drainOnHit ?? 0)));
    if (!taken) return;
    self.changeEnergy(taken);
    turn.end.push({ red: enemy.isRed, kind: 'energy', value: -taken }, { red: self.isRed, kind: 'energy', value: taken });
  }

  /** Đánh thêm một đòn thường. Client diễn thành một động tác riêng, nên phần trước của lượt được cất vào prior. */
  #strikeAgain(turn, self, enemy) {
    this.#report(turn);
    const { begin, ticks, art, action, end, red, blue } = turn;
    turn.prior = { isRed: turn.isRed, begin, ticks, art, action, end, red, blue };
    Object.assign(turn, { begin: [], ticks: [], art: null, action: createAction(null), end: [] });
    const side = turn.isRed ? 'red' : 'blue';
    this.strikes[side] += 1;
    this.#strike(turn, self, enemy, this.#plan(self, enemy, null, false, side));
  }

  /** Mất một phần máu ở lượt sau. row: dòng buff để hiện icon; everywhere: không phải PvP cũng có tác dụng, và luôn tính trên máu tối đa thật; boss thế giới thì có mức trừ tối đa (poisonMax). */
  #afflict(turn, target, row, value, everywhere = false) {
    if (!everywhere && !this.drains[target.isRed ? 'blue' : 'red']) return;
    const info = { icon: row, ...this.data.buffs.get(row), id: row, func: FUNC.DAMAGE_OVER_TIME, location: 1 };
    const buff = target.addBuff(info, { value, rounds: 1, chance: 0, cap: everywhere ? target.spec.poisonMax ?? 0 : 0, effectId: 0 });
    Object.assign(buff, { fromEnemy: true, everywhere });
    turn.end.push({ red: target.isRed, kind: 'buffAdd', buff });
  }

  #teamOf = (fighter) => (fighter.isRed ? this.teams.red : this.teams.blue);

  #gainStacks(turn, self) {
    for (const rule of self.traits.onSkill ?? []) {
      const { stat } = rule;
      // Thiên phú loại này cộng cho mọi người trong đội.
      for (const mate of this.#teamOf(self)) {
        if (!mate.gain(rule) || mate !== self) continue;
        const buff = stackBadge(stat, mate.stacks[stat], this.data);
        if (!buff) continue;
        self.shown.add(buff.id); // gửi lại cái đang hiện thì client tăng số trên icon
        turn.end.push({ red: self.isRed, kind: 'buffAdd', buff });
      }
    }
  }

  /**
   * Một hiệp vừa trôi qua với người còn đứng trên sân: thiên phú tăng công theo hiệp lên một nấc. Client tự đếm số lần nhận icon để ghi con số lên đó, nên mỗi
   * nấc gửi đúng một lần. Client ghi giá trị từ 1 trở xuống thành phần trăm, trên 1 thì bỏ phần lẻ; cộng nửa đơn vị thì nấc nào cũng ra số nguyên phần trăm.
   */
  #standRound(turn, fighter) {
    if (!fighter.alive || fighter.revivedAt === this.turns) return;
    fighter.stood += 1;
    if (!fighter.momentum) return;
    const buff = stackBadge('attack', Math.round(fighter.momentum * 100) + 0.5, this.data);
    if (!buff) return;
    fighter.shown.add(buff.id);
    turn.end.push({ red: fighter.isRed, kind: 'buffAdd', buff });
  }

  /** Chết rồi hồi sinh thì mất phần công đã cộng dồn theo hiệp. */
  #loseMomentum(turn, fighter) {
    fighter.stood = 0;
    fighter.revivedAt = this.turns;
    const buff = stackBadge('attack', 0, this.data);
    if (buff && fighter.shown.delete(buff.id)) turn.end.push({ red: fighter.isRed, kind: 'buffRemove', id: buff.id });
  }

  /** Thiên phú kiểu "cứ mỗi N lượt thì chắc chắn...", tính theo số đòn bên side đã đánh. */
  #everyFew = (side, every) => Boolean(every) && this.strikes[side] % every === 0;

  /** Tính trước các hệ số của đòn đánh. */
  #plan(self, enemy, skill, poweredUp, side) {
    const { traits } = self;
    const effects = skill?.effects ?? [];
    const combo = find(effects, EFFECT.COMBO);
    let power = (skill ? skill.power : 1) * (1 + self.fury(this.turns));
    if (poweredUp) power *= find(effects, EFFECT.QTE)?.value || 1;
    if (skill && traits.secondStrike && this.strikes[side] === 2) power *= 2;
    if (enemy.stunned && traits.vsStunned) power *= 1 + traits.vsStunned;
    if (traits.vsSchool === enemy.school) power *= 1 + traits.vsSchoolBonus;
    if (!skill && enemy.traits.normalTaken) power *= enemy.traits.normalTaken;
    if (this.round <= (enemy.traits.enemyWeakRounds ?? 0)) power *= 1 - enemy.traits.enemyWeak;

    const ignored = new Set();
    for (const e of effects) {
      if (e.type === EFFECT.IGNORE_STAT && chance(e.chance, this.random)) for (const stat of ignoredStats(e.value)) ignored.add(stat);
    }
    const unavoidable = this.#during(self, 'ignoreDodge'); // "bỏ qua né tránh, đòn nào cũng trúng"
    if (unavoidable) ignored.add('dodge');
    if (this.#during(self, 'ignoreBlock')) ignored.add('block');
    if (traits.pierceAll && this.random() < traits.pierceAll) for (const stat of DEFENSES) ignored.add(stat);
    return {
      skill,
      power: combo ? power * combo.value : power,
      times: combo ? Math.max(1, combo.rounds) : 1,
      combo: Boolean(combo),
      ignored,
      unavoidable,
      sure: unavoidable || Boolean(traits.secondStrike && this.strikes[side] === 2),
      crit: Boolean((traits.firstCrit && this.strikes[side] === 1) || this.#everyFew(side, traits.critEvery)) && self.stat('crit') > enemy.stat('toughness'),
      blocked: !ignored.has('block') && (this.#during(enemy, 'sureBlock') || (this.#everyFew(side, enemy.traits.blockEvery) && enemy.stat('block') > self.stat('pierce'))),
      landed: 0,
      total: 0, // sát thương đã gây ra
    };
  }

  #strike(turn, self, enemy, plan) {
    const { action } = turn;
    const guard = plan.combo || self.traits.ignoreGuard ? null : this.#guard(self, enemy);
    const fury = self.fury(this.turns);
    for (let i = 0; i < plan.times && enemy.alive; i += 1) {
      const suite = [];
      action.suites.push(suite);
      const roll = rollHit((key) => self.stat(key) + (key === 'hit' ? fury * 10_000 : 0), (key) => (plan.ignored.has(key) ? 0 : enemy.stat(key)), this.random, plan);
      if (roll.missed || this.#evades(self, enemy, plan)) {
        suite.push({ red: enemy.isRed, kind: 'avoid' });
        continue;
      }
      const amount = this.#amount(self, enemy, plan, roll);
      if (guard) {
        this.#block(turn, suite, self, enemy, guard, amount);
        return;
      }
      if (amount >= enemy.hp && this.#wardsOff(turn, enemy, plan)) {
        suite.push({ red: enemy.isRed, kind: 'avoid' });
        continue;
      }
      plan.landed += 1;
      const soaked = this.#absorb(enemy, self, amount);
      const dealt = soaked ? 0 : -enemy.changeHp(-amount);
      plan.total += dealt;
      suite.push(soaked ?? { red: enemy.isRed, kind: 'injured', damage: dealt, crit: roll.crit, blocked: roll.blocked });
      this.#afterHit(turn, suite, self, enemy, plan, dealt);
    }
  }

  /** Thiên phú tiêu hết chakra để đỡ một đòn chí mạng. Cả đòn liên hoàn chỉ tốn một lần. */
  #wardsOff(turn, enemy, plan) {
    if (plan.warded) return true;
    if (!enemy.shields || enemy.energy < enemy.traits.fatalShieldChakra) return false;
    enemy.shields -= 1;
    plan.warded = true;
    turn.end.push({ red: enemy.isRed, kind: 'energy', value: enemy.changeEnergy(-enemy.energy) });
    return true;
  }

  #evades(self, enemy, { skill, unavoidable }) {
    const { traits } = enemy;
    if (unavoidable) return false;
    if (this.#during(enemy, 'evadeAll')) return true;
    // Chính xác gốc đã là 100%, nên so né tránh với phần vượt trên mức đó.
    if (this.#everyFew(self.isRed ? 'red' : 'blue', traits.dodgeEvery) && enemy.stat('dodge') > self.stat('hit') - BASE_HIT) return true;
    if (traits.dodgeOpening && this.strikes[self.isRed ? 'red' : 'blue'] === 1 && enemy.stat('speed') < self.stat('speed')) return true;
    if (!skill && traits.avoidNormal) return true;
    const ready = (traits.evadeForChakra && enemy.energy >= traits.evadeForChakra) || (traits.evadeAtChakra && enemy.energy >= traits.evadeAtChakra);
    return Boolean(ready) && this.random() < traits.evadeChance;
  }

  /** Công thường và công đặc biệt được nhân mấy lần vì thiên phú của hai bên. */
  #attackRates(self, enemy) {
    const { traits } = self;
    let own = 1;
    if (self.school === BODY && traits.bodyAtHighChakra && self.energy >= traits.bodyAtHighChakra) own *= 2;
    if (self.school === BODY && traits.bodyDouble) own *= 2;
    if (traits.attackPerChakra) own *= 1 + Math.min(traits.attackPerChakraMax, self.energy * traits.attackPerChakra);
    const { witherAttack = 0, witherMax = 0 } = enemy.traits;
    const withered = 1 - witherAttack * Math.min(witherMax, this.round);
    return [own * withered, withered];
  }

  #amount(self, enemy, plan, roll) {
    const guard = (key) => (plan.ignored.has(key) ? 0 : enemy.stat(key));
    const surge = plan.skill && self.traits.surgeChance && this.random() < self.traits.surgeChance ? 1 + self.traits.surgeRate : 1;
    const [ordinary, special] = this.#attackRates(self, enemy);
    const stat = (key) => self.stat(key) * (key === 'specialAttack' ? special * surge : key.startsWith('attack') ? ordinary : 1);
    let amount = damage(stat, guard, self.school, { power: plan.power, special: Boolean(plan.skill), ...roll }, this.random);
    if (roll.crit) amount *= 1 + (self.traits.critDamage ?? 0);
    if (plan.skill) amount *= 1 + (self.traits.skillDamage ?? 0);
    const { traits } = enemy;
    if (traits.bodyDouble && self.school === BODY) amount *= 2;
    amount *= 1 + enemy.sum(FUNC.MORE_DAMAGE_TAKEN) + enemy.marks * (self.traits.markDamage ?? 0);
    // Các lớp giảm sát thương nhân với nhau, nên lớp nào cũng còn tác dụng.
    let taken = (1 + (traits.damageTaken ?? 0)) * (plan.skill ? 1 + (traits.skillTaken ?? 0) : 1);
    if (!self.traits.ignoreGuard) for (const b of enemy.all(FUNC.LESS_DAMAGE_TAKEN)) taken *= 1 - b.value;
    if (traits.chakraShield && this.round >= (traits.chakraShieldFrom ?? 1)) taken *= 1 - Math.min(traits.chakraShieldMax, (enemy.energy * traits.chakraShield) / 100);
    amount *= Math.max(0.1, taken);
    if (plan.skill && traits.chakraWard && this.round <= 5 && enemy.energy > self.energy && this.random() < traits.chakraWard) amount = 1;
    return Math.max(1, Math.round(amount));
  }

  /** Hiệu ứng lúc một buff phát huy tác dụng, như chữ "hấp thụ sát thương" của Izanagi. Hiệu ứng lúc dính buff thì ghi ở kỹ năng. */
  #triggerEffect = (buff) => this.data.buffs.get(buff.id)?.effectId ?? 0;

  /** Buff Izanagi: có tỉ lệ không mất máu mà còn hồi. Trả về phản hồi thay cho cú trúng đòn, null nếu không kích hoạt. */
  #absorb(enemy, self, amount) {
    const buff = enemy.all(FUNC.ABSORB)[0];
    if (!buff || !chance(buff.chance + (enemy.traits.izanagiChance ?? 0) * 10_000, this.random)) return null;
    return { red: enemy.isRed, kind: 'absorb', value: enemy.changeHp(this.#healing(enemy, self, amount * buff.value)), effectId: this.#triggerEffect(buff) };
  }

  /** Kỹ năng bị động có kích hoạt không; ngọc đặc biệt làm tăng tỉ lệ này. */
  #triggers = (fighter, passive) => chance(passive.chance + (fighter.traits.passiveChance ?? 0) * 10_000, this.random);

  /** Kỹ năng bị động đỡ trọn đòn của đối thủ, nếu kích hoạt được. */
  #guard(self, enemy) {
    if (this.#during(self, 'sealPassives') || enemy.stunned) return null;
    const slot = enemy.passives.find((p) => p.passive.kind < PASSIVE_SURVIVE && p.readyIn === 0);
    if (!slot || !this.#triggers(enemy, slot.passive)) return null;
    slot.readyIn = slot.passive.cooldown;
    return slot.passive;
  }

  #block(turn, suite, self, enemy, passive, amount) {
    suite.push({ red: enemy.isRed, kind: 'passive', passive });
    for (const e of passive.effects) {
      if (e.type === EFFECT.LIFESTEAL) this.#changeHp(turn, enemy, this.#healing(enemy, self, cut(amount * e.value, e.cap)));
      else if (e.type === EFFECT.COUNTER) this.#changeHp(turn, self, -cut(amount * e.value, e.cap));
      else if (e.type === EFFECT.BUFF) this.#applyBuff(turn, ...(e.onEnemy ? [self, enemy] : [enemy, self]), e);
    }
  }

  #afterHit(turn, suite, self, enemy, plan, dealt) {
    const steal = find(plan.skill?.effects ?? [], EFFECT.LIFESTEAL);
    const rate = (steal?.value ?? 0) + (self.traits.lifesteal ?? 0);
    if (rate) {
      const healed = self.changeHp(this.#healing(self, enemy, cut(dealt * rate, steal?.cap)));
      if (healed) suite.push({ red: self.isRed, kind: 'suck', value: healed });
    }
    for (const { chance: odds = 1, rate: share, cap } of self.traits.steals ?? []) {
      if (odds < 1 && this.random() >= odds) continue;
      const healed = self.changeHp(this.#healing(self, enemy, cut(dealt * share, cap)));
      if (healed) suite.push({ red: self.isRed, kind: 'suck', value: healed });
    }
    // Gai của Naruto: càng ít máu thì phản lại càng nhiều.
    const { reflect = 0, thorns = 0 } = enemy.traits;
    let reflected = dealt * (reflect + (thorns && Math.max(thorns, 1 - enemy.hp / enemy.maxHp)));
    for (const b of enemy.all(FUNC.REFLECT)) reflected += cut(dealt * b.value, b.cap);
    if (reflected >= 1) suite.push({ red: self.isRed, kind: 'reflect', value: self.changeHp(-reflected) });
    if (enemy.traits.igniteChance && self.alive && this.random() < enemy.traits.igniteChance) this.#afflict(turn, self, IGNITE_ROW, IGNITE_MAX * this.random());
    if (enemy.traits.toxicSkin && this.#canDrain(enemy)) self.poison = enemy.traits.toxicSkin; // dù trúng bao nhiêu nhịp cũng chỉ mất một lần
    if (self.traits.markDamage) Object.assign(enemy, { marks: Math.min(self.traits.markMax, enemy.marks + 1), markedAt: this.turns });
    if (self.traits.weakenChance && this.random() < self.traits.weakenChance) {
      this.#applyBuff(turn, enemy, self, effectOf(10_011, 0.6, 2));
    }
  }

  // ---- Hiệu ứng ----

  /** Hiệu ứng kèm theo kỹ năng. Hiệu ứng lên đối thủ chỉ có khi đòn trúng, trừ kỹ năng không gây sát thương. */
  #skillEffects(turn, self, enemy, effects, { power, landed }) {
    for (const e of effects) {
      const target = e.onEnemy ? enemy : self;
      if (!target.alive || (e.onEnemy && power > 0 && !landed)) continue;
      if (isQteBonus(e) && turn.action.poweredUp) this.#effect(turn, self, enemy, target, { ...e, chance: 10_000 });
      this.#effect(turn, self, enemy, target, e);
    }
  }

  #effect(turn, self, enemy, target, e, atOnce = false) {
    if (e.type === EFFECT.HP && !this.#canDrain(self) && isDrain(e, this.data.buffs)) return;
    if (e.type === EFFECT.BUFF) this.#applyBuff(turn, target, target === self ? enemy : self, e, atOnce);
    else if (e.type === EFFECT.HP && e.value && chance(e.chance, this.random)) {
      const amount = applyRate(e.value < 0 ? target.rateHp : target.maxHp, e.value);
      const size = cut(Math.abs(amount), e.cap);
      this.#changeHp(turn, target, amount > 0 ? this.#healing(self, enemy, size) : -size, onceOnly(e.effectId) || undefined);
    } else if (e.type === EFFECT.CHAKRA && chance(e.chance, this.random)) {
      const changed = target.changeEnergy(applyRate(target.energy, e.value));
      if (changed) turn.end.push({ red: target.isRed, kind: 'energy', value: changed, effectId: onceOnly(e.effectId) });
    } else if (e.type === EFFECT.HP_FROM_CHAKRA) {
      this.#changeHp(turn, target, this.#healing(self, enemy, cut(target.energy * e.value, e.cap)));
    }
  }

  #changeHp(turn, target, amount, effectId = amount > 0 ? HEAL_EFFECT : 0) {
    const changed = target.changeHp(amount);
    if (changed) turn.end.push({ red: target.isRed, kind: 'hp', value: changed, effectId });
  }

  /** other: người đứng đối diện target. atOnce: có hiệu lực từ trước đòn đánh của lượt này, nên lượt này đã tính vào thời hạn. */
  #applyBuff(turn, target, other, e, atOnce = false) {
    const info = this.data.buffs.get(e.buff);
    if (!info || (!this.#canDrain(other) && isDrain(e, this.data.buffs))) return;
    if (e.onEnemy && info.func === FUNC.STUN && target.traits.reflectControl) {
      this.#applyBuff(turn, other, target, { ...e, onEnemy: false }, atOnce);
      return;
    }
    let odds = e.chance || 10_000;
    if (e.onEnemy) {
      // Tỉ lệ gây và kháng cùng một thang: bảng khi thì ghi 1500, khi thì ghi 0,15.
      const [hit, ward] = WARDS[info.func] ?? [];
      const resisted = target.all(RESISTED_BY.get(info.func)).reduce((sum, b) => sum + applyRate(10_000, b.value), 0);
      odds += (hit ? other.ward(hit) : 0) * 10_000 - (ward ? target.ward(ward) : 0) * 10_000 - resisted;
    }
    if (!chance(odds, this.random)) return;
    // Buff thường ghi 0 lượt thì chỉ có hiệu lực một lượt; buff cộng dồn thì cả trận, và cho cả đội của người nhận.
    const rounds = e.rounds || (info.stacks ? 0 : 1);
    for (const fighter of info.stacks ? this.#teamOf(target).filter((f) => f.alive) : [target]) {
      const buff = fighter.addBuff(info, { ...e, rounds, chance: e.proc || e.chance, effectId: e.effectId });
      buff.fromEnemy = e.onEnemy;
      if (atOnce) buff.fresh = false;
      if (fighter === target) turn.end.push({ red: target.isRed, kind: 'buffAdd', buff });
      else fighter.arriving = [...fighter.arriving.filter((b) => b.id !== buff.id), buff];
    }
  }

  /** Máy chọn cấm thuật đang cần nhất, không cái nào cần thì để dành. */
  #pickArt(self, enemy, side) {
    const control = this.controls[side];
    if (!control?.autoArts) return;
    const needs = control.arts.map(({ art, readyIn }) => (readyIn ? 0 : Math.max(...art.effects.map((e) => this.#needOf(e, self, enemy)))));
    const most = Math.max(0, ...needs);
    if (most > 0) this.queueArt(needs.indexOf(most), side);
  }

  /** Lúc này tác dụng này cần tới đâu, 0 là chưa cần. Sắp chết thì lo máu trước, rồi mới tới đòn đánh và chakra. */
  #needOf(e, self, enemy) {
    const lost = 1 - self.hp / self.maxHp;
    if (e.type === EFFECT.HP_FROM_CHAKRA) return lost > ART_HEAL_AT && cut(self.energy * e.value, e.cap) > self.maxHp * ART_HEAL_MIN ? 3 + lost : 0;
    if (e.type === EFFECT.CHAKRA) return self.skills.some((s) => s.readyIn === 0 && s.skill.cost > self.energy) ? 1 : 0;
    if (e.type !== EFFECT.BUFF || (e.onEnemy ? enemy : self).hasBuff(e.buff)) return 0;
    const { func } = this.data.buffs.get(e.buff) ?? {};
    if (func === FUNC.REVIVE) return lost > ART_REVIVE_AT ? 2 + lost : 0;
    if (func === FUNC.MORE_DAMAGE_TAKEN) return !self.stunned && self.skills.some((s) => s.skill.power > 0 && this.#usable(self, s)) ? 1.5 : 0;
    return 1.2;
  }

  #useArt(turn, self, enemy) {
    const control = this.controls[turn.isRed ? 'red' : 'blue'];
    if (!control?.art) return;
    const slot = control.art;
    control.art = null;
    slot.readyIn = slot.art.cooldown;
    const before = turn.end.length;
    for (const e of slot.art.effects) this.#effect(turn, self, enemy, e.onEnemy ? enemy : self, e, true);
    // Client phát hiệu ứng cấm thuật trước đòn đánh, nên tách phần phản hồi vừa sinh ra.
    turn.art = { art: slot.art, feedback: turn.end.splice(before) };
  }

  // ---- Cuối lượt ----

  #endOfTurn(turn, self, enemy) {
    if (self.alive && this.#canGainChakra(self, enemy)) {
      const gained = self.changeEnergy(CHAKRA_PER_TURN);
      if (gained) turn.end.push({ red: self.isRed, kind: 'energy', value: gained });
    }
    for (const fighter of [this.red, this.blue]) {
      for (const id of fighter.tickBuffs()) turn.end.push({ red: fighter.isRed, kind: 'buffRemove', id });
    }
    const { resetCooldown = 0, resetOdds = 0 } = self.traits;
    if (self.alive && resetCooldown > 0 && this.#resetSkill(turn, self)) self.traits.resetCooldown -= 1;
    if (self.alive && resetOdds && this.random() < resetOdds) this.#resetSkill(turn, self);
  }

  /** Xóa hồi chiêu của một kỹ năng ngẫu nhiên. Trả về false nếu không có gì đang hồi. */
  #resetSkill(turn, fighter) {
    const waiting = fighter.skills.filter((s) => s.readyIn > 0);
    if (!waiting.length) return false;
    const slot = waiting[Math.floor(this.random() * waiting.length)];
    slot.readyIn = 0;
    turn.end.push({ red: fighter.isRed, kind: 'clearCooldown', skill: slot.skill.id });
    return true;
  }

  /** Xử lý người gục, đổi người và kết quả. */
  #settle(turn, self, enemy) {
    const isNormalKill = turn.action && !turn.action.skill;
    // Người gục được thử hồi sinh, không được thì có thể tự nổ; vụ nổ làm người kia gục theo thì cũng xét như vậy.
    const gone = new Set();
    const fall = (fighter, killer, isNormal) => {
      if (fighter.alive || gone.has(fighter) || this.#revive(turn, fighter, killer, isNormal)) return;
      gone.add(fighter);
      this.#explode(turn, fighter, killer);
    };
    fall(enemy, self, isNormalKill);
    fall(self, enemy, false);
    fall(enemy, self, false);
    if (!enemy.alive && self.alive && self.traits.takeChakraOnKill) self.changeEnergy(enemy.energy);

    this.duelTurns += 1;
    const redDead = !this.red.alive;
    const blueDead = !this.blue.alive;
    // Client giảm hồi chiêu sau mỗi hai lượt, hoặc khi có người gục.
    if (this.duelTurns % 2 === 0 || redDead || blueDead) {
      for (const fighter of [this.red, this.blue]) {
        fighter.tickCooldowns();
        this.#standRound(turn, fighter);
      }
      for (const { arts } of this.#sides) for (const slot of arts) slot.readyIn = Math.max(0, slot.readyIn - 1);
    }
    this.#tellShortened(turn);
    this.#report(turn);

    const redOut = redDead && this.current.red + 1 === this.teams.red.length;
    const blueOut = blueDead && this.current.blue + 1 === this.teams.blue.length;
    if (redOut && blueOut) this.result = turn.isRed ? RED_WIN : BLUE_WIN;
    else if (redOut) this.result = BLUE_WIN;
    else if (blueOut) this.result = RED_WIN;
    else if (this.turns >= this.maxTurns) this.result = this.timeUp;
    else if (redDead || blueDead) {
      if (redDead) this.#clearIcons(turn, this.red);
      if (blueDead) this.#clearIcons(turn, this.blue);
      if (redDead) this.current.red += 1;
      if (blueDead) this.current.blue += 1;
      this.#startDuel();
      turn.change = { redDead, blueDead };
    }
  }

  /** Chốt máu và chakra của hai bên sau lượt này, trước khi đổi người. */
  #report(turn) {
    const state = (f) => ({ hp: f.hp, maxHp: f.maxHp, energy: f.energy, silenced: f.silenced });
    turn.red = state(this.red);
    turn.blue = state(this.blue);
  }

  #revive(turn, fighter, killer, isNormalKill) {
    const { traits } = fighter;
    let hp = 0;
    let effectId = HEAL_EFFECT;
    let died = true; // còn trụ lại với 1 máu thì chưa tính là chết
    const buff = fighter.all(FUNC.REVIVE)[0];
    if ((isNormalKill && traits.surviveNormal) || (traits.lastStand && this.random() < traits.lastStand)) {
      hp = 1;
      died = false;
    } else if (buff && chance(buff.chance + (traits.rebirthChance ?? 0) * 10_000, this.random)) {
      hp = applyRate(fighter.maxHp, buff.value) + fighter.maxHp * (traits.rebirthBonus ?? 0);
      effectId = this.#triggerEffect(buff) || effectId;
      fighter.removeBuff(buff.id);
      turn.end.push({ red: fighter.isRed, kind: 'buffRemove', id: buff.id });
    } else if (!this.#during(killer, 'sealPassives')) {
      const slot = fighter.passives.find((p) => p.passive.kind === PASSIVE_SURVIVE && p.readyIn === 0);
      if (slot && this.#triggers(fighter, slot.passive)) {
        slot.readyIn = slot.passive.cooldown;
        hp = 1 + fighter.maxHp * (traits.reviveBonus ?? 0);
        if (traits.reviveReset) while (this.#resetSkill(turn, fighter));
      }
    }
    if (!hp) return false;
    if (died) this.#loseMomentum(turn, fighter);
    turn.end.push({ red: fighter.isRed, kind: 'revive', value: fighter.changeHp(Math.max(1, hp * (1 + (traits.healRate ?? 0)))), effectId });
    return true;
  }

  #explode(turn, fighter, killer) {
    const slot = fighter.passives.find((p) => p.passive.kind === PASSIVE_EXPLODE);
    if (!slot || !killer.alive || !this.#triggers(fighter, slot.passive)) return;
    const power = find(slot.passive.effects, EFFECT.EXPLODE)?.value ?? 0;
    const amount = damage(fighter.stat, killer.stat, fighter.school, { power, special: true }, this.random);
    this.#changeHp(turn, killer, -amount);
  }

  /** Không còn ai ngồi bấm: máy cầm mọi bên. Đối thủ biết dùng cấm thuật thì máy cũng bấm cấm thuật giúp bên mình cho công bằng. */
  letMachinePlay() {
    const { blue } = this.controls;
    for (const control of this.#sides) Object.assign(control, { auto: true, autoArts: Boolean(blue) });
  }

  /** Bỏ qua phần xem: tính nốt trận. */
  finish() {
    this.letMachinePlay();
    while (this.result === null) this.nextTurn();
    return this.result;
  }
}
