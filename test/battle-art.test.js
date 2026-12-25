import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { buildBattleArt, buildMapArt } from '../src/game/art/battle-art.js';
import { ACTION_ATTACK, ArtLibrary } from '../src/game/data/art.js';
import { TAG, bitmapShape, buildSwf, parseSwf, symbolsOf, timelineOf } from '../src/game/art/swf.js';

const u16 = (v) => Buffer.from([v & 0xff, v >> 8]);
const u32 = (v) => Buffer.concat([u16(v & 0xffff), u16(v >>> 16)]);
const text = (s) => Buffer.from(`${s}\0`);
const HEAD = Buffer.from([0, 0, 60, 1, 0]); // khung rỗng, 60 hình mỗi giây

const symbols = (names) => ({ code: TAG.SYMBOL_CLASS, body: Buffer.concat([u16(names.length), ...names.flatMap(([id, name]) => [u16(id), text(name)])]) });
const image = (id) => ({ code: TAG.JPEG3, body: Buffer.concat([u16(id), u32(4), Buffer.from([0xff, 0xd8, id, 0])]) });
const inner = (code, body) => Buffer.concat([u16((code << 6) | body.length), body]);
const place = (id) => inner(TAG.PLACE, Buffer.concat([Buffer.from([2]), u16(1), u16(id)]));
const frame = inner(TAG.SHOW_FRAME, Buffer.alloc(0));
const sprite = (id, parts) => ({ code: TAG.SPRITE, body: Buffer.concat([u16(id), u16(parts.filter((p) => p === frame).length), ...parts, inner(TAG.END, Buffer.alloc(0))]) });
const swf = (tags) => buildSwf({ version: 10, head: HEAD, tags: [...tags, { code: TAG.END, body: Buffer.alloc(0) }] });

/** Khuôn: hai ảnh, đoạn đánh d13 có nhãn trúng đòn ở khung 3. */
const template = swf([
  image(1), bitmapShape(2, 1, { width: 10, height: 10 }, { x: 0, y: 0 }), image(3), bitmapShape(4, 3, { width: 10, height: 10 }, { x: 0, y: 0 }),
  sprite(5, [place(2), frame, frame, inner(TAG.FRAME_LABEL, text('A')), place(4), frame]),
  symbols([[5, 'd13']]),
]);
const sheet = (action) => {
  const names = [0, 1, 2, 3, 4].flatMap((dir) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `c0${action}${dir}0${n}.png`));
  const config = [0, 1, 2, 3, 4].map((dir) => `element dir=&quot;0${action}${dir}&quot; x=&quot;170&quot; y=&quot;80&quot; width=&quot;60&quot; height=&quot;130&quot;`).join(' ');
  return swf([...names.map((_, i) => image(i + 1)), { code: TAG.EDIT_TEXT, body: text(config) }, symbols(names.map((name, i) => [i + 1, name]))]);
};

describe('dựng hình chiến đấu từ hình trên bản đồ', () => {
  const built = parseSwf(buildBattleArt(template, [sheet(1), sheet(2)]));

  it('giữ nguyên nhịp, nhãn và tên lớp của khuôn', () => {
    const original = parseSwf(template);
    const clip = (tags) => timelineOf(tags.find((t) => t.code === TAG.SPRITE));
    assert.deepEqual(clip(built.tags), clip(original.tags));
    assert.deepEqual(symbolsOf(built.tags), new Map([['d13', 5]]));
  });

  it('thay hết ảnh của khuôn, và mọi hình đều trỏ tới ảnh có thật', () => {
    const images = built.tags.filter((t) => t.code === TAG.JPEG3).map((t) => t.body.readUInt16LE(0));
    const shapes = built.tags.filter((t) => t.code === TAG.SHAPE);
    assert.deepEqual(shapes.map((t) => t.body.readUInt16LE(0)), [2, 4]);
    assert.ok(images.length === 2 && images.every((id) => id >= 30_000));
    for (const { body } of shapes) assert.ok(images.some((id) => body.includes(u16(id))));
  });

  it('chỉ có dáng đứng trong trận thì dùng dáng đó cho mọi động tác', () => {
    const names = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `c0420${n}.png`);
    const config = 'element dir=&quot;042&quot; x=&quot;68&quot; y=&quot;2&quot; width=&quot;184&quot; height=&quot;220&quot;';
    const stance = swf([...names.map((_, i) => image(i + 1)), { code: TAG.EDIT_TEXT, body: text(config) }, symbols(names.map((name, i) => [i + 1, name]))]);
    const { tags } = parseSwf(buildBattleArt(template, [stance]));
    assert.deepEqual(tags.filter((t) => t.code === TAG.SHAPE).map((t) => t.body.readUInt16LE(0)), [2, 4]);
    assert.deepEqual(symbolsOf(tags), new Map([['d13', 5]]));
  });

  it('báo lỗi khi file không đúng định dạng', () => {
    assert.throws(() => buildBattleArt(Buffer.from('không phải swf'), [sheet(1), sheet(2)]));
    assert.throws(() => buildBattleArt(template, [swf([]), swf([])]), /không khớp/);
  });
});

