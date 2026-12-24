import { BinaryWriter } from '../codec.js';

// Loại sự kiện trong gói BATTLE_DATA.
const START = 0;
const CHANGE_FIGHTER = 1;
const ROUND = 2;
const RESULT = 3;
const LAUNCH_SKILL = 4;

// Loại phản hồi trên từng đấu sĩ.
const INJURED = 0;
const AVOID = 1;
const ENERGY = 3;
const BUFF_ADD = 4;

// Mã hoạt ảnh.
const ACTION_ATTACK = 13;
const ACTION_INJURE = 14;

const EFFECT_QTE = 4;
const hasQte = (skill) => skill.effects.some((e) => e.type === EFFECT_QTE);

function writeFighter(w, f, guid) {
  w.ints(f.battleId, f.school, 0).str(f.name).ints(f.appr, f.hp, f.maxHp, f.level, f.speed, f.energy);
  for (let i = 0; i < 3; i += 1) w.ints(f.attack[i], f.defense[i]);
  w.ints(f.specialAttack, f.specialDefense, f.crit, f.toughness, f.hit, f.dodge, f.block, f.pierce, f.lethal);
  w.str(guid).int(4);
  w.list(f.skills, (_, { skill: s }, i = f.skills.findIndex((x) => x.skill === s)) => {
    w.int(s.id).str(s.name).ints(s.action, s.icon, s.cost).str(s.tips).ints(s.cooldown, i).bool(true).bool(hasQte(s));
  });
  w.bool(false); // linh thú
}

const writeChange = (w, battle) =>
  w.int(CHANGE_FIGHTER)
    .ints(battle.red.battleId, battle.red.energy).bool(battle.red.hp === 0)
    .ints(battle.blue.battleId, battle.blue.energy).bool(battle.blue.hp === 0);

export function encodeStart(battle, { guid, playerName, background }) {
  const { red, blue } = battle;
  const w = new BinaryWriter().int(2).int(START);
  w.int(1);
  writeFighter(w, red, guid);
  w.int(1);
  writeFighter(w, blue, '');
  w.list([red], () => w.str(guid).str(playerName).ints(red.appr, red.level, 0, 0)); // buff, cấm thuật
  w.int(0).int(background); // hiệu ứng nền, ảnh nền
  w.bool(true).bool(false).bool(false).ushort(0).bool(false).bool(false); // PVE, trận đầu, PVP, chờ, bỏ chạy, boss
  w.bool(false).int(0).str('').bool(false); // liên server, chế độ, mã trận, hướng dẫn
  writeChange(w, battle);
  return w.end();
}

function writeTurn(w, battle, turn) {
  const { skill, hits, isRed } = turn;
  const attacker = isRed ? battle.red : battle.blue;
  w.int(ROUND).int(0).int(0).int(1); // không dùng vật phẩm, một hành động
  w.bool(isRed).int(0).int(0).bool(false); // phản hồi đầu, buff, cấm thuật
  w.bool(!turn.stunned);
  if (!turn.stunned) {
    if (skill) {
      w.int(skill.id).str(skill.name).ints(skill.action, skill.distance, skill.castDistance).bool(turn.poweredUp);
    } else {
      w.int(0).str('').ints(ACTION_ATTACK, attacker.distance, attacker.attackDistance).bool(false);
    }
    w.int(hits.length > 1 ? hits.length : 0);
    w.list(hits, (_, hit) => {
      w.int(1).bool(!isRed);
      if (hit.missed) w.int(AVOID);
      else {
        w.ints(INJURED, hit.damage, skill?.hurtAction || ACTION_INJURE, skill?.hurtEffect || attacker.hitEffect);
        w.bool(hit.crit).bool(hit.blocked);
      }
    });
    w.bool(false); // phản đòn
  }
  const after = [];
  if (skill?.cost) after.push([isRed, -skill.cost]);
  if (turn.energyGain) after.push([isRed, turn.energyGain]);
  w.int(after.length + turn.buffs.length);
  for (const [red, change] of after) w.bool(red).ints(ENERGY, 0, change);
  for (const b of turn.buffs) {
    const { icon = 0, location = 0 } = b.info ?? {};
    w.bool(!isRed).ints(BUFF_ADD, b.buff, icon, location, b.rounds, b.chance).float(b.value).int(b.effectId);
  }
  w.int(2);
  for (const [red, s] of [[true, turn.red], [false, turn.blue]]) w.bool(red).ints(s.hp, s.energy).bool(false);
}

const writeResult = (w, result, requested) => w.ints(RESULT, result).str('').int(requested ? 1 : 0);
const writeLaunch = (w, isRed, skill) => w.int(LAUNCH_SKILL).bool(isRed).int(skill?.id ?? 0).bool(Boolean(skill) && hasQte(skill));

export function encodeTurn(battle, turn, announceSkill) {
  const w = new BinaryWriter();
  const launch = announceSkill && turn.skill;
  w.int(1 + (launch ? 1 : 0) + (battle.result === null ? 0 : 1));
  if (launch) writeLaunch(w, turn.isRed, turn.skill);
  writeTurn(w, battle, turn);
  if (battle.result !== null) writeResult(w, battle.result, false);
  return w.end();
}

export const encodeSkillAck = (skill) => writeLaunch(new BinaryWriter().int(1), true, skill).end();
export const encodeResult = (result) => writeResult(new BinaryWriter().int(1), result, true).end();
