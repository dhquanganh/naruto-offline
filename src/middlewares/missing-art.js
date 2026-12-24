import { existsSync } from 'node:fs';
import path from 'node:path';

const SKILL_ICON = /^(\/[\w-]+\/Resource\/icon\/skill)\/(\d{1,7})\.png$/;
const ITEM_ICON = /^(\/[\w-]+\/Resource\/icon)\/(\d{1,7})\.png$/;
const BATTLE_ART = /^\/[\w-]+\/Resource\/creature\/(\d{1,6})\/(fight|d04)\.swf$/;
const HERO_PORTRAIT = /^(\/[\w-]+\/Resource\/creature)\/([1-6])\/(99\d{3}\.swf)$/;

/** Các cấp của một kỹ năng có mã liền nhau theo nhóm 10. Trả về những file dùng thay được, gần nhất đứng trước. */
function skillIcons(folder, name) {
  const id = Number(name);
  const first = id - ((id - 1) % 10);
  return Array.from({ length: 10 }, (_, i) => first + i)
    .sort((a, b) => Math.abs(a - id) - Math.abs(b - id))
    .map((other) => `${folder}/${other}.png`);
}

const digits = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const nearest = (ids, id) => ids.sort((a, b) => Math.abs(a - id) - Math.abs(b - id));
/** Đồ cũ đánh số theo 10 bậc, bộ mới có 8 bậc. */
const NEW_TIER = [1, 2, 4, 4, 5, 6, 6, 7, 7, 8];

/*
 * Icon trang bị có ba kiểu đánh số:
 *   100TSC  bậc T, ô S, màu C       -> cùng món nhưng màu khác
 *   10SNN   đồ cũ, ô S, bậc NN      -> món cùng ô, bậc gần nhất
 *   30SNN   mảnh trang bị           -> mảnh cùng ô
 * Ngọc 16LLCC: cùng loại, cấp gần nhất.
 */
function itemIcons(folder, name) {
  const id = Number(name);
  const [, tier, slot] = /^100([1-8])([0-5])[1-5]$/.exec(name) ?? [];
  const old = /^10([0-5])(\d\d)$/.exec(name);
  const file = (other) => `${folder}/${other}.png`;
  if (tier) return nearest(digits(1, 5).map((color) => Number(`100${tier}${slot}${color}`)), id).map(file);
  if (old) {
    const near = NEW_TIER[Math.min(Number(old[2]), NEW_TIER.length) - 1] ?? 1;
    return nearest(digits(1, 8), near).flatMap((t) => [3, 4, 5, 1].map((color) => file(`100${t}${old[1]}${color}`)));
  }
  if (/^30[0-5]\d\d$/.test(name) || /^16\d{4}$/.test(name)) {
    const first = Math.floor(id / 100) * 100;
    return nearest(digits(first, first + 11), id).map(file);
  }
  return [];
}

/** Ba hình nhân vật chính cùng giới tính (1-3-5 nam, 2-4-6 nữ) là một người. */
const portraits = (folder, hero, file) => [2, 4].map((step) => `${folder}/${((Number(hero) - 1 + step) % 6) + 1}/${file}`);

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
    const icon = SKILL_ICON.exec(req.path);
    const item = ITEM_ICON.exec(req.path);
    const portrait = HERO_PORTRAIT.exec(req.path);
    const candidates = (icon && skillIcons(...icon.slice(1))) ?? (item && itemIcons(...item.slice(1))) ?? (portrait && portraits(...portrait.slice(1))) ?? [];
    const found = candidates.find((file) => existsSync(path.join(gameFilesDir, file)));
    return found ? res.sendFile(found, { root: gameFilesDir }) : next();
  };
}
