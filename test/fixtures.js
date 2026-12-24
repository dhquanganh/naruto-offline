import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { PLACES } from '../src/game/data/world.js';

const xml = (tag, fields) => `<${tag}>\n${Object.entries(fields).map(([k, v]) => `<${k}>${v}</${k}> -- ghi chú`).join('\n')}\n</${tag}>`;

const FIGHTER = { 远近: 100, 攻击距离: 0, 打击特效: -10001, 查克拉: 50, 暴击: 0, 韧性: 0, 命中: 10000, 闪避: 0, 格挡: 0, 破击: 0, 必杀: 0 };
const HERO_SKILLS = { 技能1: 1000, 技能2: 1010, 技能3: 1020, 技能4: 1030 };
const ninja = (id, extra) =>
  xml('主角-忍术', {
    ...FIGHTER, 武将编号: id, 名字: `Hero ${id}`, 外形: id, 流派: 0, 等级: 0, 生命: 12500,
    体术: 265, 忍术: 265, 幻术: 265, 特技: 269, 速度: 6000, ...HERO_SKILLS, 天赋: '305|2010', ...extra,
  });
const monster = (id) =>
  xml('怪物属性', {
    ...FIGHTER, 武将编号: id, 名字: `Quái ${id}`, 外形: 1028, 流派: 0, 等级: 1, 生命: '3000.5', 速度: 4500,
    体术攻击: 700, 体术防御: 100, 忍术攻击: 700, 忍术防御: 100, 幻术攻击: 700, 幻术防御: 100, 特技攻击: 100, 特技防御: 100, 技能1: 1000, 技能4: 0,
  });
/** Mỗi kỹ năng có 10 cấp, mã liền nhau. */
const skillFamily = (first, extra) =>
  Array.from({ length: 10 }, (_, i) =>
    xml('主动技能', {
      技能编号: first + i, 名称: `Chiêu ${first} cấp ${i}`, icon: first, tips: '&lt;b&gt;Mô tả&lt;/b&gt;', 动作编号: 51, 受击动作: 15, 受击特效: 0, 远近: 300, 施法距离: 0,
      伤害系数: 1.5 + i / 10, 冷却CD回合: 3, 怒气消耗: -15, ...extra,
    })).join('');
const effect = (i, 附加效果, fields) => Object.fromEntries(Object.entries({ 附加效果, 命中概率: 10000, ...fields }).map(([k, v]) => [`${k}${i}`, v]));
const buff = (编号, 功能, extra) => xml('Buff', { 编号, 功能, 名称: `Buff ${编号}`, icon: 7, Icon显示位置: 1, 特效编号: 0, 属性叠加: 0, ...extra });
const talent = (index, tips) => xml('talent', { index, name: `Thiên phú ${index}`, tips: tips.replaceAll('<', '&lt;').replaceAll('>', '&gt;') });
const recruit = (index, extra) =>
  xml('zhaomu', { index, type: 0, C: 0, B: 0, A: 0, S: 0, require1: 0, require2: 0, dup1: 0, waste1: 0, waste2: 0, waste3: 0, level: 0, love1: 0, love2: 0, ...extra });
const card = (编号, 武将) => xml('材料', { 编号, 道具名: `Thẻ ${编号}`, Icon编号: 编号, 名字颜色: 2, 出售类型: -22, 道具价格: 2, 可叠加上限: 999, 武将 });
const scroll = (编号) => xml('脚本道具', { 编号, 道具名: `Cuộn ${编号}`, Icon编号: 9, 名字颜色: 1, 使用等级: 1, 出售类型: -2, 道具价格: 10, 可叠加上限: 999 });

export const MATE = 5029; // đồng đội chiêu mộ được trong dữ liệu giả
export const MATE_NEXT = 25029;
export const MATE_CARD = 90012;
export const SCROLL = 250501;

