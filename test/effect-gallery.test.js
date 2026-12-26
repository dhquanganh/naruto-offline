import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { deflateSync } from 'node:zlib';
import { EffectGallery, framesOf } from '../src/game/art/effect-gallery.js';
import { readImages } from '../src/game/art/portraits.js';
import { TAG, buildSwf, parseSwf } from '../src/game/art/swf.js';
import { FIRST_BUFF } from '../src/game/custom-buffs.js';
import { C2S, S2C } from '../src/game/commands.js';
import * as User from '../src/models/user.model.js';
import { readObject } from './game-client.js';
import { newPlayer, reloadWith, server, session, settle } from './game-player.js';

const u16 = (v) => Buffer.from([v & 0xff, v >> 8]);
const file = (tags) => buildSwf({ version: 10, head: Buffer.from([0, 0, 60, 1, 0]), tags: [...tags, { code: TAG.END, body: Buffer.alloc(0) }] });
const image = (id, width = 2, height = 1) => ({ code: TAG.LOSSLESS2, body: Buffer.concat([u16(id), Buffer.from([5]), u16(width), u16(height), deflateSync(Buffer.alloc(width * height * 4, 255))]) });
const [TITLE, AURA, DRAWN, MISSING] = [9113, 10_003, 10_103, 9114];
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const BUFF = { name: 'Khí thế', note: '', color: 6, forever: true, seconds: 3600, effects: [{ type: 3, percent: true, value: 10 }], picture: { png: PNG } };

