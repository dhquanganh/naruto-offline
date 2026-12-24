import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { SLOT_KEY } from '../src/game/bonds.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ELITE_MATE, MATE, MATE_NEXT } from './fixtures.js';
import { Reader, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved } from './game-player.js';

const player = async ({ mates = [MATE], bonds = null, items = {}, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const mate of mates) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, mate);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (bonds) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'bonds', ?)").run(id, JSON.stringify(bonds));
  });
const flags = (c) => {
  const r = new Reader(c.history.findLast((m) => m.cmd === S2C.BONDS).body);
  return r.list(() => { const b = { id: r.int(), name: r.str(), flag: r.int(), ninjas: r.list(() => [r.int(), r.int()]) }; r.list(() => r.ints(2)); return b; });
};
const act = async (c, cmd, data) => {
  c.send(cmd, data);
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
};
const memberOf = async (c, id) => readRole((await reloadWith(c, 'naruto', () => {})).role).fighters.find((f) => f.id === id);

describe('ràng buộc', () => {
  it('đủ người thì kích hoạt, gắn cho ai người đó tăng chỉ số, mỗi ràng buộc một người', async () => {
    const c = await player();
    assert.deepEqual(flags(c).map((b) => [b.id, b.flag, b.ninjas]), [[1, 1, [[MATE, 2]]], [2, 0, [[MATE, 2], [ELITE_MATE, 1]]]]);
    const before = readRole(c.role).fighters[0];
    assert.deepEqual(before.bonds, [{ use: 0, id: 0 }, { use: -1, id: 0 }, { use: -1, id: 0 }]);
    await act(c, C2S.BOND_USE, { feId: 1, fightId: 1, place: 1 }); // chưa kích hoạt
    await act(c, C2S.BOND_ACTIVATE, { id: 2 }); // chưa đủ người
    await act(c, C2S.BOND_ACTIVATE, { id: 1 });
    await act(c, C2S.BOND_USE, { feId: 1, fightId: 1, place: 1 });
    assert.deepEqual(flags(c).map((b) => b.flag), [2, 0]);
    const again = await reloadWith(c, 'naruto', () => {});
    const hero = readRole(again.role).fighters[0];
    assert.deepEqual([hero.hp - before.hp, hero.bonds[0]], [5000, { use: 1, id: 1 }]);
    await act(again, C2S.BOND_USE, { feId: 1, fightId: MATE, place: 1 });
    const third = await reloadWith(again, 'naruto', () => {});
    assert.deepEqual(readRole(third.role).fighters.map((f) => f.bonds[0].id), [0, 1]);
    await act(third, C2S.BOND_REMOVE, { feId: 1, fightId: MATE });
    assert.equal((await memberOf(third, MATE)).bonds[0].id, 0);
  });

  it('mở ô bằng chứng nhận trước, hết thì trả nguyên bảo', async () => {
    const c = await player({ gold: 200, items: { [SLOT_KEY]: 1 } });
    await act(c, C2S.BOND_SLOT, { fightId: 1, place: 3 }); // phải lần lượt
    await act(c, C2S.BOND_SLOT, { fightId: 1, place: 2 });
    assert.equal(saved('naruto').gold, 200);
    await act(c, C2S.BOND_SLOT, { fightId: 1, place: 3 });
    assert.equal(saved('naruto').gold, 0);
    assert.deepEqual((await memberOf(c, 1)).bonds.map((b) => b.use), [0, 0, 0]);
  });

  it('nhẫn giả thăng cấp vẫn tính vào nhóm và giữ ô của mình', async () => {
    const c = await player({ mates: [MATE_NEXT], bonds: { active: [1], slots: { [MATE]: [1, -1, -1] } } });
    assert.equal(readRole(c.role).fighters[1].bonds[0].id, 1);
    assert.equal(flags(c)[0].flag, 2);
  });
});
