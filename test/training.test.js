import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { JADE, fosterCap, fosterPrice } from '../src/game/foster.js';
import { Gestures, SEAL_CARD, gesturePrice, hitArcana, starArcana } from '../src/game/gestures.js';
import { MATE } from './fixtures.js';
import { readRole } from './game-client.js';
import { newPlayer, reloadWith, saved } from './game-player.js';

const player = async ({ items = {}, mate = false, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (mate) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, MATE);
  });
const count = (item) => sql('SELECT count FROM items WHERE item_id = ?').get(item)?.count ?? 0;

describe('kết ấn', () => {
  const roll = async (c) => {
    c.send(C2S.GESTURE_ROLL);
    return c.json(S2C.GESTURES);
  };

  it('năm lượt miễn phí, rồi tới thẻ ấn chú, rồi tới tiền', async () => {
    const c = await player({ gold: 1, items: { [SEAL_CARD]: 1 } });
    c.send(C2S.GESTURES);
    const first = await c.json(S2C.GESTURES);
    assert.match(first.ug, /^[a-l]{2}$/);
    assert.deepEqual([first.fg, first.ugc], ['', 0]);
    for (let i = 1; i <= 5; i += 1) {
      const { fg, ugc } = await roll(c);
      assert.match(fg, /^[a-l]{3}$/);
      assert.equal(ugc, i);
    }
    assert.equal((await roll(c)).ugc, 5);
    assert.deepEqual([count(SEAL_CARD), saved('naruto').gold], [0, 1]);
    assert.equal((await roll(c)).ugc, 6);
    assert.equal(saved('naruto').gold, 0);
    c.send(C2S.GESTURE_ROLL); // hết tiền
    c.send(C2S.GESTURES);
    assert.equal((await c.json(S2C.GESTURES)).ugc, 6);
    assert.deepEqual([0, 4, 5, 100].map(gesturePrice), [1, 1, 2, 10]);
  });

  it('đủ ô thì lên sao và thưởng bí kỹ, đủ năm sao thì hết vòng', () => {
    const rewards = [];
    const used = {};
    const session = {
      character: { level: 60 }, game: { itemMsg: {} }, send() {}, reward: (r) => rewards.push(r.arcana), wallet: { perk: (code) => (code === 20 ? 1 : 1000) }, team: { inventory: { count: () => 0 }, pay: () => false, sendWallet() {} },
      features: { get: (_, state) => state, set() {}, used: (key) => used[key] ?? 0, use: (key) => { used[key] = (used[key] ?? 0) + 1; } },
    };
    const g = new Gestures(session, { random: () => 0.1 }); // ấn nào cũng trúng
    let rolls = 0;
    while (g.roll()) rolls += 1;
    assert.equal(rolls, 2 + 3 + 4 + 5 + 6);
    assert.equal(rewards.length, rolls);
    assert.equal(rewards.reduce((a, b) => a + b), [1, 2, 3, 4, 5].reduce((sum, star) => sum + starArcana(star) + (star + 1) * hitArcana(star), 0));
    assert.deepEqual([g.state.stars.length, g.state.lit], [1, 0]);
  });

  it('kết ấn nhanh tự dừng khi hết lượt', async () => {
    const c = await player();
    c.send(C2S.GESTURE_FAST);
    assert.equal((await c.expect(S2C.GESTURE_FAST))[0], 1);
    assert.equal((await c.expect(S2C.GESTURE_FAST))[0], 0);
    c.send(C2S.GESTURES);
    assert.equal((await c.json(S2C.GESTURES)).ugc, 5);
  });
});

describe('bồi dưỡng', () => {
  const total = ({ fpc, fmc, fcc, fsc }) => fpc + fmc + fcc + fsc;

  it('tốn một Ngọc xanh, thuộc tính tăng và giữ lại khi vào lại', async () => {
    const c = await player({ items: { [JADE]: 2 }, mate: true });
    c.send(C2S.FOSTER_INFO, { fighterId: MATE });
    const info = await c.json(S2C.FOSTER_INFO);
    assert.deepEqual([info.traininfo.fighterId, total(info.traininfo), info.favor.id], [MATE, 0, JADE]);
    c.send(C2S.FOSTER, { fighterId: MATE });
    const { traininfo } = await c.json(S2C.FOSTER_RESULT);
    assert.ok(total(traininfo) >= 1 && total(traininfo) <= 8);
    assert.equal(count(JADE), 1);
    const again = await reloadWith(c, 'naruto', () => {});
    again.send(C2S.FOSTER_INFO, { fighterId: MATE });
    assert.deepEqual((await again.json(S2C.FOSTER_INFO)).traininfo, traininfo);
  });

  it('trả bằng nguyên bảo thì cả bốn tăng 3, giá tăng dần; hết tiền thì thôi', async () => {
    const c = await player({ gold: 16 });
    const before = readRole(c.role).fighters[0].chakra;
    c.send(C2S.FOSTER, { fighterId: 1, type: 1 });
    assert.equal(total((await c.json(S2C.FOSTER_RESULT)).traininfo), 12);
    c.send(C2S.FOSTER, { fighterId: 1, type: 1 });
    c.send(C2S.FOSTER, { fighterId: 1, type: 1 });
    assert.equal(total((await c.json(S2C.FOSTER_RESULT)).traininfo), 24);
    assert.ok(before > 0);
    assert.equal(saved('naruto').gold, 1);
    assert.deepEqual([fosterPrice(0), fosterPrice(100), fosterCap(60)], [5, 50, 300]);
  });
});
