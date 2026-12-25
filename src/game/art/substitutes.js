import { deflateSync, inflateSync } from 'node:zlib';

/*
 * Người chơi chỉ có những hình mà launcher từng tải về. Các hàm ở đây trả về tên những hình dùng thay được, gần giống nhất đứng trước.
 */
const digits = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const nearest = (ids, id) => ids.sort((a, b) => Math.abs(a - id) - Math.abs(b - id));
/** Đồ cũ đánh số theo 10 bậc, bộ mới có 8 bậc. */
const NEW_TIER = [1, 2, 4, 4, 5, 6, 6, 7, 7, 8];

/** Tăng công, thủ thể thuật, thủ ảo thuật, giảm sát thương. */
const SAME_KIND = { 2003: [2013], 2023: [2033], 2043: [2053], 19001: [19_002] };

/** Các cấp của một kỹ năng có mã liền nhau theo nhóm 10. */
export function skillIcons(id) {
  const first = id - ((id - 1) % 10);
  return nearest(digits(first, first + 9), id);
}

/** Năm cấp của một kỹ năng linh thú có mã hình liền nhau. */
export function petSkillIcons(icon) {
  const first = icon - ((icon - 1) % 5);
  return nearest(digits(first, first + 4), icon);
}

/** Kỹ năng linh thú không còn hình ở cấp nào thì vẽ theo chỉ số nó cộng: mã chỉ số -> hình trong src/public/icons. */
export const PET_SKILL_DRAWINGS = {
  1: 'speed', 3: 'heart', 7: 'fist', 9: 'swirl', 11: 'eye', 13: 'swords', 15: 'shield', 17: 'shield', 19: 'shield', 21: 'shield', 23: 'impact', 25: 'rock', 27: 'skull',
  29: 'butterfly', 31: 'target', 33: 'bricks', 35: 'bow', 45: 'swords', 47: 'shield', 1101: 'chains', 1103: 'dove', 1105: 'mute', 1107: 'bell', 1111: 'sparkles', 1123: 'blood',
};

/**
 * Icon trang bị có ba kiểu đánh số:
 *   100TSC  bậc T, ô S, màu C       -> cùng món nhưng màu khác
 *   10SNN   đồ cũ, ô S, bậc NN      -> món cùng ô, bậc gần nhất
 *   30SNN   mảnh trang bị           -> mảnh cùng ô
 * Ngọc 16LLCC: cùng loại, cấp gần nhất.
 * Icon buff 2106SL: huyết kế, kỹ năng S, cấp L. Vài icon tăng chỉ số thì dùng icon của chỉ số họ hàng.
 */
export function itemIcons(id) {
  const name = String(id);
  if (SAME_KIND[id]) return SAME_KIND[id];
  if (id > 210_600 && id <= 210_680) return skillIcons(id);
  const [, tier, slot] = /^100([1-8])([0-5])[1-5]$/.exec(name) ?? [];
  const old = /^10([0-5])(\d\d)$/.exec(name);
  if (tier) return nearest(digits(1, 5).map((color) => Number(`100${tier}${slot}${color}`)), id);
  if (old) {
    const near = NEW_TIER[Math.min(Number(old[2]), NEW_TIER.length) - 1] ?? 1;
    return nearest(digits(1, 8), near).flatMap((t) => [3, 4, 5, 1].map((color) => Number(`100${t}${old[1]}${color}`)));
  }
  if (/^30[0-5]\d\d$/.test(name) || /^16\d{4}$/.test(name)) {
    const first = Math.floor(id / 100) * 100;
    return nearest(digits(first, first + 11), id);
  }
  return [];
}

/** Ba hình nhân vật chính cùng giới tính (1-3-5 nam, 2-4-6 nữ) là một người. */
export const sameHero = (hero) => (hero >= 1 && hero <= 6 ? [2, 4].map((step) => ((hero - 1 + step) % 6) + 1) : []);

const HEADER = 8;
/** Đổi tên một lớp trong file SWF. Hai tên phải dài bằng nhau, nhờ vậy không phải ghi lại độ dài ở đâu cả. */
export function renameClass(file, from, to) {
  if (from.length !== to.length) throw new Error('hai tên lớp phải dài bằng nhau');
  const packed = file.toString('latin1', 0, 3) === 'CWS';
  const body = Buffer.from(packed ? inflateSync(file.subarray(HEADER)) : file.subarray(HEADER));
  for (let at = body.indexOf(from); at >= 0; at = body.indexOf(from, at + 1)) body.write(to, at, 'latin1');
  return Buffer.concat([file.subarray(0, HEADER), packed ? deflateSync(body) : body]);
}
