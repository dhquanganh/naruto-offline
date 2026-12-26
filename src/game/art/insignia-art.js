import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { TAG, bitmapShape, buildSwf, parseSwf } from './swf.js';

/*
 * Hình danh hiệu và huy chương hiện trên đầu nhân vật: Resource/effects/buff/<mã>/<mã>.swf. Client chia hai loại theo mã: 30001-40000 là huy chương
 * (đồng xu cạnh tên), còn lại là danh hiệu (hàng chữ trên đầu).
 */
export const isMedal = (effect) => effect > 30_000 && effect <= 40_000;

const MODEL = 31_201; // Huy hiệu Konoha: mượn khung file này để dựng những huy chương thiếu hình
const CENTER = { x: -82, y: 4 }; // giữa đồng xu trong file mẫu

/** Dựng huy chương tròn từ một icon PNG. model: file .swf của huy chương mẫu. */
export function buildMedal(model, png) {
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const swf = parseSwf(model);
  const tags = swf.tags.map((tag) => {
    if (tag.code === TAG.JPEG3 || tag.code === TAG.LOSSLESS2) return { code: TAG.JPEG2, body: Buffer.concat([tag.body.subarray(0, 2), png]) }; // từ bản 8, thẻ này chứa được cả PNG
    if (tag.code !== TAG.SHAPE) return tag;
    const bitmapId = swf.tags.find((t) => t.code === TAG.JPEG3 || t.code === TAG.LOSSLESS2).body.readUInt16LE(0);
    return bitmapShape(tag.body.readUInt16LE(0), bitmapId, { width, height }, { x: CENTER.x - width / 2, y: CENTER.y - height / 2, round: true });
  });
  return buildSwf({ ...swf, tags });
}

export class InsigniaArt {
  #known = new Map();

  constructor(resourceDir) {
    this.dir = path.join(resourceDir, 'effects/buff');
  }

  #file = (effect) => path.join(this.dir, String(effect), `${effect}.swf`);
  #has(effect) {
    if (!this.#known.has(effect)) this.#known.set(effect, existsSync(this.#file(effect)));
    return this.#known.get(effect);
  }

  /** Có hình để hiện không. Danh hiệu là hàng chữ vẽ sẵn nên thiếu file thì chịu, huy chương thì dựng được từ icon. */
  canShow = (effect) => effect > 0 && (this.#has(effect) || (isMedal(effect) && this.#has(MODEL)));

  /** Huy chương dựng từ icon, null nếu máy này thiếu file mẫu. */
  medal = (png) => (this.#has(MODEL) ? buildMedal(readFileSync(this.#file(MODEL)), png) : null);
}
