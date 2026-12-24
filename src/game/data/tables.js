import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateSync } from 'node:zlib';

/*
 * Bảng dữ liệu của game nằm trong CompressXML.swf (thật ra là XML nén zlib, các bảng nối nhau
 * theo dạng "<config>...</config>tên@"). Server đọc thẳng từ file của người chơi khi khởi động,
 * nên repo không chứa dữ liệu game.
 */
export function splitTables(text) {
  const tables = new Map();
  for (const part of text.split('@')) {
    const end = part.lastIndexOf('>') + 1;
    const name = part.slice(end).trim();
    if (end && name) tables.set(name, part.slice(0, end));
  }
  return tables;
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescape = (s) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ENTITIES[e]);
const num = (v) => Number.parseFloat(v) || 0;

function* records(xml, tag) {
  for (const [, body] of xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))) {
    const fields = {};
    for (const [, key, value] of body.matchAll(/<([^\s/<>]+)>([^<]*)<\/\1>/g)) fields[key] ??= unescape(value);
    yield fields;
  }
}

const skillIds = (r) => [r.技能1, r.技能2, r.技能3, r.技能4].map(num).filter((id) => id > 0);

const commonFighter = (r) => ({
  id: num(r.武将编号),
  name: r.名字,
  appr: num(r.外形),
  school: num(r.流派), // 0 thể thuật, 1 nhẫn thuật, 2 ảo thuật
  distance: num(r.远近),
  attackDistance: num(r.攻击距离),
  hitEffect: num(r.打击特效),
  hp: num(r.生命),
  chakra: num(r.查克拉),
  speed: num(r.速度),
  crit: num(r.暴击),
  toughness: num(r.韧性),
  hit: num(r.命中),
  dodge: num(r.闪避),
  block: num(r.格挡),
  pierce: num(r.破击),
  lethal: num(r.必杀),
  skills: skillIds(r),
});

/** Nhân vật người chơi: các chỉ số ở đây là hệ số, không phải giá trị cuối. */
const parseHero = (r) => ({
  ...commonFighter(r),
  rates: { body: num(r.体术), ninjutsu: num(r.忍术), genjutsu: num(r.幻术), special: num(r.特技) },
  talents: (r.天赋 ?? '').split('|').map(num).filter(Boolean),
});

const parseMonster = (r) => ({
  ...commonFighter(r),
  level: num(r.等级),
  attack: [num(r.体术攻击), num(r.忍术攻击), num(r.幻术攻击)],
  defense: [num(r.体术防御), num(r.忍术防御), num(r.幻术防御)],
  specialAttack: num(r.特技攻击),
  specialDefense: num(r.特技防御),
});

const parseSkill = (r) => ({
  id: num(r.技能编号),
  name: r.名称,
  icon: num(r.icon),
  tips: r.tips ?? '',
  action: num(r.动作编号),
  hurtAction: num(r.受击动作),
  hurtEffect: num(r.受击特效),
  distance: num(r.远近),
  castDistance: num(r.施法距离),
  power: num(r.伤害系数),
  cooldown: num(r.冷却CD回合),
  cost: -num(r.怒气消耗),
  effects: [1, 2, 3, 4]
    .map((i) => ({
      type: num(r[`附加效果${i}`]),
      buff: num(r[`buff编号${i}`]),
      onEnemy: num(r[`buff目标${i}`]) === 1,
      chance: num(r[`命中概率${i}`]),
      rounds: num(r[`持续回合${i}`]),
      value: num(r[`buff伤害值${i}`]),
      effectId: num(r[`特效编号${i}`]),
    }))
    .filter((e) => e.type),
});

const parseBuff = (r) => ({ id: num(r.编号), icon: num(r.icon), location: num(r.Icon显示位置), effectId: num(r.特效编号) });

const byId = (xml, tag, parse) => new Map([...records(xml, tag)].map(parse).map((x) => [x.id, x]));

export function parseGameData(tables) {
  const config = tables.get('config');
  const skill = tables.get('skill');
  if (!config || !skill) throw new Error('thiếu bảng config hoặc skill');
  return {
    heroes: byId(config, '主角-忍术', parseHero),
    monsters: byId(config, '怪物属性', parseMonster),
    skills: byId(skill, '主动技能', parseSkill),
    buffs: byId(skill, 'Buff', parseBuff),
  };
}

export async function loadGameData(resourceDir) {
  const file = path.join(resourceDir, 'ui/newshare/CompressXML.swf');
  return parseGameData(splitTables(inflateSync(await readFile(file)).toString('utf8')));
}
