import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ITEM } from '../data/tables.js';
import { RGBA, decodePng, encodePng } from './png.js';

/*
 * Icon trang bị của năm phẩm: cùng một hình vẽ, chỉ khác tấm nền phía sau (xám, xanh lá, xanh dương, tím, vàng), và tấm nền giống hệt nhau ở mọi món.
 * Có hai phẩm bất kỳ của một món thì tính ra được chỗ nào là hình, chỗ nào là nền, nên phẩm nào thiếu file cũng dựng lại được trên đúng nền của nó.
 */
const TIERS = [1, 2, 3, 4, 5];
const [GRAY_TIER, BLUE_TIER] = [1, 3]; // hai phẩm mà gần như món nào cũng có hình, dùng để tìm nền
const SAMPLES = 5; // số món lộ nền rõ nhất được lấy ở mỗi điểm
const FEWEST = 8; // ít món hơn thì không đoán được nền
const BARE = 0.5; // điểm nào món nào cũng che quá mức này thì coi như không thấy nền
const MISMATCH = 14; // hai file lệch hơn mức này thì không phải cùng một hình vẽ
const [FAINT, CLEAR] = [26, 80]; // chỉ có một file: khác nền tới mức nào thì là hình
const BLACK = [0, 0, 0];

const clamp = (v, most = 1) => Math.min(most, Math.max(0, v));
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const at = (image, i) => [image.rgba[i * 4], image.rgba[i * 4 + 1], image.rgba[i * 4 + 2]];
const apart = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Nền ở điểm này lộ ra bao nhiêu, từ 0 (hình che hết) tới 1. a, b: màu của món ở hai phẩm; from, to: màu hai nền. */
function bareness(a, b, from, to) {
  const span = minus(from, to);
  return clamp(dot(minus(a, b), span) / Math.max(1, dot(span, span)));
}

/** Tô những điểm chưa biết (null) bằng màu lan dần từ các điểm bên cạnh. */
function spread(colors, width) {
  const known = [...colors];
  while (known.includes(null)) {
    const now = [...known];
    let changed = false;
    now.forEach((color, i) => {
      if (color) return;
      const near = [i % width ? now[i - 1] : null, (i + 1) % width ? now[i + 1] : null, now[i - width], now[i + width]].filter(Boolean);
      if (!near.length) return;
      known[i] = [0, 1, 2].map((c) => near.reduce((sum, n) => sum + n[c], 0) / near.length);
      changed = true;
    });
    if (!changed) return known.map((c) => c ?? BLACK);
  }
  return known;
}

/** Tìm tấm nền của từng phẩm. gears: danh sách Map: phẩm -> ảnh. Trả về Map: phẩm -> màu từng điểm; phẩm nào không đủ hình thì không có. */
function findBackdrops(gears) {
  const backdrops = new Map();
  const pairs = gears.filter((g) => g.has(GRAY_TIER) && g.has(BLUE_TIER));
  if (pairs.length < FEWEST) return backdrops;
  const { width, height } = pairs[0].get(GRAY_TIER);
  const points = Array.from({ length: width * height }, (_, i) => i);
  // Chỗ nào không bị hình che thì hai phẩm của một món khác nhau nhiều nhất.
  const barest = points.map((i) => pairs.map((g) => [at(g.get(GRAY_TIER), i), at(g.get(BLUE_TIER), i)]).map(([a, b]) => [apart(a, b), a, b]).sort((x, y) => y[0] - x[0]).slice(0, SAMPLES));
  const usual = median(barest.map(([[gap]]) => gap));
  for (const [tier, k] of [[GRAY_TIER, 1], [BLUE_TIER, 2]]) {
    backdrops.set(tier, spread(barest.map((list) => (list[0][0] < usual * BARE ? null : [0, 1, 2].map((c) => median(list.map((s) => s[k][c]))))), width));
  }
  const [gray, blue] = [backdrops.get(GRAY_TIER), backdrops.get(BLUE_TIER)];
  const bare = new Map(pairs.map((g) => [g, points.map((i) => bareness(at(g.get(GRAY_TIER), i), at(g.get(BLUE_TIER), i), gray[i], blue[i]))]));
  for (const tier of TIERS.filter((t) => !backdrops.has(t))) {
    const own = pairs.filter((g) => g.has(tier));
    if (!own.length) continue;
    backdrops.set(tier, spread(points.map((i) => {
      const seen = own.map((g) => [bare.get(g)[i], g]).filter(([share]) => share > BARE).sort((x, y) => y[0] - x[0]).slice(0, 3);
      if (!seen.length) return null;
      const colors = seen.map(([share, g]) => [0, 1, 2].map((c) => gray[i][c] + (at(g.get(tier), i)[c] - at(g.get(GRAY_TIER), i)[c]) / share));
      return [0, 1, 2].map((c) => clamp(median(colors.map((color) => color[c])), 255));
    }), width));
  }
  return backdrops;
}

