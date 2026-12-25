import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import jpegJs from 'jpeg-js';
import { Portraits, encodePng, jpegSize } from '../src/game/art/portraits.js';
import { TAG, buildSwf } from '../src/game/art/swf.js';

const u16 = (v) => Buffer.from([v & 0xff, v >> 8]);
const u32 = (v) => Buffer.concat([u16(v & 0xffff), u16(v >>> 16)]);
/** JPEG rút gọn: mở đầu, một khối APP0 rỗng, khối SOF ghi kích thước. */
const jpeg = (width, height) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0, 0xff, 0xd9]);
const swf = (code, body) => buildSwf({ version: 10, head: Buffer.from([0, 0, 60, 1, 0]), tags: [{ code, body }, { code: TAG.END, body: Buffer.alloc(0) }] });
const jpeg3 = (width, height, alpha) => swf(TAG.JPEG3, Buffer.concat([u16(1), u32(jpeg(width, height).length), jpeg(width, height), deflateSync(Buffer.alloc(width * height, alpha))]));
const lossless = (width, height, argb) => swf(TAG.LOSSLESS2, Buffer.concat([u16(1), Buffer.from([5]), u16(width), u16(height), deflateSync(Buffer.concat(Array(width * height).fill(Buffer.from(argb))))]));

/** Điểm ảnh trong file PNG do encodePng tạo ra. */
const pixels = (png) => {
  const start = png.indexOf('IDAT') + 4;
  return inflateSync(png.subarray(start, start + png.readUInt32BE(start - 8)));
};
const embedded = (svg, type) => Buffer.from(new RegExp(`data:image/${type};base64,([^"]+)`).exec(svg)[1], 'base64');

describe('tách chân dung từ file SWF', () => {
  let dir;
  let portraits;
  const put = async (appr, files) => {
    await mkdir(path.join(dir, 'creature', String(appr)), { recursive: true });
    for (const [name, file] of Object.entries(files)) await writeFile(path.join(dir, 'creature', String(appr), `${name}.swf`), file);
  };
  before(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'portraits-'));
    await put(100, { 99000: jpeg3(80, 80, 200), 99003: jpeg3(250, 240, 255) });
    await put(101, { 99004: swf(TAG.JPEG, Buffer.concat([u16(1), jpeg(52, 52)])) });
    await put(102, { 99000: 'không phải SWF', 99004: lossless(2, 3, [128, 64, 32, 0]) });
    await put(3, { 99000: jpeg3(80, 80, 255) });
    portraits = new Portraits(dir);
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it('giữ ảnh JPEG gốc, phần trong suốt thành mặt nạ', () => {
    const svg = portraits.get(100, 'head');
    assert.match(svg, /^<svg [^>]*width="80" height="80"/);
    assert.deepEqual(embedded(svg, 'jpeg'), jpeg(80, 80));
    assert.match(svg, /mask="url\(#a\)"/);
    const [first, ...rest] = pixels(embedded(svg, 'png')).subarray(0, 81);
    assert.deepEqual([first, new Set(rest)], [0, new Set([200])]);
    assert.match(portraits.get(100, 'bust'), /width="250" height="240"/);
  });

  it('thiếu cỡ này thì dùng cỡ khác; ảnh không có phần trong suốt thì không cần mặt nạ', () => {
    assert.match(portraits.get(101, 'bust'), /width="52"/);
    assert.ok(!portraits.get(101, 'bust').includes('mask'));
  });

  it('bỏ qua file hỏng, đọc được ảnh không nén kiểu JPEG', () => {
    const svg = portraits.get(102, 'head');
    assert.match(svg, /width="2" height="3"/);
    assert.deepEqual([...pixels(embedded(svg, 'png')).subarray(0, 5)], [0, 128, 64, 0, 128], 'màu trong SWF đã nhân với độ trong suốt');
  });

  it('nhân vật chính mượn hình của người cùng giới tính, không có gì thì trả về null', () => {
    assert.equal(portraits.get(1, 'head'), portraits.get(3, 'head'));
    assert.equal(portraits.get(2, 'head'), null);
    assert.equal(portraits.get(999, 'bust'), null);
  });

  it('báo lỗi khi JPEG không có kích thước', () => {
    assert.throws(() => jpegSize(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2])), /kích thước/);
    assert.equal(encodePng(1, 1, 0, Buffer.from([7])).subarray(1, 4).toString(), 'PNG');
  });

  it('thu nhỏ thành icon 40x40 cho client, ảnh ngang thì lấy phần giữa', async () => {
    const [width, height] = [120, 80];
    const data = Buffer.alloc(width * height * 4, 255);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(x < 60 ? [250, 0, 0] : [0, 0, 250], (y * width + x) * 4);
    const photo = jpegJs.encode({ width, height, data }, 95).data;
    await put(700, { 99000: swf(TAG.JPEG, Buffer.concat([u16(1), photo])) });
    const png = portraits.icon(700);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [40, 40]);
    const rows = pixels(png);
    const at = (x, y) => [...rows.subarray(y * 161 + 1 + x * 4, y * 161 + 4 + x * 4)];
    assert.ok(at(10, 20)[0] > 200 && at(10, 20)[2] < 60 && at(30, 20)[2] > 200 && at(30, 20)[0] < 60);
    assert.deepEqual(at(0, 0), [32, 32, 32], 'viền tối');
    assert.equal(portraits.icon(701), null);
  });
});
