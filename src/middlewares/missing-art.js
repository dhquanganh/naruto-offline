import { existsSync } from 'node:fs';
import path from 'node:path';

const SKILL_ICON = /^(\/[\w-]+\/Resource\/icon\/skill)\/(\d{1,7})\.png$/;
const HERO_PORTRAIT = /^(\/[\w-]+\/Resource\/creature)\/([1-6])\/(99\d{3}\.swf)$/;

/** Các cấp của một kỹ năng có mã liền nhau theo nhóm 10. Trả về những file dùng thay được, gần nhất đứng trước. */
function skillIcons(folder, name) {
  const id = Number(name);
  const first = id - ((id - 1) % 10);
  return Array.from({ length: 10 }, (_, i) => first + i)
    .sort((a, b) => Math.abs(a - id) - Math.abs(b - id))
    .map((other) => `${folder}/${other}.png`);
}

/** Ba hình nhân vật chính cùng giới tính (1-3-5 nam, 2-4-6 nữ) là một người. */
const portraits = (folder, hero, file) => [2, 4].map((step) => `${folder}/${((Number(hero) - 1 + step) % 6) + 1}/${file}`);

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên hay thiếu icon của các cấp kỹ năng cao và chân dung
 * của hệ phái chưa chơi. Đứng sau phần file tĩnh: thiếu hình nào thì trả hình gần giống nhất.
 */
export function missingArt(gameFilesDir) {
  return (req, res, next) => {
    if (req.method !== 'GET') return next();
    const icon = SKILL_ICON.exec(req.path);
    const portrait = !icon && HERO_PORTRAIT.exec(req.path);
    const candidates = icon ? skillIcons(...icon.slice(1)) : portrait ? portraits(...portrait.slice(1)) : [];
    const found = candidates.find((file) => existsSync(path.join(gameFilesDir, file)));
    return found ? res.sendFile(found, { root: gameFilesDir }) : next();
  };
}
