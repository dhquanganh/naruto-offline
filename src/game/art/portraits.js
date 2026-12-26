import { readFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';
import { sameHero } from './substitutes.js';
import { TAG, buildSwf, parseSwf, symbolsOf } from './swf.js';

/*
 * Chân dung nhân vật nằm trong file SWF, trình duyệt thường không mở được. Mỗi file chỉ chứa một ảnh, ở đây lấy ảnh đó ra
 * thành SVG: ảnh JPEG gốc, cộng thêm phần trong suốt mà JPEG không lưu được.
 */
/** Kích cỡ -> các file dùng được, hợp nhất đứng trước. 99000: đầu 80px, 99004: đầu 52px, 99003: nửa người 250px. */
const FILES = { head: ['99000', '99004', '99003'], bust: ['99003', '99000', '99004'] };

const GRAY = 0;
export const RGBA = 6;
const CHANNELS = { [GRAY]: 1, [RGBA]: 4 };

/** pixels: các dòng nối liền nhau, mỗi kênh một byte. */
export function encodePng(width, height, type, pixels) {
  const stride = width * CHANNELS[type];
  const rows = Buffer.alloc((stride + 1) * height); // byte đầu mỗi dòng là kiểu lọc, 0 là không lọc
  for (let y = 0; y < height; y += 1) pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (name, body) => {
    const data = Buffer.concat([Buffer.from(name, 'latin1'), body]);
    const out = Buffer.alloc(data.length + 8);
    out.writeUInt32BE(body.length, 0);
    data.copy(out, 4);
    out.writeUInt32BE(crc32(data), data.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, type], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Đọc kích thước ở khối SOF của file JPEG. */
export function jpegSize(jpeg) {
  for (let o = 2; o + 9 < jpeg.length;) {
    const marker = jpeg[o + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { width: jpeg.readUInt16BE(o + 7), height: jpeg.readUInt16BE(o + 5) };
    o += 2 + jpeg.readUInt16BE(o + 2);
  }
  throw new Error('không đọc được kích thước ảnh JPEG');
}

const [INDEXED, ARGB32] = [3, 5];
/** Ảnh trong thẻ LOSSLESS2: từng điểm ARGB, hoặc bảng màu RGBA rồi tới số thứ tự màu của từng điểm. Màu đã nhân sẵn với độ trong suốt. */
function losslessPng(body) {
  const [format, width, height] = [body[2], body.readUInt16LE(3), body.readUInt16LE(5)];
  const indexed = format === INDEXED;
  const raw = inflateSync(body.subarray(indexed ? 8 : 7));
  const colors = indexed ? (body[7] + 1) * 4 : 0;
  const stride = Math.ceil(width / 4) * 4; // mỗi dòng số thứ tự được đệm cho chẵn bốn byte
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
    const at = indexed ? raw[colors + y * stride + x] * 4 : i + 1;
    const alpha = raw[indexed ? at + 3 : i];
    for (let c = 0; c < 3; c += 1) rgba[i + c] = alpha ? Math.min(255, Math.round((raw[at + c] * 255) / alpha)) : 0;
    rgba[i + 3] = alpha;
  }
  return { width, height, rgba, png: encodePng(width, height, RGBA, rgba) };
}

const PNG_START = 0x89;
/** Ảnh trong một thẻ: { width, height, jpeg, alpha } hoặc { width, height, png }, null nếu thẻ này không chứa ảnh. */
function imageOf({ code, body }) {
  if (code === TAG.LOSSLESS2 && [INDEXED, ARGB32].includes(body[2])) return losslessPng(body);
  if (code === TAG.JPEG || code === TAG.JPEG2) {
    const picture = body.subarray(2);
    if (picture[0] === PNG_START) return { width: picture.readUInt32BE(16), height: picture.readUInt32BE(20), png: picture };
    return { ...jpegSize(picture), jpeg: picture };
  }
  if (code !== TAG.JPEG3) return null;
  const end = 6 + body.readUInt32LE(2);
  const picture = body.subarray(6, end);
  const { width, height } = jpegSize(picture);
  const opacity = inflateSync(body.subarray(end));
  return { width, height, jpeg: picture, opacity, alpha: encodePng(width, height, GRAY, opacity) };
}

/** Mọi ảnh trong file, theo thứ tự ghi. */
export const readImages = (file) => parseSwf(file).tags.map(imageOf).filter(Boolean);

/** Ảnh đầu tiên trong file. */
function readImage(file) {
  for (const tag of parseSwf(file).tags) {
    const image = imageOf(tag);
    if (image) return image;
  }
  throw new Error('file không có ảnh');
}

const dataUri = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`;
/** Địa chỉ data: của một ảnh, chưa kể phần trong suốt của ảnh JPEG. */
export const imageUri = ({ png, jpeg }) => (png ? dataUri('png', png) : dataUri('jpeg', jpeg));

function toSvg({ width, height, jpeg, alpha, png }) {
  const size = `width="${width}" height="${height}"`;
  const image = (uri, extra = '') => `<image ${size} href="${uri}"${extra}/>`;
  const mask = alpha ? `<mask id="a">${image(dataUri('png', alpha))}</mask>` : '';
  const picture = png ? image(dataUri('png', png)) : image(dataUri('jpeg', jpeg), alpha ? ' mask="url(#a)"' : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${width} ${height}">${mask}${picture}</svg>`;
}

const ICON = 40; // cỡ icon vật phẩm của client; túi đồ không tự co hình to hơn
const EDGE = 0x20;

/** Thu nhỏ thành icon vuông có viền tối như các thẻ của game: mỗi điểm là trung bình của vùng nó phủ lên. */
function toIcon({ width, height, data }) {
  const side = Math.min(width, height);
  const left = (width - side) / 2;
  const step = side / ICON;
  const out = Buffer.alloc(ICON * ICON * CHANNELS[RGBA]);
  for (let y = 0; y < ICON; y += 1) {
    for (let x = 0; x < ICON; x += 1) {
      const sum = [0, 0, 0];
      let area = 0;
      for (let sy = Math.floor(y * step); sy < Math.min(height, Math.ceil((y + 1) * step)); sy += 1) {
        const tall = Math.min(sy + 1, (y + 1) * step) - Math.max(sy, y * step);
        for (let sx = Math.floor(left + x * step); sx < Math.min(width, Math.ceil(left + (x + 1) * step)); sx += 1) {
          const part = tall * (Math.min(sx + 1, left + (x + 1) * step) - Math.max(sx, left + x * step));
          const at = (sy * width + sx) * 4;
          for (let c = 0; c < 3; c += 1) sum[c] += data[at + c] * part;
          area += part;
        }
      }
      const edge = x === 0 || y === 0 || x === ICON - 1 || y === ICON - 1;
      out.set([...sum.map((v) => (edge ? EDGE : Math.round(v / area))), 255], (y * ICON + x) * 4);
    }
  }
  return encodePng(ICON, ICON, RGBA, out);
}

// ---- NPC chỉ có hình trên bản đồ ----

const BUST = 250; // cỡ ảnh nửa người trong hội thoại
const BUST_SHARE = 0.75; // lấy chừng này chiều cao của dáng đứng, tính từ đầu
const BUST_MODEL = 20_001; // mượn khung file của Hokage Đệ Tam
const FACING_US = ['c01401.png', 'c01301.png']; // dáng nhìn thẳng, rồi dáng nhìn chếch

/** Dáng đứng nhìn về phía người xem: { width, height, data, opacity }, màu RGBA và độ đục từng điểm. */
function frontOf(sheet) {
  const { tags } = parseSwf(sheet);
  const symbols = symbolsOf(tags);
  const images = tags.filter((t) => t.code === TAG.JPEG3);
  const { body } = FACING_US.map((name) => images.find((t) => t.body.readUInt16LE(0) === symbols.get(name))).find(Boolean) ?? images[0];
  const end = 6 + body.readUInt32LE(2);
  return { ...jpeg.decode(body.subarray(6, end), { useTArray: true }), opacity: inflateSync(body.subarray(end)) };
}

/** Phóng phần thân trên thành ảnh nửa người. model: một file 99003.swf bất kỳ để mượn khung; sheet: 01.swf của nhân vật. */
export function buildBust(model, sheet) {
  const { width, height, data, opacity } = frontOf(sheet);
  let [left, right, top, bottom] = [width, -1, height, -1];
  for (let i = 0; i < opacity.length; i += 1) {
    if (opacity[i] < 0x80) continue; // bỏ qua bóng đổ dưới chân
    const [x, y] = [i % width, Math.floor(i / width)];
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  }
  const side = Math.max(right - left + 1, (bottom - top + 1) * BUST_SHARE);
  const startX = (left + right + 1 - side) / 2;
  /** Một điểm nằm giữa bốn điểm ảnh gốc: trộn theo khoảng cách. Màu nhân sẵn với độ đục, đúng kiểu thẻ LOSSLESS2 cần. */
  const sample = (x, y) => {
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const sum = [0, 0, 0, 0];
    for (const [px, py, part] of [[x0, y0, (x0 + 1 - x) * (y0 + 1 - y)], [x0 + 1, y0, (x - x0) * (y0 + 1 - y)], [x0, y0 + 1, (x0 + 1 - x) * (y - y0)], [x0 + 1, y0 + 1, (x - x0) * (y - y0)]]) {
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const at = py * width + px;
      const alpha = opacity[at] * part;
      sum[0] += alpha;
      for (let c = 0; c < 3; c += 1) sum[c + 1] += (data[at * 4 + c] * alpha) / 255;
    }
    return sum;
  };
  const pixels = Buffer.alloc(BUST * BUST * 4);
  for (let y = 0; y < BUST; y += 1) for (let x = 0; x < BUST; x += 1) pixels.set(sample(startX + ((x + 0.5) * side) / BUST - 0.5, top + ((y + 0.5) * side) / BUST - 0.5).map(Math.round), (y * BUST + x) * 4);

  const swf = parseSwf(model);
  const tags = swf.tags.map((tag) => {
    if (tag.code !== TAG.JPEG3 && tag.code !== TAG.LOSSLESS2) return tag;
    const head = Buffer.alloc(7);
    tag.body.copy(head, 0, 0, 2); // giữ mã của ảnh cũ
    head[2] = ARGB32;
    head.writeUInt16LE(BUST, 3);
    head.writeUInt16LE(BUST, 5);
    return { code: TAG.LOSSLESS2, body: Buffer.concat([head, deflateSync(pixels)]) };
  });
  return buildSwf({ ...swf, tags });
}

export class Portraits {
  #cache = new Map();

  /** resourceDir: thư mục Resource của game. */
  constructor(resourceDir) {
    this.dir = path.join(resourceDir, 'creature');
  }

  /** appr: mã hình của nhân vật; size: 'head' hoặc 'bust'. Trả về SVG, null nếu máy này không có hình. */
  get(appr, size) {
    const key = `${appr}/${size}`;
    if (!this.#cache.has(key)) this.#cache.set(key, this.#read(appr, size));
    return this.#cache.get(key);
  }

  /** Ảnh đầu nhân vật thu nhỏ thành icon PNG cho client, vì client không đọc được SVG. null nếu máy này không có. */
  icon(appr) {
    const key = `${appr}/icon`;
    if (!this.#cache.has(key)) this.#cache.set(key, this.#icon(appr));
    return this.#cache.get(key);
  }

  /** Ảnh nửa người dựng từ hình trên bản đồ, để ô chân dung trong hội thoại không hiện dấu hỏi. null nếu không dựng được. */
  bustFile(appr) {
    const key = `${appr}/bust.swf`;
    const read = (id, file) => readFileSync(path.join(this.dir, String(id), file));
    if (!this.#cache.has(key)) {
      let built = null;
      try {
        built = buildBust(read(BUST_MODEL, '99003.swf'), read(appr, '01.swf'));
      } catch {
        /* thiếu hình bản đồ thì thôi */
      }
      this.#cache.set(key, built);
    }
    return this.#cache.get(key);
  }

  /** Ảnh nửa người dưới dạng điểm ảnh RGBA: { width, height, rgba }, null nếu máy này không có. */
  pixels(appr) {
    const image = this.#image(appr, 'bust');
    if (!image || image.rgba) return image;
    const { data } = jpeg.decode(image.jpeg, { useTArray: true });
    if (image.opacity) for (let i = 0; i < image.opacity.length; i += 1) data[i * 4 + 3] = image.opacity[i];
    return { width: image.width, height: image.height, rgba: data };
  }

  #icon(appr) {
    const image = this.#image(appr, 'head');
    if (!image) return null;
    try {
      return toIcon(image.rgba ? { ...image, data: image.rgba } : jpeg.decode(image.jpeg, { useTArray: true }));
    } catch {
      return null; // ảnh hỏng
    }
  }

  #read(appr, size) {
    const image = this.#image(appr, size);
    return image && toSvg(image);
  }

  #image(appr, size) {
    for (const file of FILES[size]) {
      for (const id of [appr, ...sameHero(appr)]) {
        try {
          return readImage(readFileSync(path.join(this.dir, String(id), `${file}.swf`)));
        } catch {
          /* thiếu file hoặc file hỏng thì thử file khác */
        }
      }
    }
    return null;
  }
}
