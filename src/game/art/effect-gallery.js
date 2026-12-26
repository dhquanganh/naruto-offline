import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { plainName } from '../text.js';
import { isMedal } from './insignia-art.js';
import { imageUri, readImages } from './portraits.js';

/*
 * Những hiệu ứng có sẵn trong bộ file game để gắn cho buff tự tạo: Resource/effects/buff/<mã>/<mã>.swf. Client đặt theo mã: tới 10000 ở trên tên, tới 20000 giữa
 * người, tới 30000 dưới chân, 30001-40000 là huy chương cạnh tên.
 */
export const GROUPS = { title: 'Danh hiệu trên đầu', medal: 'Huy chương cạnh tên', aura: 'Hào quang quanh người' };
const ORDER = Object.keys(GROUPS);

/** Hiệu ứng vốn của các trạng thái trong trận, bảng của game không có tên riêng. Hình trùng nhau thì chỉ ghi một mã. */
const AURAS = {
  10: 'Sao quay', 11: 'Ngủ gật', 17: 'Thú đỏ trên vòng sáng', 18: 'Cấm nói', 10_002: 'Đầu hổ', 10_003: 'Khói độc tím', 10_004: 'Đốm sáng xanh', 10_005: 'Cầu đỏ Susanoo',
  10_100: 'Chữ Crit', 10_101: 'Chữ Tenacity', 10_102: 'Chữ Block', 10_103: 'Chữ Strike', 10_104: 'Chữ Blast', 10_105: 'Chữ Dodge', 10_106: 'Con mắt', 10_108: 'Khiên vàng',
  20_001: 'Dây gai', 20_110: 'Mũi tên xanh', 20_112: 'Huy hiệu mãnh thú',
};
const MOST_FRAMES = 10;
const LOOP = 1.2; // giây

/** Các khung hình chồng lên nhau, lần lượt hiện từng cái. */
function animate(frames) {
  const { width, height } = frames[0];
  const size = `width="${width}" height="${height}"`;
  const share = 1 / frames.length;
  const pictures = frames.map((frame, i) => {
    const image = `<image ${size} href="${imageUri(frame)}"${frame.alpha ? ` mask="url(#m${i})"` : ''}/>`;
    const mask = frame.alpha ? `<mask id="m${i}"><image ${size} href="data:image/png;base64,${frame.alpha.toString('base64')}"/></mask>` : '';
    if (frames.length === 1) return mask + image;
    const blink = `<animate attributeName="visibility" values="visible;hidden" keyTimes="0;${share.toFixed(4)}" calcMode="discrete" dur="${LOOP}s" begin="${(i * share * LOOP - LOOP).toFixed(3)}s" repeatCount="indefinite"/>`;
    return `${mask}<g visibility="hidden">${blink}${image}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${width} ${height}">${pictures.join('')}</svg>`;
}

/** Chọn khung hình trong một file: những ảnh cùng cỡ hay gặp nhất, không có thì ảnh to nhất. */
export function framesOf(images) {
  const bySize = Object.values(Object.groupBy(images, (i) => `${i.width}x${i.height}`));
  const area = ([{ width, height }]) => width * height;
  const [best] = bySize.sort((a, b) => b.length - a.length || area(b) - area(a));
  const step = Math.max(1, best.length / MOST_FRAMES);
  return Array.from({ length: Math.min(best.length, MOST_FRAMES) }, (_, i) => best[Math.floor(i * step)]);
}

export class EffectGallery {
  #known = null;
  #previews = new Map();

  constructor(resourceDir, data) {
    this.dir = path.join(resourceDir, 'effects/buff');
    this.data = data;
  }

  #file = (id) => path.join(this.dir, String(id), `${id}.swf`);

  /** [{ id, name, group }], chỉ những cái máy này có file. */
  get list() {
    if (!this.#known) {
      const names = new Map(Object.entries(AURAS).map(([id, name]) => [Number(id), name]));
      for (const { effect, name, custom } of this.data.boosts.values()) {
        if (effect > 0 && !custom && !names.has(effect)) names.set(effect, plainName(name).replace(/\s*\((VIP|Tạm thời)\)\s*$/i, ''));
      }
      this.#known = [...names].filter(([id]) => existsSync(this.#file(id)))
        .map(([id, name]) => ({ id, name, group: id in AURAS ? 'aura' : isMedal(id) ? 'medal' : 'title' }))
        .sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.id - b.id);
    }
    return this.#known;
  }

  has = (id) => this.list.some((e) => e.id === id);

  /** Ảnh động SVG để xem trước, null nếu hiệu ứng vẽ bằng nét chứ không có ảnh nào trong file. */
  preview(id) {
    if (!this.has(id)) return null;
    if (!this.#previews.has(id)) {
      let svg = null;
      try {
        const images = readImages(readFileSync(this.#file(id)));
        if (images.length) svg = animate(framesOf(images));
      } catch {
        /* file hỏng thì coi như không có ảnh */
      }
      this.#previews.set(id, svg);
    }
    return this.#previews.get(id);
  }
}
