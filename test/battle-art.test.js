import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildBattleArt } from '../src/game/art/battle-art.js';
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
