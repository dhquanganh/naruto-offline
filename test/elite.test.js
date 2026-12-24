import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ELITES } from '../src/game/data/elites.js';
import { EliteTrials, foesPerRound } from '../src/game/elite.js';
import { ELITE_MATE as RECRUIT } from './fixtures.js';
import { readBattle, readCatalog, readElites, readEliteSweep, readTaskList } from './game-client.js';
import { newPlayer, reloadWith, server } from './game-player.js';

const [KABUTO, KONOHAMARU] = ELITES;
const NEXT = 2;
const BEATEN = 1;

const today = () => new Date().toLocaleDateString('sv');
/** Người chơi ở một cấp, có thể đang dở phó bản: elites = { mã: [đã qua, đã nhận, từng qua trọn] }. */
async function player({ level = 30, elites = {}, day = today(), gold = 5000, silver = 0, fame = 0, resets = 0 } = {}) {
  const c = await newPlayer('naruto');
  return reloadWith(c, 'naruto', (id) => {
    sql('UPDATE characters SET level = ?, gold = ?, silver = ?, fame = ? WHERE id = ?').run(level, gold, silver, fame, id);
    sql('INSERT OR REPLACE INTO character_elite_days VALUES (?, ?, ?)').run(id, day, resets);
    for (const [elite, [cleared, claimed, passed]] of Object.entries(elites)) {
      sql('INSERT INTO character_elites VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, Number(elite), cleared, claimed, passed, '[]', '[]');
    }
  });
}
const info = async (c) => {
  c.send(C2S.ELITE_INFO, {});
  return readElites(await c.expect(S2C.ELITE_INFO));
};
const row = () => sql('SELECT elite_id AS id, cleared, claimed, passed FROM character_elites ORDER BY elite_id').all().map((r) => Object.values(r));
const wallet = () => ({ ...sql('SELECT gold, silver, fame FROM characters').get() });
/** Đánh cửa kế tiếp và xem kết quả nhanh. */
async function fight(c, id) {
  c.send(C2S.ELITE_FIGHT, { id });
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  await c.expect(S2C.AWARD);
  return { start, result: readBattle(await c.expect(S2C.BATTLE_DATA)).result.result };
}
const roundsOf = (elite) => server.game.data.elites.get(elite.id).length;

describe('phó bản tinh anh', () => {
  it('11 phó bản, mỗi cửa một tới ba đối thủ, ai cũng gặp đúng một lần', () => {
    assert.equal(ELITES.length, 11);
    assert.deepEqual(ELITES.flatMap((e) => e.foes), Array.from({ length: 162 }, (_, i) => 10_000 + i), 'các nhóm đối thủ nối liền nhau');
    for (const e of ELITES) {
      const per = foesPerRound(e.foes.length, roundsOf(e));
      assert.equal(per.reduce((a, b) => a + b), e.foes.length, e.name);
      assert.ok(per.every((n) => n >= 1 && n <= 3), e.name);
    }
  });

  it('gửi đủ danh sách, chỉ phó bản tới lượt mới có đối thủ đã chọn', async () => {
    const c = await player({ level: 40 });
    assert.ok(c.history.some((m) => m.cmd === S2C.VIP), 'client cần gói này mới cho đặt lại');
    const { elites, resets } = await info(c);
    assert.deepEqual([elites.length, resets], [11, 0]);
    assert.deepEqual(elites.map((e) => e.open), ELITES.map((e) => e.level <= 40));
    const [first, second] = elites;
    assert.deepEqual([first.id, first.name, first.level, first.seq, first.canSweep], [1, 'Kabuto', 25, 1, false]);
    assert.deepEqual(first.foes.map((f) => f.id), KABUTO.foes);
    assert.equal(first.foes.filter((f) => f.state === NEXT).length, 1);
    assert.ok(second.foes.every((f) => f.state === 0), 'chưa xong phó bản trước');
    const again = await info(c);
    assert.deepEqual(again.elites[0].foes, first.foes, 'mở lại bảng không quay lại đối thủ');
  });

  it('số món thưởng không đổi và không quá bốn ô, dù còn thưởng gấp ba hay không', async () => {
    const c = await player({ level: 39, elites: { 1: [6, 7, 1], 2: [0, 0, 0] } });
    const { elites } = await info(c);
    assert.deepEqual(elites.map((e) => e.passPrize.slots), Array(11).fill(4));
    assert.ok(elites.every((e) => e.prizes.every((p) => p.slots === 3)));
    const markers = elites.map((e, i) => e.passPrize.award.items.some((item) => item.id === ELITES[i].bonusItem));
    assert.deepEqual(markers, ELITES.map((e) => e.id !== 1));
  });

  it('đánh, nhận thưởng rồi mới được đánh tiếp', async () => {
    const c = await player({ level: 39 });
    const chosen = (await info(c)).elites[0].foes.find((f) => f.state === NEXT).id;
    c.send(C2S.ELITE_CLAIM, { id: 1, seq: 1 });
    const { start, result } = await fight(c, 1);
    assert.deepEqual([start.bg, start.blue.length, result], [KABUTO.background, 1, 0]);
    const after = (await info(c)).elites[0];
    assert.equal(after.seq, 2);
    assert.equal(after.foes.find((f) => f.id === chosen).state, BEATEN);
    c.send(C2S.ELITE_FIGHT, { id: 1 });
    const { silver } = wallet();
    c.send(C2S.ELITE_CLAIM, { id: 1, seq: 2 });
    c.send(C2S.ELITE_CLAIM, { id: 1, seq: 1 });
    assert.deepEqual(readElites(await c.expect(S2C.ELITE_INFO)).elites[0].prizes.map((p) => p.taken), [true, false, false, false, false, false]);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.BATTLE_DATA), 'chưa nhận thưởng cửa trước');
    assert.ok(wallet().silver > silver);
    c.send(C2S.ELITE_CLAIM, { id: 1, seq: 1 });
    await info(c);
    assert.deepEqual(row(), [[1, 1, 1, 0]]);
  });

  it('cửa cuối có boss và hai người nữa; thua thì không mất gì', async () => {
    const c = await player({ level: 25, elites: { 1: [5, 5, 0] } });
    const foes = (await info(c)).elites[0].foes.filter((f) => f.state === NEXT).map((f) => f.id);
    assert.deepEqual([foes.length, foes.includes(KABUTO.foes.at(-1))], [3, true]);
    const power = KABUTO.power;
    KABUTO.power = 1e4;
    try {
      const { start, result } = await fight(c, 1);
      assert.equal(start.blue.length, 3);
      assert.notEqual(result, 0);
    } finally {
      KABUTO.power = power;
    }
    assert.deepEqual(row(), [[1, 5, 5, 0]]);
  });

  it('qua trọn lần đầu trước hạn cấp thì thưởng gấp ba và mở khóa đồng đội', async () => {
    const c = await player({ level: 39, elites: { 1: [6, 6, 0] }, silver: 50_000, fame: 5000 });
    c.send(C2S.RECRUIT_LIST, {});
    const unlocked = async () => readCatalog(await c.expect(S2C.NINJA_CATALOG)).find((n) => n.id === RECRUIT).unlocked;
    assert.equal(await unlocked(), false);
    c.send(C2S.RECRUIT, { fightid: RECRUIT, buytype: 0 });
    const triple = (await info(c)).elites[0].passPrize.award.silver;
    c.send(C2S.ELITE_CLAIM, { id: 1, seq: 0 });
    assert.equal(await unlocked(), true);
    const done = readElites(await c.expect(S2C.ELITE_INFO)).elites[0];
    assert.deepEqual([done.done, done.passed, Number(triple) / Number(done.passPrize.award.silver)], [true, true, 3]);
    c.send(C2S.RECRUIT, { fightid: RECRUIT, buytype: 0 });
    await c.expect(S2C.RECRUIT_RESULT);
    assert.deepEqual(sql('SELECT ninja_id AS id FROM character_ninjas').all().map((r) => r.id), [RECRUIT]);
  });

  it('càn quét phó bản từng qua trọn, theo đúng thứ tự', async () => {
    const c = await player({ level: 39, elites: { 1: [2, 1, 1], 2: [0, 0, 1] } });
    c.send(C2S.ELITE_SWEEP, { id: 2 });
    c.send(C2S.ELITE_SWEEP, { id: 1 });
    const start = readEliteSweep(await c.expect(S2C.ELITE_SWEEP_STARTED));
    assert.deepEqual(start, { id: 1, left: 4, seconds: 0, round: 3, next: { id: 2, left: 6, name: KONOHAMARU.name } });
    await c.expect(S2C.ELITE_SWEEP_STOPPED);
    const count = (cmd) => c.history.filter((m) => m.cmd === cmd).length;
    assert.deepEqual([count(S2C.ELITE_SWEEP_SPOILS), count(S2C.ELITE_SWEEP_PRIZE)], [4, 6], 'bốn cửa còn lại, cộng thưởng chưa nhận và thưởng cuối');
    const { elites } = readElites(await c.expect(S2C.ELITE_INFO));
    assert.deepEqual([elites[0].done, elites[1].canSweep], [true, true]);
    c.send(C2S.ELITE_SWEEP, { id: 1 });
    await info(c);
    assert.equal(count(S2C.ELITE_SWEEP_STARTED), 1, 'mỗi ngày một lượt');
  });

  it('đặt lại tốn vàng tăng dần, còn thưởng chưa nhận thì không cho', async () => {
    const c = await player({ level: 39, elites: { 1: [6, 7, 1], 2: [1, 0, 0] }, gold: 350 });
    c.send(C2S.ELITE_RESET, { id: 0 });
    assert.equal((await info(c)).resets, 0);
    c.send(C2S.ELITE_CLAIM, { id: 2, seq: 1 });
    await c.expect(S2C.ELITE_INFO);
    c.send(C2S.ELITE_RESET, { id: 0 });
    const reset = readElites(await c.expect(S2C.ELITE_INFO));
    assert.deepEqual([reset.resets, reset.elites[0].seq, reset.elites[0].passed, wallet().gold], [1, 1, true, 250]);
    c.send(C2S.ELITE_RESET, { id: 0 });
    await c.expect(S2C.ELITE_INFO);
    assert.equal(wallet().gold, 50);
    c.send(C2S.ELITE_RESET, { id: 0 });
    assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /vàng/);
  });

  it('sang ngày mới thì làm lại từ đầu, nhưng vẫn nhớ đã từng qua', async () => {
    const c = await player({ level: 39, elites: { 1: [6, 7, 1], 2: [3, 3, 0] }, day: '2020-01-01', resets: 5 });
    const { elites, resets } = await info(c);
    assert.deepEqual([elites[0].seq, elites[0].done, elites[0].passed, elites[1].seq, resets], [1, false, true, 1, 0]);
    assert.deepEqual(row(), [[1, 0, 0, 1], [2, 0, 0, 0]]);
  });

  it('mã gửi dạng chuỗi không tạo ra tiến độ riêng', async () => {
    const c = await player({ level: 39, elites: { 1: [6, 7, 1] } });
    for (const cmd of [C2S.ELITE_FIGHT, C2S.ELITE_SWEEP, C2S.ELITE_CLAIM]) c.send(cmd, { id: '1', seq: 0 });
    await info(c);
    assert.ok(!c.history.some((m) => [S2C.BATTLE_DATA, S2C.ELITE_SWEEP_STARTED].includes(m.cmd)));
    assert.deepEqual(row()[0], [1, 6, 7, 1]);
  });

  it('trận kéo qua nửa đêm không làm hỏng tiến độ ngày mới', () => {
    let day = '2026-01-01';
    const saved = new Map([[1, { cleared: 2, claimed: 2, passed: false, beaten: KABUTO.foes.slice(0, 2), lineup: [] }]]);
    const store = { listByCharacter: () => new Map(saved), save: (_, id, state) => saved.set(id, state), findDay: () => ({ day, resets: 0 }), saveDay() {} };
    let battle;
    const session = {
      game: server.game, character: { id: 'x', level: 30 }, team: { strength: 1 }, story: { happened() {} }, wallet: { hasVigour: () => true, spendVigour() {} }, send() {},
      battleSpoils: () => ({}), fight: (options) => { battle = options; },
    };
    const trials = new EliteTrials(session, { store, day: () => day });
    trials.fight(1);
    day = '2026-01-02';
    trials.send();
    battle.won();
    assert.deepEqual([saved.get(1).cleared, saved.get(1).beaten], [0, []]);
    trials.fight(1);
    battle.won();
    assert.equal(saved.get(1).cleared, 1);
  });

  it('chưa đủ cấp hoặc mã lạ thì không vào được', async () => {
    const c = await player({ level: 24 });
    for (const id of [1, 2, 0, 12, undefined, 'a', '1']) {
      for (const cmd of [C2S.ELITE_FIGHT, C2S.ELITE_SWEEP, C2S.ELITE_CLAIM]) c.send(cmd, { id, seq: 0 });
    }
    const { elites } = await info(c);
    assert.ok(elites.every((e) => !e.open && e.foes.every((f) => f.state === 0)));
    assert.ok(!c.history.some((m) => [S2C.BATTLE_DATA, S2C.ELITE_SWEEP_STARTED].includes(m.cmd)));
  });

  it('có nhiệm vụ phụ giới thiệu phó bản tinh anh', async () => {
    let c = await player({ level: 30 });
    c = await reloadWith(c, 'naruto', (id) => sql('INSERT INTO character_quests VALUES (?, 5302, 0, 1)').run(id));
    const tasks = readTaskList(await c.expect(S2C.TASK_LIST));
    assert.match(tasks.find((t) => t.id === 9106).trace, /5:3\]/);
    await fight(c, 1);
    await c.expect(S2C.UPDATE_TASK);
  });
});
