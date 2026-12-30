import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const CELL = 50; // mỗi ô đi được rộng 50px, mỗi ảnh nền 200px

export const toCell = (x, y) => [Math.floor(x / CELL), Math.floor((y - 1) / CELL)];
export const cellCenter = (cx, cy) => ({ x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 });

/** File <res>.swf trong thư mục map là danh sách ô đi được: int32 số ô, rồi (uint16 x, uint16 y, int8 loại). */
export function parseWalkable(buffer) {
  const count = buffer.readInt32LE(0);
  if (buffer.length < 4 + count * 5) throw new Error('file bản đồ bị cụt');
  const cells = new Set();
  for (let i = 0, o = 4; i < count; i += 1, o += 5) {
    if (buffer.readInt8(o + 4) !== 1) cells.add(`${buffer.readUInt16LE(o)},${buffer.readUInt16LE(o + 2)}`);
  }
  return cells;
}

/** Bản đồ không có hình nền trận đấu riêng thì dùng cảnh giống nhất: hang đá, sân làng, sa mạc. */
/** Các mảnh bản đồ lớn: Làng Lá 2001-2030, sa mạc 2031-2055. */
const regionOf = (res) => (res > 2000 && res <= 2030 ? 1001 : res > 2030 && res <= 2055 ? 10010 : 0);
const SIMILAR_BACKGROUND = { 42: 48 };
const PLAIN_BACKGROUND = 7;

export const backgroundExists = (resourceDir, id) => access(path.join(resourceDir, 'ui/dialog/fightui/background', `${id}.jpg`)).then(() => true, () => false);

/** Bảng phó bản ẩn nhắc tới vài hình nền không có trong file game: những màn đó dùng lại cảnh của màn trước. */
export async function fixRaidBackgrounds(resourceDir, raids) {
  for (const sections of raids.flatMap((c) => c.difficulties)) {
    let last = PLAIN_BACKGROUND;
    for (const section of sections) {
      if (await backgroundExists(resourceDir, section.background)) last = section.background;
      else section.background = last;
    }
  }
}

/** Số hình nền trận đấu. Client treo ở màn hình đen nếu hình không có. */
export async function backgroundOf(resourceDir, res) {
  const exists = (id) => backgroundExists(resourceDir, id);
  for (const id of [res, SIMILAR_BACKGROUND[res] ?? regionOf(res)]) if (id && (await exists(id))) return id;
  return PLAIN_BACKGROUND;
}

export async function loadMap(resourceDir, res) {
  const dir = path.join(resourceDir, 'map', String(res));
  const [files, blocks, background] = await Promise.all([
    readdir(dir), readFile(path.join(dir, `${res}.swf`)), backgroundOf(resourceDir, res),
  ]);
  const tiles = files.map((f) => /^(\d+)_(\d+)\.jpg$/.exec(f)).filter(Boolean);
  const walkable = parseWalkable(blocks);
  const areas = []; // những vùng liền nhau đã dò, bản đồ không bao giờ đổi
  const cells = [...walkable].map((c) => c.split(',').map(Number));
  return {
    res: String(res),
    background: String(background),
    tilesX: Math.max(...tiles.map((t) => +t[2])) + 1,
    tilesY: Math.max(...tiles.map((t) => +t[1])) + 1,
    canStand: (x, y) => walkable.has(toCell(x, y).join()),
    /** Ô đi được gần nhất, trong phạm vi area (một Set của connected) nếu có. */
    nearest: ([cx, cy], area = walkable) =>
      cells.filter((c) => area.has(c.join())).reduce((a, b) => (Math.hypot(b[0] - cx, b[1] - cy) < Math.hypot(a[0] - cx, a[1] - cy) ? b : a)),
    /** Mọi ô đi bộ tới được từ một ô. Kết quả dùng chung, chỉ để đọc. */
    connected: (cell) => {
      const known = areas.find((a) => a.has(cell.join()));
      if (known) return known;
      const area = new Set([cell.join()]);
      for (const at of area) {
        const [x, y] = at.split(',').map(Number);
        for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (walkable.has(next.join())) area.add(next.join());
      }
      if (walkable.has(cell.join())) areas.push(area);
      return area;
    },
  };
}
