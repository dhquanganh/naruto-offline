import { TAG, buildSwf, parseSwf } from './swf.js';

/** Cờ "vẽ bằng phông nhúng trong file" ở byte thứ hai của phần cờ trong DefineEditText. */
const EMBEDDED_FONT = 0x01;

/** Số byte của một khung RECT bắt đầu ở vị trí o. */
const rectBytes = (body, o) => Math.ceil((5 + 4 * (body[o] >> 3)) / 8);

/**
 * Giao diện chính của game có một lỗi vốn sẵn: ô cấp độ trên bảng của người chơi khác vẽ bằng một phông nhúng chỉ có hai chữ số 1 và 9, nên cấp 120 hiện ra
 * "1". Cho mọi ô chữ dùng phông của máy, như ô cấp độ của chính mình.
 */
export function fixMainInterface(file) {
  const swf = parseSwf(file);
  const tags = swf.tags.map((tag) => {
    if (tag.code !== TAG.EDIT_TEXT) return tag;
    const flags = 2 + rectBytes(tag.body, 2) + 1;
    if (!(tag.body[flags] & EMBEDDED_FONT)) return tag;
    const body = Buffer.from(tag.body);
    body[flags] &= ~EMBEDDED_FONT;
    return { ...tag, body };
  });
  return buildSwf({ ...swf, tags });
}
