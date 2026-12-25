import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { Herald } from '../src/game/herald.js';
import { give, lastJson, newPlayer, reloadWith, server, session, settle } from './game-player.js';

const said = (c) => c.history.filter((m) => m.cmd === S2C.ANNOUNCEMENT).map((m) => JSON.parse(m.body.toString()));
const at = (hour, minute) => new Date(2026, 11, 16, hour, minute, 5);

describe('loa thông báo', () => {
  it('lên mốc 10 cấp thì cả server biết, thành tựu thì chỉ mình thấy trong khung chat', async () => {
    const other = await newPlayer('sasuke');
    const c = await reloadWith(await newPlayer('naruto'), 'naruto', () => sql("UPDATE characters SET level = 38 WHERE name = 'naruto'").run());
    while (session().character.level < 41) session().reward({ exp: 10 ** 6 });
    await settle(c);
    await settle(other);
    const text = '[naruto] đạt cấp 40!';
    for (const reader of [c, other]) assert.deepEqual(said(reader).filter((s) => s.msg === text), [{ type: 3, msg: text, sayType: 1 }]);
    const news = said(other).length;
    server.game.herald.tell([session()], 300, '', 'Tu luyện', 'Chăm chỉ');
    await settle(c);
    await settle(other);
    assert.deepEqual(lastJson(c, S2C.ANNOUNCEMENT), { type: 3, msg: 'Thành tựu [Tu luyện - Chăm chỉ]', sayType: 2 });
    assert.equal(said(other).length, news);
  });

  it('báo trước giờ mở sự kiện, mỗi phút một lần', async () => {
    const c = await newPlayer('naruto');
    const herald = new Herald(server.game);
    for (const time of [at(8, 49), at(8, 50), at(8, 50), at(8, 55), at(9, 0), at(9, 1), at(9, 30)]) herald.tick(time);
    await settle(c);
    assert.deepEqual(said(c).map((s) => s.msg), ['Hoang mạc mở sau 10 phút', 'Hoang mạc mở sau 5 phút', 'Hoang mạc mở', 'Hoang mạc đóng']);
  });

  it('câu nào bảng không có thì thôi', async () => {
    const c = await newPlayer('naruto');
    server.game.herald.say(99_999, 'x');
    await settle(c);
    assert.equal(said(c).length, 0);
  });
});

describe('ô cấm thuật thứ ba', () => {
  const SCROLL = 250_019;
  const slots = (c) => lastJson(c, S2C.SKILL_INFO).usedUniques.length;
  const ask = async (c) => { c.send(C2S.SKILL_INFO); return JSON.parse((await c.expect(S2C.SKILL_INFO)).toString()).usedUniques.length; };
  const grown = async (level) => reloadWith(await newPlayer('naruto'), 'naruto', () => sql('UPDATE characters SET level = ?').run(level));

  it('mở bằng Cuộn Phong ấn Kinjutsu, và được nhớ', async () => {
    let c = await grown(60);
    assert.equal(await ask(c), 2);
    c.send(C2S.OPEN_ART_SLOT);
    assert.equal(await ask(c), 2, 'chưa có cuộn');
    give(SCROLL, 3);
    c.send(C2S.OPEN_ART_SLOT);
    await settle(c);
    assert.deepEqual([slots(c), session().team.inventory.count(SCROLL)], [3, 2]);
    c.send(C2S.OPEN_ART_SLOT);
    assert.equal(await ask(c), 3);
    assert.equal(session().team.inventory.count(SCROLL), 2, 'mở rồi thì không mất thêm cuộn');
    c = await reloadWith(c, 'naruto', () => {});
    assert.equal(await ask(c), 3);
    const { arcana } = session().character;
    const entry = session().team.inventory.in('bag').find((e) => e.item.id === SCROLL);
    c.send(C2S.USE_ITEM, { guid: `item-${entry.id}` });
    await settle(c);
    assert.ok(session().character.arcana > arcana, 'đã mở ô thì cuộn đổi ra bí kỹ');
  });

  it('bấm đúp cuộn cũng mở được; chưa đủ cấp mở hai ô đầu thì giữ nguyên cuộn', async () => {
    let c = await grown(24);
    give(SCROLL, 1);
    c.send(C2S.OPEN_ART_SLOT);
    assert.deepEqual([await ask(c), session().team.inventory.count(SCROLL)], [1, 1]);
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 25').run());
    const entry = session().team.inventory.in('bag').find((e) => e.item.id === SCROLL);
    c.send(C2S.USE_ITEM, { guid: `item-${entry.id}` });
    assert.deepEqual([await ask(c), session().team.inventory.count(SCROLL)], [3, 0]);
  });
});
