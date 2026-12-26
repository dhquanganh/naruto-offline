import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { RGBA, encodePng } from './portraits.js';

/*
 * Thẻ nhẫn giả trong Sách nhẫn giả của Trại chiêu mộ: Resource/ui/dialog/huobanzhaomu/card/<mã nhẫn giả>.png. Người nào không có ảnh thẻ thì dựng từ ảnh nửa
 * người trong hội thoại, đặt vào khung của một thẻ cùng hạng.
 */
const EDGE = 6; // bề dày khung
const TOP = [214, 226, 205]; // nền sau lưng, từ trên xuống
const BOTTOM = [222, 212, 170];
const FADE = [0.68, 0.8]; // từ khoảng này của chiều cao thì hiện dần phần đáy của thẻ mẫu, có chữ ghi hạng

/** Đọc PNG 8 bit RGBA không đan dòng, dạng của mọi ảnh thẻ trong game. */
export function decodePng(file) {
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  if (file[24] !== 8 || file[25] !== RGBA || file[28]) throw new Error('không phải PNG 8 bit RGBA');
  const parts = [];
  for (let o = 8; o + 8 <= file.length;) {
    const size = file.readUInt32BE(o);
    if (file.toString('latin1', o + 4, o + 8) === 'IDAT') parts.push(file.subarray(o + 8, o + 8 + size));
    o += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const rgba = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? rgba[y * stride + x - 4] : 0;
      const up = y ? rgba[(y - 1) * stride + x] : 0;
      const corner = x >= 4 && y ? rgba[(y - 1) * stride + x - 4] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const near = a <= b && a <= c ? left : b <= c ? up : corner;
      rgba[y * stride + x] = raw[y * (stride + 1) + 1 + x] + [0, left, up, (left + up) >> 1, near][filter];
    }
  }
  return { width, height, rgba };
}

/** frame: thẻ mẫu; bust: ảnh nửa người; keepsRank: đáy của thẻ mẫu có đúng chữ ghi hạng không. */
export function buildCard(frame, bust, keepsRank) {
  const { width, height } = frame;
  const out = Buffer.from(frame.rgba);
  const scale = Math.max((width - 2 * EDGE) / bust.width, (height * FADE[1]) / bust.height); // phủ kín phần trên
  const left = (bust.width - (width - 2 * EDGE) / scale) / 2;
  for (let y = EDGE; y < height - EDGE; y += 1) {
    const down = y / height;
    const shown = keepsRank ? Math.min(1, Math.max(0, (down - FADE[0]) / (FADE[1] - FADE[0]))) : 0;
    for (let x = EDGE; x < width - EDGE; x += 1) {
      const at = (y * width + x) * 4;
      const [sx, sy] = [Math.floor(left + (x - EDGE) / scale), Math.floor((y - EDGE) / scale)];
      const from = (sy * bust.width + sx) * 4;
      const solid = sy < bust.height && sx >= 0 && sx < bust.width ? bust.rgba[from + 3] / 255 : 0;
      for (let c = 0; c < 3; c += 1) {
        const back = TOP[c] + (BOTTOM[c] - TOP[c]) * down;
        const person = back + ((solid ? bust.rgba[from + c] : back) - back) * solid;
        out[at + c] = Math.round(person + (frame.rgba[at + c] - person) * shown);
      }
      out[at + 3] = 255;
    }
  }
  return encodePng(width, height, RGBA, out);
}

export class RecruitCards {
  #cache = new Map();

  /** samples: những người có thể lấy thẻ làm mẫu, theo thứ tự ưu tiên. */
  constructor(resourceDir, { data, portraits, samples }) {
    Object.assign(this, { data, portraits, samples });
    this.dir = path.join(resourceDir, 'ui/dialog/huobanzhaomu/card');
  }

  /** Ảnh PNG của một người không có thẻ, null nếu máy này không đủ hình để dựng. */
  get(id) {
    if (!this.#cache.has(id)) this.#cache.set(id, this.#build(id));
    return this.#cache.get(id);
  }

  #frame(rank) {
    const sameRank = this.samples.filter((id) => this.data.ninjas.get(id)?.rank === rank);
    for (const id of [...sameRank, ...this.samples]) {
      try {
        return { frame: decodePng(readFileSync(path.join(this.dir, `${id}.png`))), keepsRank: sameRank.includes(id) };
      } catch {
        /* máy này không có thẻ đó thì thử thẻ khác */
      }
    }
    return null;
  }

  #build(id) {
    const ninja = this.data.ninjas.get(id);
    const bust = ninja && this.portraits.pixels(ninja.appr);
    const found = bust && this.#frame(ninja.rank);
    return found ? buildCard(found.frame, bust, found.keepsRank) : null;
  }
}
