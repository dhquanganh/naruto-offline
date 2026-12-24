import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { PLACES } from '../src/game/data/world.js';

const xml = (tag, fields) => `<${tag}>\n${Object.entries(fields).map(([k, v]) => `<${k}>${v}</${k}> -- ghi chú`).join('\n')}\n</${tag}>`;

const FIGHTER = { 远近: 100, 攻击距离: 0, 打击特效: -10001, 查克拉: 50, 暴击: 0, 韧性: 0, 命中: 10000, 闪避: 0, 格挡: 0, 破击: 0, 必杀: 0 };
const hero = (id) =>
  xml('主角-忍术', {
    ...FIGHTER, 武将编号: id, 名字: `Hero ${id}`, 外形: id, 流派: Math.floor((id - 1) / 2), 生命: 12500,
    体术: 265, 忍术: 265, 幻术: 265, 特技: 269, 速度: 6000, 技能1: 100, 技能2: 101, 天赋: '305|2010',
  });
const monster = (id) =>
  xml('怪物属性', {
    ...FIGHTER, 武将编号: id, 名字: `Quái ${id}`, 外形: 1028, 流派: 0, 等级: 1, 生命: '3000.5', 速度: 4500,
    体术攻击: 700, 体术防御: 100, 忍术攻击: 700, 忍术防御: 100, 幻术攻击: 700, 幻术防御: 100, 特技攻击: 100, 特技防御: 100, 技能1: 100, 技能4: 0,
  });
const skill = (id, extra) =>
  xml('主动技能', {
    技能编号: id, 名称: `Chiêu ${id}`, icon: id, tips: '&lt;b&gt;Mô tả&lt;/b&gt;', 动作编号: 51, 受击动作: 15, 受击特效: 0, 远近: 300, 施法距离: 0,
    伤害系数: 1.5, 冷却CD回合: 3, 怒气消耗: -15, ...extra,
  });

export const COMPRESS_XML = [
  `<config>${[1, 2, 3, 4, 5, 6].map(hero).join('')}${[10, 11, 12, 13, 15, 16, 9991, 9992].map(monster).join('')}</config>config\r\n`,
  `<config>${skill(100)}${skill(101, { 附加效果1: 4, buff伤害值1: 2, 附加效果2: 5, 持续回合2: 3, buff伤害值2: 0.5 })}${xml('Buff', { 编号: 10001, icon: 7, Icon显示位置: 1 })}</config>skill`,
].join('@');

/** Bộ file game giả, đúng định dạng nhưng không chứa nội dung của game thật. */
export async function writeGameFiles(gameFilesDir) {
  const resourceDir = path.join(gameFilesDir, 'cdn_rus/Resource');
  await mkdir(path.join(resourceDir, 'ui/newshare'), { recursive: true });
  await writeFile(path.join(resourceDir, 'ui/newshare/CompressXML.swf'), deflateSync(COMPRESS_XML));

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
