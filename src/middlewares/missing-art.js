import { existsSync } from 'node:fs';
import path from 'node:path';
import { itemIcons, sameHero, skillIcons } from '../game/art/substitutes.js';

const SKILL_ICON = /^(\/[\w-]+\/Resource\/icon\/skill)\/(\d{1,7})\.png$/;
const ITEM_ICON = /^(\/[\w-]+\/Resource\/icon)\/(\d{1,7})\.png$/;
const BATTLE_ART = /^\/[\w-]+\/Resource\/creature\/(\d{1,6})\/(fight|d04)\.swf$/;
const HERO_PORTRAIT = /^(\/[\w-]+\/Resource\/creature)\/([1-6])\/(99\d{3}\.swf)$/;

/** Những file dùng thay cho một hình không có. */
function substitutes(url) {
  const [, skillDir, skill] = SKILL_ICON.exec(url) ?? [];
  if (skill) return skillIcons(Number(skill)).map((id) => `${skillDir}/${id}.png`);
  const [, itemDir, item] = ITEM_ICON.exec(url) ?? [];
  if (item) return itemIcons(Number(item)).map((id) => `${itemDir}/${id}.png`);
  const [, heroDir, hero, file] = HERO_PORTRAIT.exec(url) ?? [];
  return hero ? sameHero(Number(hero)).map((id) => `${heroDir}/${id}/${file}`) : [];
}

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên hay thiếu icon của các cấp kỹ năng cao và chân dung
 * của hệ phái chưa chơi, icon của trang bị chưa gặp, hai file chiến đấu của vài nhân vật (dựng lại từ hình bản đồ). Đứng sau phần file tĩnh: thiếu hình nào thì trả hình gần giống nhất.
 */
export function missingArt(gameFilesDir, art) {
  return (req, res, next) => {
    if (req.method !== 'GET') return next();
    const battle = BATTLE_ART.exec(req.path);
    if (battle) {
      const built = art?.battleFile(Number(battle[1]), `${battle[2]}.swf`);
      return built ? res.type('swf').send(built) : next();
    }
    const found = substitutes(req.path).find((file) => existsSync(path.join(gameFilesDir, file)));
    return found ? res.sendFile(found, { root: gameFilesDir }) : next();
  };
}
