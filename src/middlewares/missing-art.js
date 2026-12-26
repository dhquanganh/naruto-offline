import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TWINS } from '../game/data/art.js';
import { PET_SKILL_DRAWINGS, itemIcons, petSkillIcons, renameClass, sameHero, skillIcons } from '../game/art/substitutes.js';

/** Icon tự vẽ (bằng phông Noto Color Emoji, giấy phép OFL), cho những loại không có hình trong file game. */
const DRAWN_ICONS = fileURLToPath(new URL('../public/icons', import.meta.url));

/** Mười cấp của kỹ năng huyết kế Tân Luân Hồi dùng chung một hình. */
const SHARED_DRAWING = /^2106(4[1-9]|50)$/;

/** Bùa, danh hiệu, biến thân: thiếu hình thì dùng một hình chung, còn hơn là dấu hỏi. */
const BOOST_ICON = /^(180|20[0-2]|210)\d{3}$/;

const SKILL_ICON = /^(\/[\w-]+\/Resource\/icon\/skill)\/(\d{1,7})\.png$/;
const PET_SKILL_ICON = /^(\/[\w-]+\/Resource\/icon\/petskill)\/(\d{1,7})\.png$/;
const ITEM_ICON = /^(\/[\w-]+\/Resource\/icon)\/(\d{1,7})\.png$/;
const BATTLE_ART = /^\/[\w-]+\/Resource\/creature\/(\d{1,6})\/(fight|d04)\.swf$/;
const PET_ART = /^\/[\w-]+\/Resource\/creature\/(\d{1,6})\/(01|02|d04)\.swf$/;
const PORTRAIT = /^(\/[\w-]+\/Resource\/creature)\/(\d{1,6})\/(99\d{3})\.swf$/;
const BUST = '99003'; // ảnh nửa người trong hội thoại
/** Ảnh đầu của một nhân vật có ba cỡ cùng định dạng; cache thường chỉ có một hai cỡ. Thiếu cỡ nào thì thử lần lượt các cỡ kia. */
const HEAD_SIZES = { 99000: [99005, 99004], 99002: [99004], 99004: [99005, 99000], 99005: [99000, 99004] };

const CRYSTAL_ART = /^(\/[\w-]+\/Resource\/ui\/dialog\/baoshi)\/([1-9])\/\2\.swf$/;

/** Những file dùng thay cho một hình không có. */
function substitutes(url) {
  const [, skillDir, skill] = SKILL_ICON.exec(url) ?? [];
  if (skill) return skillIcons(Number(skill)).map((id) => `${skillDir}/${id}.png`);
  const [, petDir, petSkill] = PET_SKILL_ICON.exec(url) ?? [];
  if (petSkill) return petSkillIcons(Number(petSkill)).map((id) => `${petDir}/${id}.png`);
  const [, itemDir, item] = ITEM_ICON.exec(url) ?? [];
  if (item) return itemIcons(Number(item)).map((id) => `${itemDir}/${id}.png`);
  const [, dir, appr, size] = PORTRAIT.exec(url) ?? [];
  if (!appr) return [];
  const own = (HEAD_SIZES[size] ?? []).map((other) => `${dir}/${appr}/${other}.swf`);
  const twin = TWINS.get(Number(appr)); // bản lớn hay nhỏ của cùng một vĩ thú
  return [...sameHero(Number(appr)).map((id) => `${dir}/${id}/${size}.swf`), ...own, ...(twin ? [size, ...(HEAD_SIZES[size] ?? [])].map((any) => `${dir}/${twin}/${any}.swf`) : [])];
}

/** play.bat chép cache của launcher vào game-files/, nên đừng để hình thay thế nằm lại trong đó như thể là hình gốc. */
const fresh = (res) => res.set('Cache-Control', 'no-store');

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên hay thiếu icon của các cấp kỹ năng cao và chân dung
 * của hệ phái chưa chơi, icon của trang bị chưa gặp, hai file chiến đấu của vài nhân vật (dựng lại từ hình bản đồ). Đứng sau phần file tĩnh: thiếu hình nào thì trả hình gần giống nhất.
 */
export function missingArt(gameFilesDir, { art, icons, portraits, data, buffs, pictures } = {}) {
  const petSkills = new Map([...(data?.pets.skills.values() ?? [])].map((s) => [s.icon, PET_SKILL_DRAWINGS[s.prop.type]]));
  const boosts = new Set([...(data?.boosts?.values() ?? [])].map((b) => String(b.icon)));
  return (req, res, next) => {
    if (req.method !== 'GET') return next();
    const battle = BATTLE_ART.exec(req.path);
    if (battle) {
      const built = art?.battleFile(Number(battle[1]), `${battle[2]}.swf`);
      if (built) return fresh(res).type('swf').send(built);
    }
    const pet = PET_ART.exec(req.path);
    if (pet && art?.isPet(Number(pet[1]))) {
      const built = art.petFile(Number(pet[1]), `${pet[2]}.swf`);
      if (built) return fresh(res).type('swf').send(built);
    }
    const [, crystalDir, crystal] = CRYSTAL_ART.exec(req.path) ?? [];
    if (crystal) {
      // Hình tinh thể chỉ khác nhau ở màu và tên lớp "skill<số>": mượn của loại kém hơn một bậc rồi đổi tên lớp.
      const file = (n) => path.join(gameFilesDir, `${crystalDir}/${n}/${n}.swf`);
      const near = [1, 2, 3, 4].map((step) => Number(crystal) - step).find((n) => n > 0 && existsSync(file(n)));
      return near ? fresh(res).type('swf').send(renameClass(readFileSync(file(near)), `skill${near}`, `skill${crystal}`)) : next();
    }
    const [, itemDir, wanted] = ITEM_ICON.exec(req.path) ?? [];
    const custom = wanted && (buffs?.picture(Number(wanted)) ?? pictures?.picture(Number(wanted)));
    if (custom) return fresh(res).type('png').send(custom);
    const icon = SHARED_DRAWING.test(wanted) ? '210641' : wanted;
    if (icon && existsSync(path.join(DRAWN_ICONS, `${icon}.png`))) return fresh(res).sendFile(`${icon}.png`, { root: DRAWN_ICONS });
    const source = wanted && icons?.forGame(Number(wanted));
    if (source?.drawing) return fresh(res).sendFile(`${source.drawing}.png`, { root: DRAWN_ICONS });
    if (source?.appr) return fresh(res).type('png').send(portraits.icon(source.appr));
    if (source?.icon && source.icon !== Number(wanted)) return fresh(res).sendFile(`${itemDir}/${source.icon}.png`, { root: gameFilesDir });
    const found = substitutes(req.path).find((file) => existsSync(path.join(gameFilesDir, file)));
    if (found) return fresh(res).sendFile(found, { root: gameFilesDir });
    const [, , npc, size] = PORTRAIT.exec(req.path) ?? [];
    const bust = size === BUST && portraits?.bustFile(Number(npc));
    if (bust) return fresh(res).type('swf').send(bust);
    const petSkill = petSkills.get(Number(PET_SKILL_ICON.exec(req.path)?.[2]));
    if (petSkill) return fresh(res).sendFile(`${petSkill}.png`, { root: DRAWN_ICONS });
    return BOOST_ICON.test(wanted) || boosts.has(wanted) ? fresh(res).sendFile('boost.png', { root: DRAWN_ICONS }) : next();
  };
}
