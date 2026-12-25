import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { Bonds, SLOT_KEY } from '../src/game/bonds.js';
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
    assert.deepEqual(flags(c).map((b) => b.flag), [2, 0]);
    await act(c, C2S.BOND_USE, { feId: 1, fightId: 1, place: 1 });
    assert.deepEqual(flags(c).map((b) => b.flag), [3, 0], 'đang gắn thì hiện nút Đang dùng');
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
    assert.equal(flags(c)[0].flag, 3);
  });

  it('gắn hay gỡ thì gửi danh sách trước, rồi gói đổi đúng người đó', async () => {
    const c = await player({ bonds: { active: [1], slots: {} } });
    for (const [cmd, id] of [[C2S.BOND_USE, 1], [C2S.BOND_REMOVE, 1]]) {
      c.history.length = 0;
      await act(c, cmd, { feId: 1, fightId: id, place: 1 });
      const order = c.history.map((m) => m.cmd).filter((cmd_) => [S2C.BONDS, S2C.FIGHTER].includes(cmd_));
      assert.deepEqual(order, [S2C.BONDS, S2C.FIGHTER]);
    }
  });

  it('mất một đồng hành trong nhóm thì buff tắt, có lại thì bật tiếp', async () => {
    const bonds = { active: [2], slots: { 1: [2, -1, -1] } };
    const c = await player({ mates: [MATE, ELITE_MATE], bonds });
    const full = readRole(c.role).fighters[0].hp;
    assert.equal(flags(c)[1].flag, 3);
    const alone = await reloadWith(c, 'naruto', () => sql('DELETE FROM character_ninjas WHERE ninja_id = ?').run(ELITE_MATE));
    assert.deepEqual([full - readRole(alone.role).fighters[0].hp, flags(alone)[1].flag], [5000, 0]);
    const back = await reloadWith(alone, 'naruto', (id) => sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, ELITE_MATE));
    assert.deepEqual([readRole(back.role).fighters[0].hp, flags(back)[1].flag], [full, 3]);
  });

  it('khống chế và câm lặng thành tỉ lệ lúc ra trận', () => {
    const state = { active: [1], slots: { 1: [1, -1, -1] } };
    const data = { bonds: new Map([[1, { id: 1, ninjas: [MATE], props: [{ type: 1101, value: 2500 }, { type: 3, value: 25_000 }] }]]) };
    const bonds = new Bonds({ features: { get: () => state }, team: { owned: new Set([MATE]) }, game: { data, recruitable: { familyOf: (id) => id } } });
    assert.deepEqual([bonds.traitsOf(1), bonds.bonusOf(1)], [[{ controlHit: 0.25 }], { hp: 25_000 }]);
  });
});
