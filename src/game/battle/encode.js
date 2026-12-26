import { BinaryWriter, hpUnit } from '../codec.js';
import { ACTION_ATTACK } from '../data/art.js';
import { EFFECT, isQteBonus } from './battle.js';

// Loại sự kiện trong gói BATTLE_DATA.
const START = 0;
const CHANGE_FIGHTER = 1;
const ROUND = 2;
const RESULT = 3;
const LAUNCH_SKILL = 4;
const LAUNCH_ART = 5;

const ACTION_INJURE = 14;
const SKILL_CAPACITY = 4;

const hasQte = (skill) => skill.effects.some((e) => e.type === EFFECT.QTE || isQteBonus(e));

// ---- Mở trận ----

function writeSlot(w, { skill, passive }, index) {
  const s = skill ?? passive;
  w.int(s.id).str(s.name).ints(s.action, s.icon, s.cost ?? 0).str(s.tips).ints(s.cooldown, index);
  w.bool(Boolean(skill)).bool(Boolean(skill) && hasQte(skill));
}

/** Máu để hiện trên thanh máu. Chỉ thanh máu bị chia, số sát thương vẫn là số thật. */
const shownHp = ({ hp, maxHp }) => Math.ceil(hp / hpUnit(maxHp));

function writeFighter(w, fighter, guid) {
  const { spec, base, maxHp, energy, slots, id } = fighter;
  const unit = hpUnit(maxHp);
  w.ints(id, spec.school, 0).str(unit > 1 ? `${spec.name} (máu x${unit})` : spec.name).ints(spec.appr, shownHp(fighter), Math.round(maxHp / unit), spec.level, base.speed, energy);
  for (let i = 0; i < 3; i += 1) w.ints(base[`attack${i}`], base[`defense${i}`]);
  w.ints(base.specialAttack, base.specialDefense, base.crit, base.toughness, base.hit, base.dodge, base.block, base.pierce, base.lethal);
  w.str(guid).ints(guid ? slots.length : SKILL_CAPACITY, slots.length);
  slots.forEach((slot, i) => writeSlot(w, slot, i));
  w.bool(Boolean(spec.pet));
  if (spec.pet) w.int(spec.pet.id).str(spec.pet.name).ints(spec.pet.level, spec.pet.appr).list(spec.pet.props, (_, p) => w.ints(p.type, p.value));
}

const writeChange = (w, battle, { redDead = false, blueDead = false } = {}) =>
  w.int(CHANGE_FIGHTER).ints(battle.red.id, battle.red.energy).bool(redDead).ints(battle.blue.id, battle.blue.energy).bool(blueDead);

/** Bùa đang dùng của người chơi, giống PlayerBuffInfo: hàng icon trên cùng. */
function writeBoost(w, { boost: b, left }) {
  w.ints(b.id, b.kind, b.icon, b.location, 0, b.level, b.timing, left, b.clearing).bool(true).ints(b.scope, 0).str('').bool(true);
  w.list(b.effects, (_, e) => w.int(e.type).float(e.value));
}

/**
 * player: người chơi bên đỏ { guid, name, appr, level, boosts }. rival: chủ của đội bên xanh, nếu có; client nhận ra bên của mình theo guid.
 * live: hai bên cùng ngồi bấm; nếu không thì đội bên xanh do máy cầm.
 * boosts: bùa { boost, left }, left là số giây còn lại. effects: mã những hoạt ảnh cần nạp trước, xem BattleEffects.
 */
export function encodeStart(battle, { player, rival = null, live = false, effects = [], background }) {
  const { red, blue } = battle.teams;
  const w = new BinaryWriter().int(2).int(START);
  w.list(red, (_, f) => writeFighter(w, f, player.guid));
  w.list(blue, (_, f) => writeFighter(w, f, rival?.guid ?? ''));
  w.list(rival ? [[player, 'red'], [rival, 'blue']] : [[player, 'red']], (_, [{ guid, name, appr, level, boosts = [] }, side]) => {
    w.str(guid).str(name).ints(appr, level);
    w.list(boosts, (__, b) => writeBoost(w, b));
    w.list(battle.controls[side]?.arts ?? [], (__, { art }) => w.int(art.id).str(art.name).int(art.icon).str(art.tips).int(art.cooldown));
  });
  w.list(effects, (_, id) => w.int(id)).int(background);
  w.bool(!live).bool(false).bool(live).ushort(0).bool(false).bool(false); // PVE, trận đầu, PVP, chờ, bỏ chạy, boss
  w.bool(false).int(0).str('').bool(false); // liên server, chế độ, mã trận, hướng dẫn
  writeChange(w, battle);
  return w.end();
}

// ---- Diễn biến ----

