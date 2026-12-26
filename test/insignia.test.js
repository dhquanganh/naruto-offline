import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { beforeEach, describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { isMedal } from '../src/game/art/insignia-art.js';
import { TAG, buildSwf, parseSwf } from '../src/game/art/swf.js';
import { C2S, S2C } from '../src/game/commands.js';
import { readObject } from './game-client.js';
import { newPlayer, reloadWith, server, session, settle } from './game-player.js';

const [TITLE, OTHER_TITLE, MEDAL, PLAIN] = [5065, 5066, 5067, 5074];
const u16 = (v) => Buffer.from([v & 0xff, v >> 8]);
const file = (tags) => buildSwf({ version: 10, head: Buffer.from([0, 0, 60, 1, 0]), tags: [...tags, { code: TAG.END, body: Buffer.alloc(0) }] });
const MODEL = file([{ code: TAG.LOSSLESS2, body: Buffer.concat([u16(1), Buffer.from([5]), u16(1), u16(1), Buffer.from('x')]) }, { code: TAG.SHAPE, body: Buffer.concat([u16(2), Buffer.from('khung cũ')]) }]);
const put = async (effect, body) => {
  const dir = path.join(server.game.insigniaArt.dir, String(effect));
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${effect}.swf`), body);
};
beforeEach(async () => {
  for (const [id, effect] of [[TITLE, 9112], [OTHER_TITLE, 9114], [MEDAL, 31_207], [PLAIN, 9103]]) server.game.data.boosts.get(id).effect = effect;
  await Promise.all([put(9112, MODEL), put(9114, MODEL), put(31_201, MODEL)]); // 31207 và 9103 thiếu hình
});

const wearing = (c, name = 'naruto') => reloadWith(c, name, (id) => { for (const b of [TITLE, OTHER_TITLE, MEDAL, PLAIN]) sql('INSERT OR REPLACE INTO character_boosts VALUES (?, ?, ?)').run(id, b, Date.now() + 9e6); });
const buffs = (c) => new Map(JSON.parse(c.history.findLast((m) => m.cmd === S2C.BUFF_LIST).body.toString()).buffs.map((b) => [b.id, b]));
const shown = (c) => [...buffs(c).values()].filter((b) => b.isshow).map((b) => b.id);
const choose = async (c, buffid, vip) => { c.send(C2S.SHOW_INSIGNIA, { buffid, showstate: 1, vip }); await settle(c); };

describe('danh hiệu và huy chương', () => {
  it('client nhận mã hình của những bùa hiện được; lúc đầu chưa hiện gì', async () => {
    const c = await wearing(await newPlayer('naruto'));
    await settle(c);
    const list = buffs(c);
    assert.deepEqual([TITLE, OTHER_TITLE, MEDAL, PLAIN].map((id) => list.get(id).m), [9112, 9114, 31_207, 0], 'danh hiệu thiếu hình thì không cho chọn');
    assert.deepEqual(shown(c), []);
  });

  it('chọn một danh hiệu và một huy chương, lưu lại cho lần sau, bỏ chọn được', async () => {
    let c = await wearing(await newPlayer('naruto'));
    await choose(c, TITLE, false);
    await choose(c, MEDAL, true);
    assert.deepEqual(shown(c), [TITLE, MEDAL]);
    await choose(c, OTHER_TITLE, false);
    assert.deepEqual(shown(c), [OTHER_TITLE, MEDAL], 'mỗi loại chỉ một cái');
    c = await reloadWith(c, 'naruto', () => {});
    await settle(c);
    assert.deepEqual(shown(c), [OTHER_TITLE, MEDAL]);
    const at = (cmd) => c.history.findLastIndex((m) => m.cmd === cmd);
    assert.ok(at(S2C.BUFF_LIST) > at(S2C.SELF_OBJECT), 'gửi sau khi nhân vật đã đứng trên bản đồ');
    await choose(c, 0, false);
    await choose(c, -1, true);
    assert.deepEqual(shown(c), []);
  });

  it('không nhận bùa sai ô, không có hình hoặc không có; hết hạn thì thôi hiện', async () => {
    const c = await wearing(await newPlayer('naruto'));
    await choose(c, TITLE, false);
    for (const [id, vip] of [[MEDAL, false], [OTHER_TITLE, true], [PLAIN, false], [123_456, false], ['x', false]]) await choose(c, id, vip);
    assert.deepEqual(shown(c), [TITLE]);
    session().team.boosts.clear(TITLE);
    session().boostsChanged();
    await settle(c);
    assert.deepEqual([shown(c), session().insignia.list().filter((r) => r.shown).length], [[], 0]);
  });

  it('danh hiệu Đấu trường chọn được, lên bậc thì vẫn hiện bậc mới', async () => {
    for (let id = 3001; id <= 3013; id += 1) {
      server.game.data.boosts.get(id).effect = 6900 + id;
      await put(6900 + id, MODEL);
    }
    const c = await newPlayer('naruto');
    assert.equal(session().insignia.list().length, 0, 'chưa đánh trận nào thì chưa có danh hiệu');
    session().arena.put(1000);
    await choose(c, 3001, false);
    assert.deepEqual(shown(c), [3001]);
    session().arena.put(1300);
    session().boostsChanged();
    await settle(c);
    assert.deepEqual(shown(c), [3003]);
  });

  it('người đứng gần thấy mọi bùa kèm chỉ số, chỉ cái được chọn mới hiện trên đầu', async () => {
    const a = await newPlayer('naruto');
    const b = await wearing(await newPlayer('sasuke'), 'sasuke');
    await choose(b, MEDAL, true);
    await settle(a);
    const seen = a.history.filter((m) => [S2C.OBJECT_APPEAR, S2C.OBJECT_CHANGE].includes(m.cmd)).map((m) => readObject(m.body)).findLast((o) => o.name === 'sasuke');
    assert.deepEqual(seen.buffs.map((x) => [x.id, x.m, x.shown]).sort(([p], [q]) => p - q), [[TITLE, 9112, false], [OTHER_TITLE, 9114, false], [MEDAL, 31_207, true], [PLAIN, 0, false]]);
    for (const buff of seen.buffs) {
      const { effects } = server.game.data.boosts.get(buff.id);
      assert.ok(effects.length > 0);
      assert.deepEqual(buff.effects, effects.map((e) => [e.type, Math.fround(e.value)]));
    }
    const before = a.history.length;
    session('sasuke').team.boosts.clear(PLAIN);
    session('sasuke').boostsChanged();
    await settle(a);
    const after = a.history.slice(before).filter((m) => m.cmd === S2C.OBJECT_CHANGE).map((m) => readObject(m.body));
    assert.deepEqual([after.length, after[0].buffs.length], [1, 3], 'bùa không có hình đổi thì cũng báo, và chỉ báo một lần');
  });

  it('huy chương thiếu hình thì dựng đồng xu từ icon của bùa', async () => {
    const get = (effect) => fetch(`${server.app.url}/cdn_rus/Resource/effects/buff/${effect}/${effect}.swf`);
    const res = await get(31_207);
    assert.deepEqual([res.status, res.headers.get('content-type')], [200, 'application/x-shockwave-flash']);
    const { tags } = parseSwf(Buffer.from(await res.arrayBuffer()));
    assert.deepEqual(tags.map((t) => t.code), [TAG.JPEG2, TAG.SHAPE, TAG.END]);
    assert.equal(tags[0].body.toString('latin1', 3, 6), 'PNG');
    assert.equal((await get(9103)).status, 404);
    assert.deepEqual([30_000, 30_001, 40_000, 40_001].map(isMedal), [false, true, true, false]);
  });
});
