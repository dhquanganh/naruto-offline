import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ArtLibrary, FACING } from '../src/game/data/art.js';
import { NPC } from '../src/game/data/npcs.js';
import { readBattle, readObject } from './game-client.js';
import { newPlayer, reloadWith, saved, server, toTraining } from './game-player.js';

const player = async (columns = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 20, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
  });
/** Chọn một dòng khi nói chuyện với Gai. Trả về { tell, options: Map: nhãn -> lệnh }. */
async function ask(c, command) {
  c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.GAI].uid, command, input: '' });
  const { tell, options } = await c.json(S2C.NPC_DIALOG);
  return { tell, rows: options.split('<br>').length, options: new Map([...options.matchAll(/<([^<>/]+)\/(@\w+)>/g)].map((m) => [m[1], m[2]])) };
}
async function fight(c, command) {
  c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.GAI].uid, command, input: '' });
  return readBattle(await c.expect(S2C.BATTLE_DATA)).start;
}

describe('thử trận với Gai', () => {
  it('chọn chương, độ khó rồi màn; màn chưa mở cũng đánh được', async () => {
    const c = await player();
    const home = await ask(c, '@call_battleTest');
    assert.deepEqual([...home.options.keys()], ['Chương 1', 'Chương 2', 'Chương 3', 'Trận kế 1-1', 'Ngẫu nhiên', 'Sức quái: ngang bạn']);
    const easy = await ask(c, home.options.get('Chương 2'));
    assert.deepEqual([...easy.options.keys()], ['[1]', '[2]', 'Khó', 'Quay lại']);
    const hard = await ask(c, easy.options.get('Khó'));
    assert.deepEqual([...hard.options.keys()], ['[1]', 'Thường', 'Quay lại']);
    assert.ok([home, easy, hard].every((page) => page.rows <= 3), 'client chỉ hiện ba dòng lựa chọn');
    const { blue } = await fight(c, hard.options.get('[1]'));
    assert.equal(blue.length, 2);
  });

  it('không tốn gì và không có thưởng, xem nhanh cũng miễn phí', async () => {
    const c = await player({ vigour: 0, gold: 0, gift: 0 });
    const before = saved('naruto');
    await fight(c, '@battleTest_fight_0');
    c.send(C2S.BATTLE_SKIP);
    const { award } = await c.json(S2C.AWARD);
    assert.ok(!Number(award.exp) && !Number(award.silver));
    await c.expect(S2C.BATTLE_DATA);
    const after = saved('naruto');
    for (const key of ['exp', 'silver', 'gold', 'gift', 'vigour']) assert.equal(after[key], before[key], key);
    assert.equal(sql("SELECT COUNT(*) AS n FROM character_features WHERE feature = 'raid'").get().n, 0, 'không tính vào phó bản ẩn');
    assert.ok((await ask(c, '@call_battleTest')).options.has('Trận kế 1-2'));
  });

  it('đổi giữa sức ngang người chơi và sức gốc', async () => {
    const c = await player();
    const monster = server.game.data.monsters.get(server.game.data.raids[0].difficulties[0][0].foes[0]);
    const even = await fight(c, '@battleTest_fight_0');
    c.send(C2S.BATTLE_SKIP);
    await c.expect(S2C.BATTLE_DATA);
    assert.ok((await ask(c, '@battleTest_strength')).options.has('Sức quái: gốc'));
    const original = await fight(c, '@battleTest_fight_0');
    assert.equal(original.blue[0].hp, monster.hp);
    assert.notEqual(even.blue[0].hp, original.blue[0].hp);
  });

  it('lệnh lạ thì về trang đầu, trận không có thì thôi', async () => {
    const c = await player();
    for (const command of ['@battleTest_chapter_990', '@battleTest_chapter_09', '@battleTest_x']) assert.ok((await ask(c, command)).options.has('Chương 1'), command);
    c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.GAI].uid, command: '@battleTest_fight_9999', input: '' });
    await c.expect(S2C.CLOSE_NPC_DIALOG);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.BATTLE_DATA));
  });
});

describe('hướng đứng trên bản đồ', () => {
  it('quái chỉ có dáng đứng trong trận thì nhìn ngang về phía người chơi, có hình bản đồ thì nhìn thẳng', async () => {
    const art = new ArtLibrary(server.game.art.dir.replace(/creature$/, ''));
    assert.deepEqual([art.facing(500, true), art.facing(500), art.facing(999_999)], [FACING.LEFT, FACING.RIGHT, FACING.FRONT]);
    const c = await player();
    await toTraining(c);
    const foe = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.ok([FACING.LEFT, FACING.RIGHT].includes(foe.dir), `hướng ${foe.dir}`);
  });
});