/** Cách ghi từng loại phản hồi. Số đầu tiên là mã loại theo FeedBackInfo của client. */
const FEEDBACK = {
  injured: (w, f, skill, attacker) =>
    w.ints(0, f.damage, skill?.hurtAction || ACTION_INJURE, skill?.hurtEffect || attacker.spec.hitEffect).bool(f.crit).bool(f.blocked),
  avoid: (w) => w.int(1),
  hp: (w, f) => w.ints(2, f.effectId, f.value),
  energy: (w, f) => w.ints(3, f.effectId ?? 0, f.value),
  buffAdd: (w, { buff: b }) => w.ints(4, b.id, b.icon, b.location, b.rounds, b.chance).float(b.value).int(b.effectId),
  buffRemove: (w, f) => w.ints(5, f.id),
  passive: (w, { passive: p }) => w.ints(6, p.id).str(p.name).ints(p.action, p.distance),
  absorb: (w, f) => w.ints(7, f.value, f.effectId),
  reflect: (w, f) => w.ints(8, f.value, 0),
  revive: (w, f) => w.ints(9, f.value, f.effectId),
  suck: (w, f) => w.ints(10, f.value, 0),
  clearCooldown: (w, f) => w.ints(12, f.skill),
};
const TICK_TYPE = { hp: 2, energy: 3 };

function writePart(w, turn, attacker) {
  const feedback = (f, skill) => {
    w.bool(f.red);
    FEEDBACK[f.kind](w, f, skill, attacker);
  };
  const { isRed, action, art } = turn;
  w.bool(isRed).list(turn.begin, (_, f) => feedback(f));
  w.list(turn.ticks, (_, t) => w.ints(TICK_TYPE[t.type], t.value));

  w.bool(Boolean(art));
  if (art) {
    w.int(art.art.id).str(art.art.name).int(art.art.effectId);
    w.list(art.feedback, (_, f) => feedback(f));
  }

  w.bool(Boolean(action));
  if (action) {
    const { skill } = action;
    if (skill) w.int(skill.id).str(skill.name).ints(skill.action, skill.distance, skill.castDistance).bool(action.poweredUp);
    else w.int(0).str('').ints(ACTION_ATTACK, attacker.spec.distance, attacker.spec.attackDistance).bool(false);
    w.int(action.combo);
    w.list(action.suites, (_, suite) => w.list(suite, (__, f) => feedback(f, skill)));
    w.bool(false); // phản đòn
  }

  w.list(turn.end, (_, f) => feedback(f));
  w.int(2);
  for (const [red, s] of [[true, turn.red], [false, turn.blue]]) w.bool(red).ints(shownHp(s), s.energy).bool(s.silenced);
}

/** Một lượt có hai phần khi người ra đòn được đánh thêm một lần. */
function writeTurn(w, turn, attacker) {
  w.int(ROUND).int(0).int(0); // không dùng vật phẩm
  w.list([turn.prior, turn].filter(Boolean), (_, part) => writePart(w, part, attacker));
}

const writeResult = (w, result, requested) => w.ints(RESULT, result).str('').int(requested ? 1 : 0);
const writeLaunchArt = (w, isRed, art) => w.int(LAUNCH_ART).bool(isRed).int(art?.id ?? 0);
const writeLaunch = (w, isRed, skill, withQte = true) => w.int(LAUNCH_SKILL).bool(isRed).int(skill?.id ?? 0).bool(withQte && Boolean(skill) && hasQte(skill));

/** attacker: người ra đòn trong lượt đó (sau khi đổi người thì không còn là battle.red/blue nữa). announceSkill, announceArt: báo trước chiêu do máy chọn, để hiện icon trên đầu. */
export function encodeTurn(battle, turn, attacker, announceSkill, announceArt = false, withQte = true) {
  const first = turn.prior ?? turn;
  const skill = announceSkill ? first.action?.skill : null;
  const art = announceArt ? first.art?.art : null;
  const { result } = battle;
  const w = new BinaryWriter().int(1 + Number(Boolean(skill)) + Number(Boolean(art)) + Number(Boolean(turn.change)) + Number(result !== null));
  if (skill) writeLaunch(w, turn.isRed, skill, withQte);
  if (art) writeLaunchArt(w, turn.isRed, art);
  writeTurn(w, turn, attacker);
  if (turn.change) writeChange(w, battle, turn.change);
  if (result !== null) writeResult(w, result, false);
  return w.end();
}

/** isRed: bên vừa bấm. skill là null khi chưa dùng được. */
export const encodeSkillAck = (skill, isRed = true) => writeLaunch(new BinaryWriter().int(1), isRed, skill).end();
export const encodeArtAck = (art, isRed = true) => writeLaunchArt(new BinaryWriter().int(1), isRed, art).end();
export const encodeResult = (result) => writeResult(new BinaryWriter().int(1), result, true).end();
