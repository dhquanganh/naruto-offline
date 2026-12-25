import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { GIFTS, OPENING, PEAKS, PEAK_PRIZES, RACES } from '../src/game/data/incomes.js';
import { Metrics, midnight, weekStart } from '../src/game/metrics.js';
import { Reader, readItem } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const readAward = (r) => {
  const [exp, gold] = r.ints(2);
  const silver = r.str();
  r.ints(17);
  const items = r.list(() => { const { id } = readItem(r); return [id, r.int()]; });
  r.ints(2);
  return { exp, gold, silver, items };
};

const readIncome = (r) => {
  const [id, place] = r.ints(2);
  const values = r.list(() => r.int());
  r.str(); r.list(() => r.int());
  const [starts, prizeAt, ends] = [r.str(), r.str(), r.str()];
  const state = r.int();
  const rank = () => { const [mark, status] = r.ints(2); const name = r.str(); return { mark, status, name, values: r.list(() => r.int()), ...readAward(r) }; };
  const [ranks, specials] = [r.list(rank), r.list(rank)];
  const goals = r.list(() => { const [mark, status, value] = r.ints(3); return { mark, status, value, ...readAward(r) }; });
  return { id, place, values, starts, prizeAt, ends, state, ranks, specials, goals, name: r.str() };
};
/** Ghép các gói như client: gói số 1 bắt đầu lại từ đầu. */
const incomes = (c) => {
  let all = [];
  for (const m of c.history.filter((h) => h.cmd === S2C.INCOMES)) {
    const r = new Reader(m.body);
    if (r.int() === 1) all = [];
    r.int();
    all.push(...r.list(() => readIncome(r)));
  }
  return new Map(all.map((i) => [i.id, i]));
};
const at = async (time, work) => { const { clock } = server.game; server.game.clock = () => time; try { return await work(); } finally { server.game.clock = clock; } };

describe('bộ đếm theo kỳ', () => {
  it('đếm riêng từng ngày, từng tuần; giữ số tuần trước; hết bảy ngày khai mở thì chốt', () => {
    const clock = { now: new Date(2026, 11, 16, 12).getTime() }; // thứ Tư
    const states = new Map();
    const features = { get: (k, f) => structuredClone(states.get(k) ?? f), set: (k, v) => states.set(k, structuredClone(v)) };
    const m = new Metrics({ features }, { now: () => clock.now });
    m.add('exp', 10);
    clock.now = midnight(clock.now, 1) + 1;
    m.add('exp', 5);
    assert.deepEqual(['day', 'week', 'opening', 'ever'].map((p) => m.get(p, 'exp')), [5, 15, 15, 15]);
    clock.now = midnight(weekStart(clock.now), 7) + 1; // thứ Hai sau
    assert.deepEqual([m.get('week', 'exp'), m.lastWeek('exp')], [0, 15]);
    m.add('exp', 1);
    assert.deepEqual([m.get('week', 'exp'), m.lastWeek('exp')], [1, 15]);
    clock.now = m.openingEnd;
    m.add('exp', 100);
    assert.deepEqual([m.get('opening', 'exp'), m.get('ever', 'exp')], [16, 116]);
    m.add('exp', undefined);
    assert.equal(new Metrics({ features }, { now: () => clock.now }).get('ever', 'exp'), 116);
  });
});

describe('quà nạp, quà tiêu phí', () => {
  it('nạp thì mở quà lần đầu, quà ngày và quà tuần; nhận một lần', async () => {
    const c = await newPlayer('naruto');
    await settle(c);
    assert.deepEqual([100, 102, 104, 111].map((id) => incomes(c).get(id).goals[0].status), [0, 0, 0, 0]);
    server.game.master.topUp(saved('naruto').owner_id, 600);
    await wait(350);
    await settle(c);
    const now = incomes(c);
    assert.deepEqual([now.get(100).goals.map((g) => g.status), now.get(104).goals[0].status, now.get(111).goals.map((g) => g.status), now.get(111).values], [[1], 1, [1, 1, 0, 0, 0], [600]]);
    const { gift } = saved('naruto');
    for (let i = 0; i < 2; i += 1) c.send(C2S.INCOME_CLAIM, { id: 100, mark: 1 });
    c.send(C2S.INCOME_CLAIM, { id: 111, mark: 3 });
    c.send(C2S.INCOME_CLAIM, { id: 9, mark: 'x' });
    await settle(c);
    assert.equal(saved('naruto').gift, gift + 88);
    const changed = readIncome(new Reader(c.history.findLast((m) => m.cmd === S2C.INCOME_CHANGED).body));
    assert.deepEqual([changed.id, changed.goals[0].status], [100, 2]);
    c.send(C2S.INCOMES);
    await settle(c);
    assert.equal(incomes(c).get(100).goals[0].status, 2);
  });

  it('tiêu nguyên bảo thì tính vào quà tiêu phí, phiếu thì không', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET gold = 1000, gift = 60').run());
    session().team.pay({ gold: 160 }); // trừ 60 phiếu trước, còn 100 nguyên bảo
    await wait(350);
    await settle(c);
    assert.deepEqual([incomes(c).get(102).values, incomes(c).get(102).goals[0].status], [[100], 1]);
  });

  it('mốc nào cũng tăng dần và có quà', () => {
    for (const { event, part } of GIFTS) {
      const goals = server.game.settings.get(event)[part];
      assert.ok(goals.every((g, i) => g.prize.items.length && (!i || g.value > goals[i - 1].value)));
    }
    assert.equal(OPENING.races.length, RACES.length);
    assert.equal(new Set([...GIFTS, ...RACES].map((x) => x.id)).size, GIFTS.length + RACES.length);
  });
});

