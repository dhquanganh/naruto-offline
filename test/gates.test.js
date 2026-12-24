import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { MAX_CRYSTALS, gateLimit } from '../src/game/gates.js';
import { readGatesChange, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved } from './game-player.js';
import { MATE, MATE_NEXT } from './fixtures.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'gates'").get().data);
const player = async ({ level = 40, silver = 0, vipExp = 0, gates = null, mate = false } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    sql('UPDATE characters SET level = ?, silver = ?, vip_exp = ? WHERE id = ?').run(level, silver, vipExp, id);
    if (mate) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, MATE);
    if (gates) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'gates', ?)").run(id, JSON.stringify({ chakra: 0, shards: 0, gates: {}, crystals: [], refiners: [true, false, false, false], serial: 0, ...gates }));
  });
const gate = async (c, cmd, pos, fightid = 1) => {
  c.send(cmd, { fightid, bamenelspos: pos });
  return readGatesChange(await c.expect(S2C.GATES));
};
/** Gửi lệnh mà server phải bỏ qua. */
const ignored = async (c, cmd, data) => {
  c.send(cmd, data);
  c.send(C2S.FURNACE);
  await c.expect(S2C.FURNACE);
  assert.ok(!c.inbox.some((m) => m.cmd === S2C.GATES));
};

describe('bát môn', () => {
  it('cứ 10 cấp mở thêm một cổng, tối đa tám', () => {
    assert.deepEqual([1, 29, 30, 39, 40, 99, 100, 120].map(gateLimit), [0, 0, 1, 1, 2, 7, 8, 8]);
  });

  it('mở cổng, tu luyện từng 1000, đổ đầy, lên hạng', async () => {
    const c = await player({ gates: { chakra: 2500, shards: 1 } });
    const plain = readRole(c.role).fighters[0];
    assert.deepEqual([plain.gates.left, plain.gates.gates.length], [2, 8]);
    const opened = await gate(c, C2S.GATE_OPEN, 2);
    assert.deepEqual([opened.left, opened.gates[2].state, opened.gates[2].value], [1, 2, 60]);
    assert.deepEqual(await c.json(S2C.GATE_OPENED), { fightid: 1, bamenelspos: 2, rst: 1 });
    const full = await gate(c, C2S.GATE_TRAIN, 2);
    assert.deepEqual([full.gates[2].exp, full.gates[2].need], [1000, 1000]);
    const next = await gate(c, C2S.GATE_RANK_UP, 2);
    assert.deepEqual([next.gates[2].rank, next.gates[2].exp, next.gates[2].value], [1, 0, 120]);
    const rest = await gate(c, C2S.GATE_TRAIN_ALL, 2);
    assert.equal(rest.gates[2].exp, 1500, 'hết năng lượng thì dừng');
    assert.deepEqual([state().chakra, state().shards], [0, 0]);
    await gate(c, C2S.GATE_OPEN, 0);
    for (const [cmd, data] of [[C2S.GATE_OPEN, { fightid: 1, bamenelspos: 5 }], [C2S.GATE_OPEN, { fightid: 1, bamenelspos: 8 }], [C2S.GATE_TRAIN, { fightid: 1, bamenelspos: 4 }], [C2S.GATE_RANK_UP, { fightid: 1, bamenelspos: 2 }], [C2S.GATE_OPEN, { fightid: MATE, bamenelspos: 1 }]]) await ignored(c, cmd, data);
    const again = await reloadWith(c, 'naruto', () => {});
    const after = readRole(again.role).fighters[0];
    assert.equal(after.defense - plain.defense, 30);
  });

  it('thăng cấp nhẫn giả thì giữ nguyên các cổng', async () => {
    let c = await player({ mate: true });
    await gate(c, C2S.GATE_OPEN, 3, MATE);
    c = await reloadWith(c, 'naruto', () => sql('UPDATE character_ninjas SET ninja_id = ?').run(MATE_NEXT));
    assert.equal(readRole(c.role).fighters[1].gates.gates[3].state, 2);
  });
});

describe('luyện tinh thể', () => {
  const furnace = async (c, cmd = C2S.FURNACE, data = {}) => {
    c.send(cmd, data);
    return c.json(S2C.FURNACE);
  };

  it('mỗi ngày một lượt miễn phí, sau đó tốn bạc; chỉ nhờ được người đang có mặt', async () => {
    const c = await player({ silver: 8000 });
    assert.deepEqual((await furnace(c)).npcstate, [1, 0, 0, 0]);
    assert.equal((await furnace(c, C2S.REFINE_CRYSTAL, { npcid: 0 })).freeclicknum, 0);
    assert.equal(saved('naruto').silver, 8000);
    assert.equal((await furnace(c, C2S.REFINE_CRYSTAL, { npcid: 0 })).sparlist.length, 2);
    assert.equal(saved('naruto').silver, 0);
    for (const npcid of [0, 3, 9, 'a']) assert.equal((await furnace(c, C2S.REFINE_CRYSTAL, { npcid })).sparlist.length, 2);
  });

  it('luyện liên tục tới khi đầy, rồi lấy hết', async () => {
    const c = await player({ silver: 50_000_000 });
    const { sparlist } = await furnace(c, C2S.REFINE_AUTO);
    await c.expect(S2C.REFINE_STOPPED);
    assert.equal(sparlist.length, MAX_CRYSTALS);
    assert.ok(sparlist.every((s) => s.type === 9 && s.id >= 120_000 && s.id <= 120_005));
    const [first] = sparlist;
    c.send(C2S.CRYSTAL_SELL, { guid: first.guid });
    assert.deepEqual(await c.json(S2C.CRYSTAL_SOLD), { guid: first.guid, rst: true });
    c.send(C2S.CRYSTAL_SELL, { guid: first.guid });
    assert.equal((await c.json(S2C.CRYSTAL_SOLD)).rst, false);
    c.send(C2S.CRYSTAL_PICK, { guid: sparlist[1].guid });
    assert.equal((await c.json(S2C.CRYSTAL_PICKED)).rst, true);
    assert.deepEqual((await furnace(c, C2S.CRYSTAL_PICK_ALL)).sparlist, []);
    const expected = sparlist.slice(1).reduce((sum, s) => [sum[0] + s.sp.chakela, sum[1] + s.sp.fragment], [0, 0]);
    assert.deepEqual([state().chakra, state().shards], expected);
  });

  it('luyện nhanh chỉ dành cho VIP 4, mỗi lượt một triệu bạc', async () => {
    let c = await player({ silver: 5_000_000 });
    c.send(C2S.REFINE_FAST, { round: 2 });
    await c.expect(S2C.MESSAGE_BOX);
    assert.equal(saved('naruto').silver, 5_000_000);
    c = await reloadWith(c, 'naruto', (id) => sql('UPDATE characters SET vip_exp = 99999 WHERE id = ?').run(id));
    c.send(C2S.REFINE_FAST, { round: 2 });
    await c.expect(S2C.MESSAGE_BOX);
    assert.equal(saved('naruto').silver, 3_000_000);
    const { chakra, shards } = state();
    assert.ok(chakra >= 4000 && chakra <= 6000 && shards >= 2 && shards <= 10);
  });
});
