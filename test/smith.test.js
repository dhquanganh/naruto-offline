import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { C2S, S2C } from '../src/game/commands.js';
import { NPC } from '../src/game/data/npcs.js';
import { give, newPlayer, server, session, talk } from './game-player.js';

const [B, A, S, SS, SSS] = [250_501, 250_502, 250_503, 250_504, 250_506];
const have = (...ids) => ids.map((id) => session().team.inventory.count(id));
const nameOf = (id) => server.game.data.items.get(id).name.replace(/<[^>]*>/g, '').trim();
const doubleClick = (c, id) => c.send(C2S.USE_ITEM, { guid: session().game.itemMsg.itemObject(session().team.inventory.in('bag').find((e) => e.item.id === id)).guid });
const ask = async (c, command) => {
  c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.SMITH].uid, command, input: '' });
  const { tell, options } = await c.json(S2C.NPC_DIALOG);
  return { tell, commands: [...options.matchAll(/\/(@\w+)>/g)].map((m) => m[1]) };
};
/** Người chơi mới, trong túi có đúng từng này cuộn. */
async function player(scrolls) {
  const c = await newPlayer('naruto');
  const { inventory } = session().team;
  for (const id of [B, A, S, SS, SSS]) if (inventory.count(id)) inventory.take(id, inventory.count(id));
  for (const [id, count] of scrolls) give(id, count);
  return c;
}

describe('cuộn thăng cấp nhẫn giả', () => {
  it('bấm đúp: năm cuộn thành một cuộn hạng trên, từ B tới SSS', async () => {
    const c = await player([[B, 7], [A, 5], [S, 5], [SS, 5]]);
    for (const [from, to] of [[B, A], [SS, SSS], [S, SS], [A, S]]) {
      const before = have(from, to);
      doubleClick(c, from);
      await c.json(S2C.AWARD_HINT);
      assert.deepEqual(have(from, to), [before[0] - 5, before[1] + 1]);
    }
    assert.deepEqual(have(B, A, S, SS, SSS), [2, 1, 1, 1, 1]);
  });

  it('thiếu cuộn hoặc đã là hạng cao nhất thì báo lý do, không mất gì', async () => {
    const c = await player([[B, 4], [SSS, 5]]);
    doubleClick(c, B);
    assert.equal((await c.json(S2C.MESSAGE_BOX)).tell, `Cần 5 ${nameOf(B)}, bạn đang có 4.`);
    doubleClick(c, SSS);
    assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /hạng cao nhất/);
    assert.deepEqual(have(B, A, SSS), [4, 0, 5]);
  });

  it('Thợ rèn gộp nhiều cuộn một lúc: chỉ hiện những hạng đủ cuộn', async () => {
    const c = await player([[B, 63], [A, 4], [S, 5]]);
    assert.deepEqual((await talk(c, NPC.SMITH)).labels, ['Gộp cuộn lên hạng trên', 'Tách cuộn xuống hạng dưới', 'Tạm biệt']);
    assert.deepEqual((await ask(c, '@smith_up')).commands, ['@smith_up_0_1', '@smith_up_0_10', '@smith_up_0_12', '@smith_up_2_1', '@main']);
    const { tell, commands } = await ask(c, '@smith_up_0_12');
    assert.match(tell, /60 .* đã thành 12 /);
    assert.deepEqual(have(B, A), [3, 16]);
    assert.deepEqual(commands, ['@smith_up_1_1', '@smith_up_1_3', '@smith_up_2_1', '@main']);
  });

  it('Thợ rèn tách một cuộn thành năm cuộn hạng dưới, gộp lại thì về như cũ', async () => {
    const c = await player([[SSS, 2], [B, 3]]);
    assert.deepEqual((await ask(c, '@smith_down')).commands, ['@smith_down_4_1', '@smith_down_4_2', '@main'], 'cuộn hạng B không tách được nữa');
    await ask(c, '@smith_down_4_2');
    assert.deepEqual(have(SS, SSS), [10, 0]);
    await ask(c, '@smith_up_3_2');
    assert.deepEqual(have(SS, SSS), [0, 2]);
  });

  it('câu lệnh gửi bừa thì không đổi được gì', async () => {
    const c = await player([[B, 6], [SSS, 1]]);
    for (const command of ['@smith_up_0_2', '@smith_up_4_1', '@smith_down_0_1', '@smith_up_9_1', '@smith_up_0_0']) await ask(c, command);
    assert.deepEqual(have(B, A, S, SS, SSS), [6, 0, 0, 0, 1]);
    c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.SMITH].uid, command: '@smith_up_0_-5', input: '' });
    await c.expect(S2C.CLOSE_NPC_DIALOG);
  });

  it('túi và kho đều đầy thì không đổi, còn chồng cũ thì vẫn thêm vào được', async () => {
    const c = await player([[B, 12]]);
    const { inventory } = session().team;
    const gear = [...server.game.data.items.values()].find((i) => i.maxStack === 1);
    inventory.add(gear, inventory.room);
    assert.equal(inventory.room, 0);
    doubleClick(c, B);
    assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /đều đầy/);
    assert.deepEqual(have(B, A), [12, 0]);
    inventory.consume(inventory.in('bag').find((e) => e.item === gear));
    give(A, 1);
    assert.equal(inventory.room, 0);
    doubleClick(c, B);
    await c.json(S2C.AWARD_HINT);
    assert.deepEqual(have(B, A), [7, 2]);
  });
});
