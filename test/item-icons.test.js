import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';
import { deflateSync } from 'node:zlib';
import { GearIcons } from '../src/game/art/gear-icons.js';
import { RGBA, decodePng, encodePng } from '../src/game/art/png.js';
import { PET_SKILL_DRAWINGS } from '../src/game/art/substitutes.js';
import { Icons } from '../src/game/catalog.js';
import { ITEM } from '../src/game/data/tables.js';
import { missingArt } from '../src/middlewares/missing-art.js';

const item = (id, name, extra = {}) => ({ id, name, icon: id, type: ITEM.MATERIAL, tips: '', ...extra });
const items = [
  item(500, 'Huy hiệu Đồng'), item(501, 'Huy hiệu Vàng'), item(502, 'Huy hiệu Brazil'), item(503, 'Dừa'), item(504, 'Vật lạ chưa ai biết'),
  item(505, 'Thẻ chiêu mộ [Kiba]', { ninja: 900 }), item(506, 'Tinh linh Nhất Vĩ'.normalize('NFD')), item(507, 'Khế ước mini Nhất Vĩ'), item(9004, 'Kabutowari', { type: ITEM.EQUIP, slot: 0, tier: 6, useLevel: 100 }),
  item(508, 'Kiếm có hình', { type: ITEM.EQUIP, slot: 0, tier: 5, useLevel: 90 }), item(509, 'Kiếm mất hình', { type: ITEM.EQUIP, slot: 0, tier: 5, useLevel: 100 }),
];
const data = {
  items: new Map(items.map((i) => [i.id, i])), ninjas: new Map([[900, { id: 900, name: 'Kiba', appr: 5002 }]]),
  pets: { kinds: new Map([[11_001, [{ name: 'Tiểu Nhất Vĩ(1 sao)', appr: 11_012 }]], [20_001, [{ name: 'Nhất Vĩ(1 sao)', appr: 50_000 }]]]), skills: new Map([[1, { id: 1, icon: 1051, prop: { type: 1103, value: 10 } }]]) },
  boosts: new Map([[2001, { id: 2001, icon: 72 }]]),
};
const portraits = { icon: (appr) => Buffer.from(`mặt ${appr}`) };

describe('icon vật phẩm mà cache không có', () => {
  let dir;
  let server;
  let icons;
  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'icon-'));
    const resourceDir = path.join(dir, 'cdn/Resource');
    await mkdir(path.join(resourceDir, 'icon'), { recursive: true });
    for (const id of [500, 501, 508]) await writeFile(path.join(resourceDir, `icon/${id}.png`), `hình ${id}`);
    icons = new Icons({ resourceDir, root: '/cdn', data, recruitable: { canUse: () => true, familyOf: (id) => id }, portraits });
    const app = express().use(missingArt(dir, { icons, portraits, data, recruitCards: { get: (id) => (id === 47 ? Buffer.from('thẻ dựng') : null) } }));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  });
  after(async () => {
    server.close();
    await rm(dir, { recursive: true });
  });

  it('tìm hình theo đúng thứ tự: hình vẽ riêng, chân dung, vật quen thuộc, món cùng loại, món cùng họ, hình của nhóm', () => {
    const found = Object.fromEntries(items.map((i) => [i.id, icons.forGame(i.icon)]));
    assert.deepEqual(found, {
      500: { icon: 500 }, 501: { icon: 501 }, 502: { drawing: 'flag-br' }, 503: { drawing: 'coconut' }, 504: { drawing: 'pouch' }, 505: { appr: 5002 }, 506: { appr: 50_000 }, 507: { appr: 11_012 },
      508: { icon: 508 }, 509: { icon: 508 }, 9004: { drawing: '9004' },
    });
    assert.equal(icons.forGame(77_777), undefined);
  });

  it('kỹ năng linh thú không còn hình ở cấp nào thì vẽ theo chỉ số nó cộng', async () => {
    const get = async (id) => { const r = await fetch(`http://127.0.0.1:${server.address().port}/cdn/Resource/icon/petskill/${id}.png`); return r.ok ? Buffer.from(await r.arrayBuffer()) : r.status; };
    assert.deepEqual(await get(1051), await readFile(new URL('../src/public/icons/dove.png', import.meta.url)));
    assert.equal(await get(1052), 404, 'không phải kỹ năng nào cả');
    for (const name of Object.values(PET_SKILL_DRAWINGS)) assert.ok(existsSync(new URL(`../src/public/icons/${name}.png`, import.meta.url)), name);
  });

  it('nhẫn giả không có ảnh thẻ ở Trại chiêu mộ thì trả thẻ dựng, không dựng được thì báo thiếu', async () => {
    const get = async (id) => { const r = await fetch(`http://127.0.0.1:${server.address().port}/cdn/Resource/ui/dialog/huobanzhaomu/card/${id}.png`); return r.ok ? [r.headers.get('content-type'), await r.text()] : r.status; };
    assert.deepEqual([await get(47), await get(48)], [['image/png', 'thẻ dựng'], 404]);
  });

  it('client nhận được ảnh thật ở địa chỉ nó hỏi, trang quản lý dùng cùng một hình', async () => {
    const get = async (id) => { const r = await fetch(`http://127.0.0.1:${server.address().port}/cdn/Resource/icon/${id}.png`); return [r.status, r.headers.get('content-type'), r.headers.get('cache-control')]; };
    assert.deepEqual(await get(9004), [200, 'image/png', 'no-store']);
    assert.deepEqual(await get(505), [200, 'image/png', 'no-store']);
    assert.deepEqual(await get(509), [200, 'image/png', 'no-store']);
    assert.equal((await get(77_777))[0], 404);
    assert.deepEqual(await get(72), [200, 'image/png', 'no-store'], 'phù chú không có hình thì dùng hình bùa chung');
    assert.deepEqual([9004, 505, 509, 500].map((id) => icons.item(data.items.get(id))), [
      { url: '/_app/icons/9004.png', exact: false }, { url: '/admin/portraits/head/5002.svg', exact: false }, { url: '/cdn/Resource/icon/508.png', exact: false }, { url: '/cdn/Resource/icon/500.png', exact: true },
    ]);
  });
});

