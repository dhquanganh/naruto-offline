import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

export const CELL = 50; // mỗi ô đi được rộng 50px, mỗi ảnh nền 200px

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

export async function loadMap(resourceDir, res) {
  const dir = path.join(resourceDir, 'map', String(res));
  const [files, blocks] = await Promise.all([readdir(dir), readFile(path.join(dir, `${res}.swf`))]);
  const tiles = files.map((f) => /^(\d+)_(\d+)\.jpg$/.exec(f)).filter(Boolean);
  const walkable = parseWalkable(blocks);
  return {
    res: String(res),
    tilesX: Math.max(...tiles.map((t) => +t[2])) + 1,
    tilesY: Math.max(...tiles.map((t) => +t[1])) + 1,
    canStand: (x, y) => walkable.has(toCell(x, y).join()),
  };
}