let admin;
beforeEach(async () => {
  const { game } = server;
  const put = async (effect, body) => {
    const dir = path.join(game.effects.dir, String(effect));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${effect}.swf`), body);
  };
  const [first, second] = game.data.boosts.values();
  [first.effect, second.effect] = [TITLE, MISSING];
  await Promise.all([put(TITLE, file([image(1), image(2), image(3, 9, 9)])), put(AURA, file([image(1)])), put(DRAWN, file([]))]);
  game.effects = new EffectGallery(path.join(game.effects.dir, '../..'), game.data);
  for (const { id } of game.buffs.all) for (const table of [game.data.boosts, game.data.items]) table.delete(id);
  game.buffs.state = { serial: 0, list: [] };
  const { user, token } = await server.app.signUp('admin');
  User.setRole(user.id, 'admin');
  admin = async (method, url, body) => {
    const res = await server.app.api(method, `/admin${url}`, { token, body });
    return { code: res.status, ...res.body };
  };
});

describe('hiệu ứng có sẵn cho buff', () => {
  it('trang quản lý liệt kê những hiệu ứng máy này có file, kèm ảnh xem trước', async () => {
    const { looks } = await admin('GET', '/buffs');
    assert.deepEqual(looks.list.map((l) => [l.id, l.group, l.url]), [[TITLE, 'title', `/admin/effects/${TITLE}.svg`], [AURA, 'aura', `/admin/effects/${AURA}.svg`], [DRAWN, 'aura', null]]);
    assert.ok(looks.list.every((l) => l.name && l.group in looks.groups));
    const svg = server.game.effects.preview(TITLE);
    assert.deepEqual([svg.match(/<image/g).length, svg.match(/<animate/g).length, svg.includes('viewBox="0 0 2 1"')], [2, 2, true], 'hai khung cùng cỡ, bỏ ảnh lẻ');
    assert.ok(!server.game.effects.preview(AURA).includes('<animate'));
    assert.equal(server.game.effects.preview(MISSING), null);
    const get = async (id) => { const res = await fetch(`${server.app.url}/admin/effects/${id}.svg`); return [res.status, res.headers.get('content-type').split(';')[0]]; };
    assert.deepEqual(await get(TITLE), [200, 'image/svg+xml']);
    assert.equal((await get(DRAWN))[0], 404);
  });

  it('đọc được ảnh lưu kiểu bảng màu', () => {
    const palette = [255, 0, 0, 255, 0, 64, 0, 128]; // đỏ đặc, xanh lá nửa trong suốt đã nhân sẵn
    const rows = [0, 1, 0, 0, 1, 1, 0, 0]; // rộng 2, mỗi dòng đệm cho đủ 4 byte
    const body = Buffer.concat([u16(1), Buffer.from([3]), u16(2), u16(2), Buffer.from([1]), deflateSync(Buffer.from([...palette, ...rows]))]);
    const [{ width, height, rgba }] = readImages(file([{ code: TAG.LOSSLESS2, body }]));
    assert.deepEqual([width, height, [...rgba]], [2, 2, [255, 0, 0, 255, 0, 128, 0, 128, 0, 128, 0, 128, 0, 128, 0, 128]]);
  });

  it('nhiều khung quá thì lấy thưa ra', () => {
    const frames = framesOf(Array.from({ length: 30 }, (_, i) => ({ width: 1, height: 1, i })));
    assert.deepEqual(frames.map((f) => f.i), [0, 3, 6, 9, 12, 15, 18, 21, 24, 27]);
  });

  it('buff gắn hiệu ứng thì tự hiện, người khác cũng thấy; người chơi tắt được', async () => {
    const { buff } = await admin('POST', '/buffs', { ...BUFF, look: AURA });
    assert.equal(buff.look, AURA);
    assert.equal(server.game.data.boosts.get(buff.id).effect, AURA);
    const a = await newPlayer('naruto');
    const b = await reloadWith(await newPlayer('sasuke'), 'sasuke', () => {});
    session('sasuke').team.boosts.use(buff.id);
    session('sasuke').boostsChanged();
    await settle(b);
    await settle(a);
    const seen = () => a.history.filter((m) => [S2C.OBJECT_APPEAR, S2C.OBJECT_CHANGE].includes(m.cmd)).map((m) => readObject(m.body)).findLast((o) => o.name === 'sasuke').buffs.map((x) => [x.id, x.m, x.shown]);
    assert.deepEqual(seen(), [[buff.id, AURA, true]]);
    const row = () => a.history.filter((m) => m.cmd === S2C.OBJECT_CHANGE).map((m) => readObject(m.body)).at(-1).buffs[0].location;
    assert.equal(row(), 2, 'client của người xem chưa có tên buff mới thì giấu khỏi bảng thông tin, kẻo hiện chữ null');
    server.game.buffs.served(session().userId);
    session('sasuke').boostsChanged();
    await settle(a);
    assert.equal(row(), 0);
    await admin('PUT', `/buffs/${buff.id}`, { ...BUFF, look: AURA, note: 'mới' });
    await settle(a);
    assert.equal(row(), 0, 'sửa buff thì vẫn còn tên cũ để hiện');
    b.send(C2S.SHOW_INSIGNIA, { buffid: 0, showstate: 0, vip: false });
    await settle(b);
    await settle(a);
    assert.deepEqual(seen(), [[buff.id, AURA, false]]);
  });

  it('không chọn thì buff vẫn làm huy chương từ hình của nó và không tự hiện; hiệu ứng lạ thì từ chối', async () => {
    const { buff } = await admin('POST', '/buffs', BUFF);
    const boost = server.game.data.boosts.get(buff.id);
    assert.deepEqual([buff.look, boost.effect, boost.showsItself], [0, 39_000 + buff.id - FIRST_BUFF, false]);
    assert.equal((await admin('POST', '/buffs', { ...BUFF, look: MISSING })).code, 400);
    assert.equal((await admin('PUT', `/buffs/${buff.id}`, { ...BUFF, look: TITLE })).buff.look, TITLE);
    assert.equal(server.game.data.boosts.get(buff.id).effect, TITLE);
    assert.ok(!server.game.effects.list.some((l) => l.name === BUFF.name), 'tên buff tự tạo không thành tên hiệu ứng');
  });
});

describe('giao diện chính', () => {
  it('ô chữ dùng phông nhúng thì chuyển sang phông của máy, còn lại giữ nguyên', async () => {
    const text = (id, flags) => ({ code: TAG.EDIT_TEXT, body: Buffer.concat([u16(id), Buffer.from([0, 0x2c, flags]), Buffer.from('phần sau')]) });
    const original = file([image(1), text(2, 0x23), text(3, 0x22)]);
    const at = path.join(server.game.effects.dir, '../../ui/dialog/MainUi/mainui.swf');
    await mkdir(path.dirname(at), { recursive: true });
    await writeFile(at, original);
    const res = await fetch(`${server.app.url}/cdn_rus/Resource/ui/dialog/MainUi/mainui.swf`);
    assert.equal(res.status, 200);
    const { tags } = parseSwf(Buffer.from(await res.arrayBuffer()));
    assert.deepEqual(tags.slice(0, 3).map((t) => t.body), [image(1), text(2, 0x22), text(3, 0x22)].map((t) => t.body));
    await writeFile(at, 'hỏng');
    assert.equal(await (await fetch(`${server.app.url}/cdn_rus/Resource/ui/dialog/MainUi/mainui.swf`)).text(), 'hỏng');
  });
});
