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
const say = (c, command) => c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.GAI].uid, command, input: '' });

describe('thử trận với Gai', () => {
  it('chỉ có một bao cát máu trên 200 triệu, đánh thường và đánh rất nhẹ', async () => {
    const c = await player();
    say(c, '@call_battleTest');
    const { options } = await c.json(S2C.NPC_DIALOG);
    assert.equal(options, '<Đánh thử/@battleTest_start>');
    say(c, '@battleTest_start');
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.deepEqual(start.blue.map((f) => [f.name, f.hp > 200_000_000, f.level, f.skills]), [['Bao cát', true, 20, []]]);
    const session = server.game.sessionOf(saved('naruto').userId ?? sql('SELECT id FROM users').get().id);
    const [hero] = session.battle.teams.red;
    assert.deepEqual(session.battle.drains, { red: false, blue: true });
    const hits = [];
    for (let i = 0; i < 40; i += 1) hits.push(...session.battle.nextTurn().action.suites.flat().filter((f) => f.kind === 'injured' && f.red).map((f) => f.damage));
    assert.ok(hits.length > 10 && hits.every((d) => d < hero.maxHp * 0.02), `${hits.slice(0, 5)} trên ${hero.maxHp}`);
  });

  it('không tốn gì, không có thưởng, xem nhanh miễn phí, xong thì báo sát thương', async () => {
    const c = await player({ vigour: 0, gold: 0, gift: 0 });
    const before = saved('naruto');
    say(c, '@battleTest_start');
    await c.expect(S2C.BATTLE_DATA);
    c.send(C2S.BATTLE_SKIP);
    const { award } = await c.json(S2C.AWARD);
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 0, 'hết lượt thì không báo thua');
    assert.ok(!Number(award.exp) && !Number(award.silver));
    c.send(C2S.BATTLE_CANCEL);
    const { title, tell } = await c.json(S2C.MESSAGE_BOX);
    assert.equal(title, 'Kết quả thử trận');
    assert.match(tell, /gây [\d.]+ sát thương trong 500 hiệp, trung bình [\d.]+ mỗi hiệp/);
    const after = saved('naruto');
    for (const key of ['exp', 'silver', 'gold', 'gift', 'vigour']) assert.equal(after[key], before[key], key);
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
