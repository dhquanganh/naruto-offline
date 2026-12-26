import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RGBA, decodePng, encodePng } from './png.js';

/*
 * Thẻ nhẫn giả trong Sách nhẫn giả của Trại chiêu mộ: Resource/ui/dialog/huobanzhaomu/card/<mã nhẫn giả>.png. Người nào không có ảnh thẻ thì dựng từ ảnh nửa
 * người trong hội thoại, đặt vào khung của một thẻ cùng hạng.
 */
const EDGE = 6; // bề dày khung
const TOP = [214, 226, 205]; // nền sau lưng, từ trên xuống
const BOTTOM = [222, 212, 170];
const FADE = [0.68, 0.8]; // từ khoảng này của chiều cao thì hiện dần phần đáy của thẻ mẫu, có chữ ghi hạng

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