/** Chỗ lộ nền của một món tính từ hai phẩm, và hai file lệch nhau bao nhiêu so với giả thiết "chỉ khác nền". */
function compare(gear, backdrops, a, b) {
  const [one, two, from, to] = [gear.get(a), gear.get(b), backdrops.get(a), backdrops.get(b)];
  let off = 0;
  const bare = from.map((_, i) => {
    const gap = minus(at(one, i), at(two, i));
    const share = bareness(at(one, i), at(two, i), from[i], to[i]);
    off += apart(gap, minus(from[i], to[i]).map((v) => v * share));
    return share;
  });
  return { base: a, bare, off: off / from.length };
}

/** Dựng một phẩm của món này. gear: Map: phẩm -> ảnh đang có. Trả về ảnh RGBA, null nếu không đủ hình. */
function buildGear(gear, tier, backdrops) {
  const have = TIERS.filter((t) => t !== tier && gear.has(t) && backdrops.has(t));
  const back = backdrops.get(tier);
  if (!back || !have.length) return null;
  const pairs = have.flatMap((a, i) => have.slice(i + 1).map((b) => compare(gear, backdrops, a, b))).sort((x, y) => x.off - y.off);
  let best = pairs[0]?.off < MISMATCH ? pairs[0] : null;
  if (!best) {
    const [base] = have;
    best = { base, bare: backdrops.get(base).map((color, i) => 1 - clamp((apart(at(gear.get(base), i), color) - FAINT) / (CLEAR - FAINT))) };
  }
  const source = gear.get(best.base);
  const old = backdrops.get(best.base);
  const rgba = Buffer.from(source.rgba);
  for (let i = 0; i < back.length; i += 1) for (let c = 0; c < 3; c += 1) rgba[i * 4 + c] = Math.round(clamp(source.rgba[i * 4 + c] + best.bare[i] * (back[i][c] - old[i][c]), 255));
  return { width: source.width, height: source.height, rgba };
}

/** Icon của những trang bị thiếu file, dựng từ các phẩm khác của cùng món. Đọc và tính khi có người hỏi lần đầu. */
export class GearIcons {
  #gears = null;
  #backdrops = null;
  #built = new Map();

  /** dir: thư mục icon của game; items: bảng vật phẩm. */
  constructor(dir, items) {
    this.dir = dir;
    this.families = Map.groupBy([...items.values()].filter((i) => i.type === ITEM.EQUIP && TIERS.includes(i.tier)), (i) => `${i.useLevel}/${i.slot}`);
    this.places = new Map([...this.families].flatMap(([key, list]) => list.map((i) => [i.icon, { key, tier: i.tier }])));
  }

  #read(icon) {
    const file = path.join(this.dir, `${icon}.png`);
    try {
      return existsSync(file) ? decodePng(readFileSync(file)) : null;
    } catch {
      return null; // file hỏng thì coi như không có
    }
  }

  #load() {
    const all = new Map([...this.families].map(([key, list]) => [key, new Map(list.map((i) => [i.tier, this.#read(i.icon)]).filter(([, image]) => image))]));
    const sizes = Map.groupBy([...all.values()].flatMap((g) => [...g.values()]), (image) => `${image.width}x${image.height}`);
    const usual = [...sizes].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
    for (const gear of all.values()) for (const [tier, image] of gear) if (`${image.width}x${image.height}` !== usual) gear.delete(tier);
    this.#gears = all;
    this.#backdrops = findBackdrops([...all.values()]);
  }

  /** Có dựng được icon này không, mà chưa cần dựng. */
  canBuild(icon) {
    const place = this.places.get(icon);
    if (!place) return false;
    if (!this.#gears) this.#load();
    return this.#backdrops.has(place.tier) && [...this.#gears.get(place.key).keys()].some((tier) => tier !== place.tier && this.#backdrops.has(tier));
  }

  /** Ảnh PNG, null nếu mã này không phải trang bị theo phẩm hoặc máy này không đủ hình để dựng. */
  get(icon) {
    const place = this.places.get(icon);
    if (!place) return null;
    if (!this.#built.has(icon)) {
      if (!this.#gears) this.#load();
      const image = buildGear(this.#gears.get(place.key), place.tier, this.#backdrops);
      this.#built.set(icon, image && encodePng(image.width, image.height, RGBA, image.rgba));
    }
    return this.#built.get(icon);
  }
}
