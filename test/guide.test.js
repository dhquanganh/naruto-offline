import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { UI } from '../src/game/data/quests.js';
import { UNLOCKS } from '../src/game/guide.js';
import { MATE, SWORD } from './fixtures.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const lastOf = (c, cmd) => c.history.findLast((m) => m.cmd === cmd);
const opened = (c) => new Map(new Reader(lastOf(c, S2C.OPENED_UIS).body).list((r) => [r.int(), r.list(() => r.int())]));
const hints = (c) => c.history.filter((m) => m.cmd === S2C.SYSTEM_OPENED).map((m) => JSON.parse(m.body).ui);
const beginner = () => newPlayer('naruto', 'naruto', { tutorial: true });
const at = (level) => (id) => sql('UPDATE characters SET level = ? WHERE id = ?').run(level, id);
const seen = (c, system, id) => c.send(C2S.GUIDE_SEEN, { system, id });
const session = () => server.game.sessionOf(saved('naruto').owner_id);

describe('hướng dẫn tân thủ', () => {
  it('nhân vật mới chỉ thấy vài bảng cơ bản; nhân vật cũ thấy hết và không phải xem lại', async () => {
    const c = await beginner();
    await settle(c);
    const uis = opened(c);
    assert.ok([UI.PACKET, UI.ROLE, UI.TASK, UI.SHOP].every((ui) => uis.has(ui)));
    assert.ok(![UI.SKILL, UI.ARENA, UI.ELITE, UI.FORMATION, UI.PET_BAG].some((ui) => uis.has(ui)));
    assert.deepEqual(hints(c), []);
    const old = await reloadWith(c, 'naruto', () => sql("DELETE FROM character_features WHERE feature = 'guide'").run());
    assert.ok(UNLOCKS.every(({ ui }) => opened(old).get(ui).length === 4));
  });

  it('tới cấp thì giới thiệu từng hệ thống, xong cái này mới tới cái kia', async () => {
    const c = await reloadWith(await beginner(), 'naruto', at(9));
    await settle(c);
    assert.deepEqual(hints(c), [UI.RECRUIT], 'chưa có đồng đội nên chưa dạy xếp đội hình');
    session().guide.waiting = null; // hết giờ chờ
    session().guide.check();
    await settle(c);
    assert.deepEqual(hints(c), [UI.RECRUIT, UI.STRENGTHEN]);
    seen(c, 0, UI.STRENGTHEN);
    seen(c, UI.STRENGTHEN, 1);
    await settle(c);
    const again = await reloadWith(c, 'naruto', at(13));
    await settle(again);
    assert.deepEqual([opened(again).get(UI.STRENGTHEN), hints(again)], [[1], [UI.FARM]], 'nhớ bước đã xem');
    assert.ok(opened(again).has(UI.RECRUIT));
  });

  it('dạy cường hóa thì mặc sẵn vũ khí cho người chơi', async () => {
    const c = await reloadWith(await beginner(), 'naruto', (id) => {
      at(9)(id);
      sql('DELETE FROM items').run();
      sql("INSERT OR REPLACE INTO character_features VALUES (?, 'guide', ?)").run(id, JSON.stringify({ opened: [UI.RECRUIT, UI.CLUB], seen: {} }));
      sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, 1)').run(id, SWORD);
    });
    await settle(c);
    assert.deepEqual(hints(c), [UI.STRENGTHEN]);
    assert.equal(sql('SELECT place FROM items WHERE item_id = ?').get(SWORD).place, 'worn');
  });

  it('đồng đội đầu tiên để người chơi tự xếp; vào ải mà chưa xếp thì xếp giúp', async () => {
    const c = await reloadWith(await beginner(), 'naruto', at(6));
    session().team.recruitNow(MATE);
    await settle(c);
    assert.deepEqual(session().team.formation, [1, 0, 0]);
    c.send(C2S.ENTER_STAGE, { id: 131 });
    await settle(c);
    assert.deepEqual(session().team.formation, [1, 0, MATE]);
  });

  it('nhiệm vụ đòi dùng bảng nào thì đợi bảng đó mở', async () => {
    const quests = (c) => c.history.filter((m) => m.cmd === S2C.ADD_TASK).map((m) => new Reader(m.body).int());
    const c = await reloadWith(await beginner(), 'naruto', (id) => {
      at(19)(id);
      for (const quest of [4000, 2, 3, 4, 5]) sql('INSERT OR REPLACE INTO character_quests VALUES (?, ?, 0, 1)').run(id, quest);
      sql("INSERT OR REPLACE INTO character_features VALUES (?, 'guide', ?)").run(id, JSON.stringify({ opened: UNLOCKS.slice(0, UNLOCKS.findIndex((u) => u.ui === UI.ACTIVITY) + 1).map((u) => u.ui), seen: {} }));
    });
    await settle(c);
    const find = () => session().story.log.find(9101);
    assert.equal(find(), undefined);
    session().character.level = 20;
    session().guide.check();
    await settle(c);
    assert.deepEqual([find()?.id, quests(c).includes(9101), hints(c).at(-1)], [9101, true, UI.SKILL]);
  });

  it('lên nhiều cấp một lúc thì mở hết, không bắt xem từng cái; gói sai thì bỏ qua', async () => {
    const c = await reloadWith(await beginner(), 'naruto', at(120));
    await settle(c);
    assert.ok(UNLOCKS.filter((u) => !u.needsMate).every(({ ui }) => opened(c).has(ui)));
    assert.deepEqual(hints(c), []);
    for (const data of [{ system: 'x', id: 1 }, { system: 1, id: 1e9 }, {}]) c.send(C2S.GUIDE_SEEN, data);
    await settle(c);
    assert.deepEqual(session().guide.state.seen, {});
  });
});
