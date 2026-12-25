import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { Kekkei } from '../src/game/kekkei.js';
import { Talents } from '../src/game/talents.js';
import { ELITE_MATE, MATE, MATE_NEXT } from './fixtures.js';
import { Reader, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const NONE = Array(9).fill(0);
const player = async ({ mates = [], kekkei = null, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 70, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const mate of mates) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, mate);
    if (kekkei) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'kekkei', ?)").run(id, JSON.stringify(kekkei));
  });
const act = async (c, cmd, data = {}) => {
  c.send(cmd, data);
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
};
const last = (c, cmd) => new Reader(c.history.findLast((m) => m.cmd === cmd).body);
const readInfo = (r) => ({ id: r.int(), level: r.int(), points: r.int(), arcana: r.int(), exp: r.str() });
const readSkills = (r) => r.list(() => [r.int(), r.list(() => r.ints(2)[1])]);
const hpOf = (c, id) => readRole(c.role).fighters.find((f) => f.id === id).hp;

describe('huyết kế giới hạn', () => {
  it('lên cấp tốn kinh nghiệm và bí kỹ, giá hiện theo bảng của game', async () => {
    const c = await player({ mates: [MATE], exp: 3_500_000, arcana: 45 });
    assert.deepEqual(last(c, S2C.KEKKEI_INFO).list(() => 0).length, 2, 'gửi ngay lúc vào game cho cả đội');
    await act(c, C2S.KEKKEI_OPEN);
    assert.deepEqual(readSkills(last(c, S2C.KEKKEI_SKILLS)), [[1, NONE], [MATE, NONE]]);
    await act(c, C2S.KEKKEI_LEVEL_UP, { id: MATE });
    assert.deepEqual(readInfo(last(c, S2C.KEKKEI_LEVEL)), { id: MATE, level: 1, points: 1, arcana: 3500, exp: '2500000' });
    await act(c, C2S.KEKKEI_LEVEL_UP, { id: MATE });
    await act(c, C2S.KEKKEI_LEVEL_UP, { id: MATE }); // còn 500.000 kinh nghiệm, không đủ
    await act(c, C2S.KEKKEI_LEVEL_UP, { id: ELITE_MATE }); // chưa có người này
    assert.equal(readInfo(last(c, S2C.KEKKEI_LEVEL)).level, 2);
    assert.deepEqual([saved('naruto').exp, saved('naruto').arcana], [500_000, 15]);
  });

  it('chưa đủ cấp nhân vật thì không lên được, và dừng ở cấp client cho phép', async () => {
    const low = await player({ level: 69, exp: 9_000_000, arcana: 9000 });
    await act(low, C2S.KEKKEI_LEVEL_UP, { id: 1 });
    assert.equal(saved('naruto').arcana, 9000);
    const session = { character: { level: 120, exp: 1e9, arcana: 1e9 }, features: { get: (_, d) => d, set() {} }, game: server.game, send() {}, team: { owned: new Set(), pay: () => true, sendMember() {} } };
    const kekkei = new Kekkei(session);
    for (let i = 0; i < 30; i += 1) kekkei.levelUp({ id: 1 });
    assert.equal(kekkei.levelOf(1), 11);
  });

  it('mỗi cấp một điểm, nâng kỹ năng theo đúng điều kiện, trả 50 nguyên bảo để đặt lại', async () => {
    const c = await player({ gold: 60, kekkei: { 1: { level: 3, skills: NONE } } });
    const before = hpOf(c, 1);
    await act(c, C2S.KEKKEI_SKILL_UP, { fightid: 1, type: 4 }); // kỹ năng phụ đòi kỹ năng chính cấp 1
    for (const type of [0, 0, 0, 4, 4, 99]) await act(c, C2S.KEKKEI_SKILL_UP, { fightid: 1, type }); // chính cấp 3 đòi huyết kế cấp 5
    assert.deepEqual(readSkills(last(c, S2C.KEKKEI_SKILLS)), [[1, [2, 0, 0, 0, 1, 0, 0, 0, 0]]]);
    assert.equal(readInfo(last(c, S2C.KEKKEI_LEVEL)).points, 0);
    const again = await reloadWith(c, 'naruto', () => {});
    assert.equal(hpOf(again, 1) - before, 2000);
    await act(again, C2S.KEKKEI_RESET, { fightid: 1 });
    await act(again, C2S.KEKKEI_RESET, { fightid: 1 }); // không còn gì để đặt lại
    assert.deepEqual([readInfo(last(again, S2C.KEKKEI_LEVEL)).points, saved('naruto').gold], [3, 10]);
  });

  it('kỹ năng ghi "chỉ trong PvP" chỉ có tác dụng khi đấu với bot', () => {
    const state = { 1: { level: 9, skills: [1, 1, 1, 1, 1, 1, 1, 1, 1] } };
    const kekkei = new Kekkei({ features: { get: () => state }, game: server.game, character: {} });
    const keys = (pvp) => kekkei.traitsOf(1, pvp).flatMap(Object.keys);
    assert.deepEqual(keys(false), ['regenChakra', 'cooldownCut', 'controlHit', 'resistControl', 'silenceHit', 'resistSilence']);
    assert.deepEqual(keys(true).filter((k) => !keys(false).includes(k)), ['hpRate', 'healRate', 'passiveChance', 'skillTaken']);
  });
});

describe('thiên phú theo đồng hành sở hữu', () => {
  const kekkei = { [ELITE_MATE]: { level: 2, skills: NONE } };

  it('phải đủ người, đủ bậc và đủ cấp huyết kế thì mới có tác dụng', async () => {
    let c = await player();
    const hp = async ({ mates, kekkei: levels = {} }) => {
      c = await reloadWith(c, 'naruto', (id) => {
        sql('DELETE FROM character_ninjas WHERE character_id = ?').run(id);
        for (const mate of mates) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, mate);
        sql("INSERT OR REPLACE INTO character_features VALUES (?, 'kekkei', ?)").run(id, JSON.stringify(levels));
      });
      return hpOf(c, ELITE_MATE);
    };
    const plain = await hp({ mates: [ELITE_MATE] });
    assert.equal(await hp({ mates: [ELITE_MATE], kekkei }), plain, 'thiếu người');
    assert.equal(await hp({ mates: [ELITE_MATE, MATE], kekkei }), plain, 'có người nhưng chưa đủ bậc');
    assert.equal(await hp({ mates: [ELITE_MATE, MATE_NEXT] }), plain, 'huyết kế chưa đủ cấp');
    assert.equal(await hp({ mates: [ELITE_MATE, MATE_NEXT], kekkei }), Math.round(plain * 1.5));
  });

  it('báo thiên phú vừa bật, mỗi cái một lần', () => {
    const notices = [];
    let sent = 0;
    const { ninjas } = server.game.data;
    const owned = new Set([ELITE_MATE, MATE]);
    const session = {
      game: server.game, kekkei: { levelOf: () => 2, send() { sent += 1; } }, notifyLater: (title, text) => notices.push(text),
      team: { owned, recordOf: (id) => ninjas.get(id === 1 ? 2 : id), nameOf: (id) => `Người ${id}` },
    };
    const talents = new Talents(session);
    talents.check();
    owned.delete(MATE);
    owned.add(MATE_NEXT);
    talents.check();
    talents.check();
    assert.deepEqual([notices, sent], [[`Người ${ELITE_MATE}: Thiên phú 4002`], 1]);
  });
});
