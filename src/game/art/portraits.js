import { readFileSync } from 'node:fs';
import path from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';
import { sameHero } from './substitutes.js';
import { TAG, parseSwf } from './swf.js';

/*
 * Chân dung nhân vật nằm trong file SWF, trình duyệt thường không mở được. Mỗi file chỉ chứa một ảnh, ở đây lấy ảnh đó ra
 * thành SVG: ảnh JPEG gốc, cộng thêm phần trong suốt mà JPEG không lưu được.
 */
/** Kích cỡ -> các file dùng được, hợp nhất đứng trước. 99000: đầu 80px, 99004: đầu 52px, 99003: nửa người 250px. */
const FILES = { head: ['99000', '99004', '99003'], bust: ['99003', '99000', '99004'] };

const GRAY = 0;
const RGBA = 6;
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

/** Ảnh trong thẻ LOSSLESS2: ARGB, màu đã nhân sẵn với độ trong suốt. */
function losslessPng(body) {
  const [width, height] = [body.readUInt16LE(3), body.readUInt16LE(5)];
  const argb = inflateSync(body.subarray(7));
  const rgba = Buffer.alloc(argb.length);
  for (let i = 0; i < argb.length; i += 4) {
    const alpha = argb[i];
    for (let c = 0; c < 3; c += 1) rgba[i + c] = alpha ? Math.min(255, Math.round((argb[i + 1 + c] * 255) / alpha)) : 0;
    rgba[i + 3] = alpha;
  }
  return { width, height, rgba, png: encodePng(width, height, RGBA, rgba) };
}

const ARGB32 = 5;
/** Ảnh đầu tiên trong file: { width, height, jpeg, alpha } hoặc { width, height, png }. */
function readImage(file) {
  for (const { code, body } of parseSwf(file).tags) {
    if (code === TAG.LOSSLESS2 && body[2] === ARGB32) return losslessPng(body);
    if (code === TAG.JPEG) return { ...jpegSize(body.subarray(2)), jpeg: body.subarray(2) };
    if (code === TAG.JPEG3) {
      const end = 6 + body.readUInt32LE(2);
      const jpeg = body.subarray(6, end);
      const { width, height } = jpegSize(jpeg);
      return { width, height, jpeg, alpha: encodePng(width, height, GRAY, inflateSync(body.subarray(end))) };
    }
  }
  throw new Error('file không có ảnh');
}

const dataUri = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`;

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