const TABLES = {
  config: [
    ...[1, 2, 3, 4, 5, 6].map((id) => ninja(id, { 流派: Math.floor((id - 1) / 2) })),
    ninja(MATE, { 名字: '&lt;b&gt;Đồng đội&lt;/b&gt;', 等级: 3, 外形: 500, 技能3: -900, 技能4: 0, 天赋: '4001' }),
    ninja(MATE_NEXT, { 名字: 'Đồng đội +1', 等级: 4, 外形: 500, 生命: 20000, 技能3: -900, 技能4: 0, 天赋: '4001' }),
    ninja(5030, { 外形: 999 }), // không có hình
    ...[10, 11, 12, 13, 15, 16, 9991, 9992].map(monster),
  ],
  skill: [
    skillFamily(1000),
    skillFamily(1010, { ...effect(1, 4, { buff伤害值: 2 }), ...effect(2, 5, { 持续回合: 3, buff伤害值: 0.5 }) }),
    skillFamily(1020, effect(1, 3, { buff编号: 10001, buff目标: 1, 持续回合: 1 })),
    skillFamily(1030, { 伤害系数: 0, ...effect(1, 1, { buff伤害值: 0.5 }) }),
    ...Array.from({ length: 10 }, (_, i) => xml('被动技能', { 技能编号: 900 + i, 名称: 'Bị động', icon: 1, tips: '', 触发概率: 10000, 动作编号: 51, 冷却CD回合: 2, 特殊功能: 2 })),
    ...[200_001, 200_101, 200_201, 200_301, 200_401, 200_501].flatMap((first) =>
      Array.from({ length: 9 }, (_, i) => xml('禁术', { 技能编号: first + i, 名称: `Cấm thuật ${first + i}`, icon: 1, tips: '', 冷却CD回合: 6, 特效编号: 10, 附加效果1: 2, 命中概率1: 10000, buff伤害值1: 30 }))),
    buff(10001, 10001), buff(10002, 10003), buff(10053, 10102), buff(10055, 1003), buff(10051, 10100), buff(20, 23), buff(80, 10101),
    buff(101, 1103), buff(30001, 10103), buff(34, 10002), buff(100028, 31, { 属性叠加: 1 }),
    talent(305, 'Chống đỡ +300 mỗi khi kỹ năng kích hoạt, tối đa 500<br>Thuộc tính có hiệu lực cho tất cả đồng đội chiến đấu'),
    talent(2010, 'Phong ấn kỹ năng bị động của kẻ địch.'),
    talent(4001, '<br>Máu +10%<br>Chakra +25<br>Cho toàn đội: Chính xác +2000'),
  ],
  zhaomu: [
    recruit(MATE, { type: 1, level: 3, waste2: '-2|1000', love1: `${MATE_CARD}|2` }),
    recruit(MATE_NEXT, { require1: MATE, C: 1, waste1: '-22|10', waste2: '-6|100', love1: `${SCROLL}|1` }),
    recruit(5030, { type: 1 }),
    xml('levelup', { fighterid: MATE, level1: MATE_NEXT }),
  ],
  item: [card(MATE_CARD, MATE), scroll(SCROLL), scroll(291011)],
};
export const COMPRESS_XML = Object.entries(TABLES).map(([name, rows]) => `<config>${rows.join('')}</config>${name}\r\n`).join('@');

/** Bộ file game giả, đúng định dạng nhưng không chứa nội dung của game thật. */
export async function writeGameFiles(gameFilesDir) {
  const resourceDir = path.join(gameFilesDir, 'cdn_rus/Resource');
  await mkdir(path.join(resourceDir, 'ui/newshare'), { recursive: true });
  await writeFile(path.join(resourceDir, 'ui/newshare/CompressXML.swf'), deflateSync(COMPRESS_XML));

  for (const appr of [1, 2, 3, 4, 5, 6, 500, 1028]) {
    const dir = path.join(resourceDir, 'creature', String(appr));
    await mkdir(dir, { recursive: true });
    for (const file of ['fight.swf', 'd04.swf', 'd51.swf']) await writeFile(path.join(dir, file), '');
  }

  // Mọi bản đồ giả đều 24x10 ảnh = 96x40 ô, đi được hết trừ cột 0.
  const cells = Buffer.alloc(4 + 95 * 40 * 5);
  cells.writeInt32LE(95 * 40, 0);
  let o = 4;
  for (let x = 1; x < 96; x += 1) {
    for (let y = 0; y < 40; y += 1, o += 5) {
      cells.writeUInt16LE(x, o);
      cells.writeUInt16LE(y, o + 2);
    }
  }
  for (const res of new Set(Object.values(PLACES).map((p) => p.res))) {
    const dir = path.join(resourceDir, 'map', String(res));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${res}.swf`), cells);
    await writeFile(path.join(dir, '0_0.jpg'), '');
    await writeFile(path.join(dir, '9_23.jpg'), '');
  }
  return resourceDir;
}