describe('dựng hình trên bản đồ từ dáng đứng trong trận', () => {
  /** Ảnh bảng màu 10x8, chỉ có một ô vuông 3x2 không trong suốt, góc trái trên ở (x, 4). */
  const beast = (id, x) => {
    const [width, height, row] = [10, 8, 12];
    const pixels = Buffer.alloc(row * height);
    for (const y of [4, 5]) pixels.fill(1, y * row + x, y * row + x + 3);
    const colors = Buffer.from([0, 0, 0, 0, 200, 10, 10, 255]);
    return { code: TAG.LOSSLESS2, body: Buffer.concat([u16(id), Buffer.from([3]), u16(width), u16(height), Buffer.from([1]), deflateSync(Buffer.concat([colors, pixels]))]) };
  };
  const built = parseSwf(buildMapArt(sheet(1), swf([beast(1, 2), beast(3, 4)])));

  it('cắt viền trong suốt chung, đặt chân đúng chỗ ở mọi hướng', () => {
    const config = built.tags.find((t) => t.code === TAG.EDIT_TEXT).body.toString();
    const boxes = [...config.matchAll(/x=&quot;(-?\d+)&quot; y=&quot;(-?\d+)&quot; width=&quot;(\d+)&quot; height=&quot;(\d+)/g)].map((m) => m.slice(1).map(Number));
    assert.deepEqual([boxes.length, ...new Set(boxes.map(String))], [5, '197,200,5,2'], 'hai ảnh nằm trong khoảng x 2-6, y 4-5; giữa ảnh là (5, 4)');
  });

  it('mọi hướng dùng lần lượt các ảnh, tên lớp giữ nguyên', () => {
    const images = built.tags.filter((t) => t.code === TAG.LOSSLESS2);
    assert.deepEqual([images.length, images.map((t) => t.body.readUInt16LE(0))], [45, Array.from({ length: 45 }, (_, i) => i + 1)]);
    assert.deepEqual(symbolsOf(built.tags), symbolsOf(parseSwf(sheet(1)).tags));
    const pixels = images.slice(0, 3).map((t) => [...inflateSync(t.body.subarray(8)).subarray(8, 8 + 5)]);
    assert.deepEqual(pixels, [[1, 1, 1, 0, 0], [0, 0, 1, 1, 1], [1, 1, 1, 0, 0]]);
  });

  it('dáng đứng không có ảnh thì báo lỗi', () => assert.throws(() => buildMapArt(sheet(1), swf([])), /không có ảnh/));
});

describe('chiêu có hoạt ảnh thiếu khung trúng đòn', () => {
  it('chiêu có sát thương thì đánh bằng động tác thường, chiêu hồi máu thì giữ nguyên', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'art-'));
    await mkdir(path.join(dir, 'creature/7'), { recursive: true });
    const clip = (name, labels) => swf([sprite(5, [frame, ...labels.map((l) => inner(TAG.FRAME_LABEL, text(l))), frame]), symbols([[5, name]])]);
    await writeFile(path.join(dir, 'creature/7/d51.swf'), clip('d51', ['A']));
    await writeFile(path.join(dir, 'creature/7/d52.swf'), clip('d52', ['S|x']));
    await writeFile(path.join(dir, 'creature/7/d53.swf'), 'file hỏng');
    const art = new ArtLibrary(dir);
    const actionOf = (action, power) => art.withAction(7, { action, power }).action;
    assert.deepEqual([actionOf(51, 1), actionOf(52, 1), actionOf(52, 0), actionOf(53, 1), actionOf(54, 1)], [51, ACTION_ATTACK, 52, 53, ACTION_ATTACK]);
    await rm(dir, { recursive: true });
  });
});