describe('khai mở server', () => {
  it('đủ mười hai cuộc đua, mỗi cuộc có bảng xếp hạng và ba mốc; hết bảy ngày thì nhận giải theo hạng', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 100').run());
    await settle(c);
    const races = [...incomes(c).values()].filter((i) => i.id < 100);
    assert.equal(races.length, 12);
    assert.ok(races.every((r) => r.ranks.length === 20 && r.goals.length === 3 && r.specials.length === 3 && r.state === 0));
    const level = incomes(c).get(10);
    assert.deepEqual([level.place, level.values, level.ranks[0].name, level.ranks[0].status, level.goals.map((g) => g.status)], [1, [100, 0], 'naruto', 0, [1, 1, 1]]);
    await at(session().metrics.openingEnd + 1000, async () => {
      c = await reloadWith(c, 'naruto', () => {});
      await settle(c);
      const done = incomes(c).get(10);
      assert.deepEqual([done.state, done.ranks[0].status], [1, 1]);
      c.send(C2S.INCOME_CLAIM, { id: 10, mark: done.ranks[0].mark });
      c.send(C2S.INCOME_CLAIM, { id: 10, mark: done.ranks[1].mark });
      await settle(c);
      c.send(C2S.INCOMES);
      await settle(c);
      assert.deepEqual(incomes(c).get(10).ranks.slice(0, 2).map((r) => r.status), [2, 0]);
    });
    await at(midnight(session().metrics.openingEnd, 3) + 1000, async () => {
      c = await reloadWith(c, 'naruto', () => {});
      await settle(c);
      assert.equal([...incomes(c).keys()].some((id) => id < 100), false, 'hết hạn nhận thì biến mất');
    });
  });
});

describe('bảng đỉnh cao hằng tuần', () => {
  const readRow = (r) => ({ rank: r.int(), name: r.str(), level: r.int(), value: r.int() });
  const open = async (c, id) => {
    c.send(C2S.PEAK_OPEN, { id });
    const r = new Reader(await c.expect(S2C.PEAK_LIST));
    const [page] = r.ints(5);
    const rows = r.list(() => readRow(r));
    const mine = readRow(r);
    const awards = [readAward(r), readAward(r), readAward(r)];
    return { id: page, rows, mine, awards, states: r.ints(3) };
  };

  it('bảy bảng đều mở được, xếp từ cao xuống; giữa tuần chưa nhận thưởng được', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET gold = 9000000').run());
    for (const id of Object.values(PEAKS)) {
      const page = await open(c, id);
      assert.deepEqual([page.id, page.rows.length, page.states], [id, 10, [0, 0, 0]]);
      assert.ok(page.rows.every((row, i) => row.rank === i + 1 && (!i || row.value <= page.rows[i - 1].value)));
    }
    const gold = await open(c, PEAKS.GOLD);
    assert.deepEqual([gold.mine.rank, gold.rows[0].name], [1, 'naruto']);
  });

  it('đủ phần thưởng cho mọi ô của bảng', () => {
    assert.equal(PEAK_PRIZES.boards.length, Object.keys(PEAKS).length);
    for (const { top, ranks, free } of PEAK_PRIZES.boards) assert.ok(top.length === 1 && ranks.every((r) => r.items.length === 3) && free.length === 4);
  });

  it('thứ Hai chốt kết quả tuần trước, nhận mỗi phần một lần, sau 20 giờ thì thôi', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET gold = 9000000').run());
    const monday = new Date(2026, 11, 21, 9).getTime();
    await at(monday, async () => {
      assert.deepEqual((await open(c, PEAKS.GOLD)).states, [1, 1, 1]);
      sql('UPDATE characters SET gold = 0').run();
      session().character.gold = 0;
      assert.equal((await open(c, PEAKS.GOLD)).mine.rank, 1, 'đã chốt thì không đổi nữa');
      for (const type of [0, 0, 1, 7]) c.send(C2S.PEAK_CLAIM, { id: PEAKS.GOLD, type });
      await settle(c);
      assert.deepEqual((await open(c, PEAKS.GOLD)).states, [2, 2, 1]);
      assert.deepEqual((await open(c, PEAKS.FLOWER)).states, [0, 0, 1], 'không có hạng thì vẫn có quà tham gia');
    });
    await at(new Date(2026, 11, 21, 21).getTime(), async () => assert.deepEqual((await open(c, PEAKS.POWER)).states, [0, 0, 0]));
  });
});