describe('icon trang bị dựng từ phẩm khác', () => {
  const SIDE = 12;
  /** Nền của năm phẩm, mỗi điểm một màu hơi khác nhau. */
  const back = (tier, i) => [[120, 120, 120], [30, 160, 40], [20, 50, 220], [170, 60, 210], [250, 170, 30]][tier - 1].map((v, c) => v + ((i * (c + 3)) % 17) - 8);
  /** Món thứ n che một mảng vuông ở chỗ khác nhau, viền bán trong suốt. */
  const cover = (n, i) => { const [x, y] = [i % SIDE, Math.floor(i / SIDE)]; const d = Math.max(Math.abs(x - 3 - (n % 3) * 3), Math.abs(y - 3 - (n % 4) * 2)); return d < 3 ? 1 : d === 3 ? 0.5 : 0; };
  const paint = (n) => [40 + n * 12, 200 - n * 9, 90 + n * 5];
  const drawn = (n, tier) => Buffer.from(Array.from({ length: SIDE * SIDE }, (_, i) => [...back(tier, i).map((v, c) => Math.round(v + (paint(n)[c] - v) * cover(n, i))), 255]).flat());
  const iconOf = (n, tier) => 1000 + n * 10 + tier;
  const gear = new Map(Array.from({ length: 12 }, (_, n) => [1, 2, 3, 4, 5].map((tier) => item(iconOf(n, tier), 'Đồ', { type: ITEM.EQUIP, slot: n % 6, tier, useLevel: n < 6 ? 1 : 20 }))).flat().map((i) => [i.id, i]));
  let dir;
  before(async () => { dir = await mkdtemp(path.join(tmpdir(), 'gear-')); });
  after(() => rm(dir, { recursive: true }));

  it('đúng hình vẽ trên đúng nền của phẩm; hình có sẵn thì không đụng tới', async () => {
    const lacks = (n, tier) => (tier === 4 && n < 3) || (n === 4 && tier !== 1);
    for (const [n, tier] of Array.from({ length: 12 }, (_, x) => [1, 2, 3, 4, 5].map((t) => [x, t])).flat()) if (!lacks(n, tier)) await writeFile(path.join(dir, `${iconOf(n, tier)}.png`), encodePng(SIDE, SIDE, RGBA, drawn(n, tier)));
    const icons = new GearIcons(dir, gear);
    const off = (n, tier) => { const { rgba } = decodePng(icons.get(iconOf(n, tier))); const real = drawn(n, tier); return real.reduce((sum, v, i) => sum + Math.abs(v - rgba[i]), 0) / real.length; };
    for (const n of [0, 1, 2]) assert.ok(off(n, 4) < 2, `món ${n} lệch ${off(n, 4)}`);
    assert.ok(off(4, 4) < 12, `chỉ có một phẩm, lệch ${off(4, 4)}`);
    assert.deepEqual([iconOf(0, 4), iconOf(4, 5), 77].map((id) => icons.canBuild(id)), [true, true, false]);
    assert.equal(icons.get(77), null, 'không phải trang bị theo phẩm');
  });

  it('không đủ hình hay file hỏng thì thôi, để dùng hình thay thế như cũ', async () => {
    const poor = await mkdtemp(path.join(tmpdir(), 'gear-'));
    await writeFile(path.join(poor, `${iconOf(0, 1)}.png`), encodePng(SIDE, SIDE, RGBA, drawn(0, 1)));
    await writeFile(path.join(poor, `${iconOf(0, 3)}.png`), 'không phải ảnh');
    assert.equal(new GearIcons(poor, gear).get(iconOf(0, 4)), null);
    assert.equal(new GearIcons(poor, gear).canBuild(iconOf(0, 4)), false);
    await rm(poor, { recursive: true });
  });

  it('đọc được PNG dùng bảng màu', () => {
    const chunk = (name, body) => { const out = Buffer.alloc(body.length + 12); out.writeUInt32BE(body.length, 0); out.write(name, 4, 'latin1'); body.copy(out, 8); return out; };
    const head = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 3, 0, 0, 0]);
    const file = Buffer.concat([Buffer.alloc(8), chunk('IHDR', head), chunk('PLTE', Buffer.from([1, 2, 3, 4, 5, 6])), chunk('tRNS', Buffer.from([7])), chunk('IDAT', deflateSync(Buffer.from([0, 1, 0]))), chunk('IEND', Buffer.alloc(0))]);
    assert.deepEqual([...decodePng(file).rgba], [4, 5, 6, 255, 1, 2, 3, 7]);
  });
});
