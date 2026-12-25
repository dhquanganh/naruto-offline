import { readFileSync, readdirSync } from 'node:fs';
import { HttpError } from '../utils/http-error.js';

/* Hình do người quản lý chọn cho buff và vật phẩm: { icon } là hình có sẵn của game, { drawing } là hình vẽ sẵn của server, { png } là ảnh tải lên (base64). */

const DRAWN = new URL('../public/icons/', import.meta.url);
/** Hình vẽ sẵn của server, trừ những hình mang mã số của một món cụ thể. */
export const drawings = () => readdirSync(DRAWN).map((f) => f.replace(/\.png$/, '')).filter((name) => !/^\d+$/.test(name)).sort();

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WIDEST = 128;
/** Ảnh tải lên phải là PNG nhỏ thật, vì client Flash và trình duyệt đều đọc nó. */
function isPng(file) {
  if (!file.subarray(0, PNG.length).equals(PNG) || file.length < 33 || file.toString('latin1', 12, 16) !== 'IHDR') return false;
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  return width > 0 && height > 0 && width <= WIDEST && height <= WIDEST;
}

/** Mã icon của ảnh thêm cho vật phẩm, xem item-pictures.js. Mỗi lần đổi là một mã mới, vì client nhớ hình theo mã. */
export const FIRST_PICTURE = 890_001;

const refuse = (message) => { throw new HttpError(400, 'BAD_PICTURE', message); };
export function checkPicture(picture) {
  if (picture.png && !isPng(Buffer.from(picture.png, 'base64'))) refuse(`Ảnh phải là PNG, mỗi cạnh tối đa ${WIDEST} điểm ảnh`);
  if (picture.icon >= FIRST_PICTURE) refuse('Ảnh này được tải lên riêng cho một món khác, hãy tải nó lên lại');
  if (picture.drawing && !drawings().includes(picture.drawing)) refuse('Không có hình vẽ này');
  return picture;
}

/** Nội dung file ảnh, null nếu dùng hình có sẵn của game. */
export function pictureFile(picture) {
  if (picture?.png) return Buffer.from(picture.png, 'base64');
  return picture?.drawing ? readFileSync(new URL(`${picture.drawing}.png`, DRAWN)) : null;
}
