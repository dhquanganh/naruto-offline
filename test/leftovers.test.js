import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { GUARD_TIMES } from '../src/game/data/escort.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
const last = (c, cmd) => { const m = c.history.findLast((h) => h.cmd === cmd); return m && JSON.parse(m.body.toString()); };
const give = (id, count) => session().team.inventory.add(server.game.data.items.get(id), count);

describe('những nút nhỏ còn lại', () => {
  it('đánh dấu "không hỏi lại" thì lần sau vào game vẫn nhớ', async () => {
    let c = await newPlayer('naruto');
    for (const data of [{ confirmId: 703, check: 1 }, { confirmId: 1050, check: 1 }, { confirmId: 703, check: 0 }, { confirmId: 'x', check: 1 }, { confirmId: -1, check: 1 }]) c.send(C2S.CONFIRM_CHECK, data);
    await settle(c);
    c = await reloadWith(c, 'naruto', () => {});
    await settle(c);
    assert.deepEqual(last(c, S2C.CONFIRM_CHECK), { checks: [1050] });
  });

  it('Sách Đổi tên: hỏi tên trước, đổi được mới mất sách', async () => {
    const c = await newPlayer('naruto');
    await newPlayer('sasuke');
    c.send(C2S.RENAME, { playername: 'boruto' });
    await settle(c);
    assert.ok(saved('naruto'), 'không có sách thì không đổi được');
    give(295_113, 1);
    c.send(C2S.USE_ITEM, { guid: `item-${sql('SELECT id FROM items WHERE item_id = 295113').get().id}` });
    await settle(c);
    assert.ok(c.history.some((m) => m.cmd === S2C.RENAME));
    for (const playername of ['sasuke', '<b>', '']) c.send(C2S.RENAME, { playername });
    await settle(c);
    assert.equal(session().team.inventory.count(295_113), 1);
    c.send(C2S.RENAME, { playername: 'boruto' });
    await settle(c);
    assert.equal(new Reader(c.history.findLast((m) => m.cmd === S2C.RENAMED).body).str(), 'boruto');
    assert.deepEqual([Boolean(saved('boruto')), session('boruto').team.inventory.count(295_113)], [true, 0]);
  });

  it('ghép ngọc một lần chỉ dành cho VIP đủ cấp', async () => {
    const c = await newPlayer('naruto');
    session().character.silver = 1e9;
    const gems = [...server.game.data.items.values()].filter((i) => i.type === 11);
    const low = gems.find((i) => i.level === 1 && gems.some((n) => n.family === i.family && n.level === 2));
    const next = gems.find((i) => i.family === low.family && i.level === 2);
    give(low.id, 9);
    c.send(C2S.MERGE_ALL_GEMS, { level: 2 });
    await settle(c);
    assert.equal(session().team.inventory.count(next.id), 0);
    session().wallet.vip.perk = () => 1;
    session().wallet.perk = () => 1;
    c.send(C2S.MERGE_ALL_GEMS, { level: 2 });
    await settle(c);
    const made = session().team.inventory.count(next.id);
    assert.ok(made >= 2 && session().team.inventory.count(low.id) < 5);
  });

  it('mời bạn hộ tống: bot nhận lời, mỗi ngày ba chuyến, và đuổi được cướp', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 60').run());
    const bot = server.game.arenaBots.nameOf(5);
    c.send(C2S.GUARD_INVITE, { guardname: bot });
    await settle(c);
    assert.equal(last(c, S2C.GUARD_ANSWER), undefined, 'phải là bạn bè');
    c.send(C2S.FRIEND_ADD, { name: bot });
    c.send(C2S.GUARD_INVITE, { guardname: bot });
    await settle(c);
    assert.equal(last(c, S2C.GUARD_ANSWER).result, true);
    give(119_747, 1);
    c.send(C2S.ESCORT_START, { ship: 1, path: 1 });
    await settle(c);
    const { escort } = session();
    assert.deepEqual([escort.state.voyage.guard, escort.guardsLeft(bot)], [bot, GUARD_TIMES - 1]);
    escort.random = () => 0;
    escort.state.voyage.events = [{ at: 0, raider: 400 }];
    escort.advance();
    assert.equal(escort.state.voyage.robbed, 0);
  });
});
