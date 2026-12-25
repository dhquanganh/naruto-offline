import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { stepId } from '../src/game/data/ladder.js';
import { ELITE_MATE, MATE, MATE_NEXT, SCROLL } from './fixtures.js';
import { Reader, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved } from './game-player.js';

const TOP_VIP = 99_999_999;
const FROM = stepId(MATE, 4, 1); // B+1: đã qua 50 bậc C, lên B rồi thêm một bậc
const player = async ({ vip = 0, from = FROM, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 50, silver: 1_000_000, gold: 1000, vip_exp: vip, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const mate of [from, ELITE_MATE]) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, mate);
    const put = (feature, data) => sql('INSERT OR REPLACE INTO character_features VALUES (?, ?, ?)').run(id, feature, JSON.stringify(data));
    put('foster', { [MATE]: [100, 55, 0, 9], [ELITE_MATE]: [200, 0, 0, 0] });
    put('gates', { chakra: 0, shards: 0, gates: { [MATE]: { 0: [2, 500], 3: [0, 10] } }, crystals: [], refiners: [true, false, false, false], serial: 0 });
    put('kekkei', { [MATE]: { level: 5, skills: [1, 0, 0, 0, 0, 0, 0, 0, 0] } });
  });
const feature = (name) => JSON.parse(sql('SELECT data FROM character_features WHERE feature = ?').get(name).data);
const act = async (c, cmd, data) => {
  c.send(cmd, data);
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
};
const owned = () => sql('SELECT ninja_id FROM character_ninjas ORDER BY ninja_id').all().map((r) => r.ninja_id);
const scrolls = () => sql('SELECT SUM(count) AS n FROM items WHERE item_id = ?').get(SCROLL).n;
const pair = { fightid: FROM, inheritid: ELITE_MATE };

describe('truyền thừa nhẫn giả', () => {
  it('cho xem trước điểm bồi dưỡng, phần hoàn trả và giá', async () => {
    const c = await player();
    assert.deepEqual(readRole(c.role).fighters.find((f) => f.id === FROM).foster, [100, 55, 0, 9]);
    await act(c, C2S.INHERIT_INFO, pair);
    const [id, body, ninjutsu, genjutsu, special, chakra, shards, cards, items, silver, gold] = new Reader(c.history.findLast((m) => m.cmd === S2C.INHERIT_INFO).body).ints(11);
    assert.deepEqual([id, body, ninjutsu, genjutsu, special], [FROM, 100, 55, 0, 9]);
    assert.deepEqual([chakra, shards], [1000 + 2000 + 500 + 10, 1 + 2]);
    assert.ok(cards > 0 && items > 0);
    assert.deepEqual([silver, gold], [500_000, 500]);
  });

  it('truyền thừa thường chuyển 80%, người truyền về bậc đầu, huyết kế đổi chỗ', async () => {
    const c = await player();
    await act(c, C2S.INHERIT_INFO, pair);
    const [, , , , , , , cards, items] = new Reader(c.history.findLast((m) => m.cmd === S2C.INHERIT_INFO).body).ints(11);
    await act(c, C2S.INHERIT, { ...pair, inherittype: 1 }); // chưa đủ VIP
    await act(c, C2S.INHERIT, { ...pair, inherittype: 0 });
    assert.deepEqual(feature('foster'), { [ELITE_MATE]: [240, 44, 0, 7] }, 'thể thuật chỉ còn thiếu 50 điểm nên nhận 80% của 50');
    assert.deepEqual([feature('gates').gates, feature('gates').chakra, feature('gates').shards], [{}, Math.floor(3510 * 0.8), 2]);
    assert.deepEqual([feature('kekkei')[ELITE_MATE].level, feature('kekkei')[MATE].level], [5, 0]);
    assert.deepEqual(owned(), [ELITE_MATE, MATE]);
    assert.deepEqual([saved('naruto').silver, saved('naruto').gold, saved('naruto').cards], [500_000, 1000, Math.floor(cards * 0.8)]);
    assert.equal(scrolls(), Math.floor(items * 0.8));
    assert.ok(c.history.some((m) => m.cmd === S2C.INHERITED));
  });

  it('truyền thừa hoàn mỹ chuyển trọn vẹn, trả bằng nguyên bảo', async () => {
    const c = await player({ vip: TOP_VIP });
    await act(c, C2S.INHERIT, { ...pair, inherittype: 1 });
    assert.deepEqual(feature('foster'), { [ELITE_MATE]: [250, 55, 0, 9] });
    assert.deepEqual([feature('gates').chakra, saved('naruto').gold, saved('naruto').silver], [3510, 500, 1_000_000]);
  });

  it('không nhận: chưa đủ cấp, hạng C, cùng một người, người chưa có, thiếu bạc', async () => {
    const refused = async (c, data) => {
      await act(c, C2S.INHERIT, { inherittype: 0, ...data });
      assert.ok(!c.history.some((m) => m.cmd === S2C.INHERITED), JSON.stringify(data));
    };
    const poor = await player({ silver: 499_999 });
    for (const data of [pair, { fightid: FROM, inheritid: FROM }, { fightid: FROM, inheritid: 1 }, { fightid: MATE_NEXT, inheritid: ELITE_MATE }, {}]) await refused(poor, data);
    const young = await reloadWith(poor, 'naruto', () => sql('UPDATE characters SET level = 49, silver = 1000000').run());
    await refused(young, pair);
    const plain = await reloadWith(young, 'naruto', () => {
      sql('UPDATE characters SET level = 60').run();
      sql('UPDATE character_ninjas SET ninja_id = ? WHERE ninja_id = ?').run(MATE, FROM);
    });
    await refused(plain, { fightid: MATE, inheritid: ELITE_MATE });
  });
});
