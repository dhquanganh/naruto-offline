import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { GROWTH_PLANS, HOLIDAY_PLANS } from '../src/game/data/funds.js';
import { HOLIDAYS } from '../src/game/data/holidays.js';
import { Funds } from '../src/game/funds.js';
import { Holiday, holidayAt } from '../src/game/holiday.js';
import { solarOf } from '../src/game/lunar.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const noon = (year, month, day) => new Date(year, month - 1, day, 12).getTime();
const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };

/** Các hệ thống ngày lễ chạy bằng đồng hồ giả. */
function clocked(start, { level = 50, gold = 10_000 } = {}) {
  const clock = { now: start };
  const states = new Map();
  const log = { gained: [], notices: [], sent: [], rewards: [], gold };
  const session = {
    game: server.game, character: { level }, later() {}, send: (m) => log.sent.push(m), notify: (title) => log.notices.push(title), gain: (_, items) => log.gained.push(...items), reward: (r) => log.rewards.push(r),
    team: { pay: ({ gold: price }) => { if (log.gold < price) return false; log.gold -= price; return true; } },
    features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, structuredClone(value)) },
  };
  session.holiday = new Holiday(session, { now: () => clock.now, random: () => 0 });
  return { clock, log, session, holiday: session.holiday, funds: () => new Funds(session, { now: () => clock.now }) };
}

describe('lịch ngày lễ', () => {
  it('đổi âm lịch Việt Nam sang dương lịch', () => {
    const iso = (...args) => Object.values(solarOf(...args)).join('-');
    assert.deepEqual([2025, 2026, 2027, 2028, 2030].map((y) => iso(y, 1, 1)), ['2025-1-29', '2026-2-17', '2027-2-6', '2028-1-26', '2030-2-2']);
    assert.deepEqual([[2023, 8, 15], [2025, 8, 15], [2027, 5, 5]].map((d) => iso(...d)), ['2023-9-29', '2025-10-6', '2027-6-9'], 'kể cả năm nhuận');
  });

  it('biết hôm nay là ngày thứ mấy của lễ nào, kể cả lễ vắt qua năm mới', () => {
    const on = (...date) => { const h = holidayAt(noon(...date)); return h && [h.id, h.day]; };
    assert.deepEqual([on(2026, 12, 23), on(2026, 12, 25), on(2026, 12, 27)], [['christmas-2026', 1], ['christmas-2026', 3], null]);
    assert.deepEqual([on(2026, 12, 30), on(2027, 1, 2), on(2027, 1, 3)], [['newyear-2026', 1], ['newyear-2026', 4], null]);
    assert.deepEqual([on(2027, 2, 3), on(2027, 2, 6), on(2027, 2, 10)], [['tet-2027', 1], ['tet-2027', 4], ['tet-2027', 8]]);
  });

  it('các dịp lễ không đè lên nhau trong nhiều năm', () => {
    for (let day = new Date(2026, 0, 1, 12); day.getFullYear() < 2031; day.setDate(day.getDate() + 1)) {
      const hits = HOLIDAYS.filter((h) => { const now = holidayAt(day.getTime()); return now?.key === h.key; });
      assert.ok(hits.length <= 1);
    }
    assert.equal(new Set(HOLIDAYS.map((h) => h.key)).size, HOLIDAYS.length);
  });
});

describe('dịp lễ', () => {
  it('mỗi ngày một phần quà, đăng nhập lại không nhận thêm', () => {
    const { clock, holiday, log } = clocked(noon(2026, 12, 23));
    holiday.start();
    holiday.start();
    clock.now = noon(2026, 12, 26);
    holiday.start();
    clock.now = noon(2026, 12, 28);
    holiday.start();
    assert.deepEqual(log.gained.map((g) => g.item.id), [295_115, 295_117], 'hết danh sách quà thì lặp lại món cuối');
    assert.deepEqual(log.notices, ['Giáng sinh', 'Giáng sinh']);
    const buttons = log.sent.filter(([cmd]) => cmd === S2C.ACTIVITY_BUTTON).map(([, body]) => body[0]);
    assert.deepEqual(buttons, [1, 1, 1, 0]);
  });

  it('nhân thưởng theo bảng của game, riêng tầm bảo nhân 8; ngày thường thì không', () => {
    const { clock, holiday } = clocked(noon(2026, 12, 25));
    assert.deepEqual(['gesture', 'cat', 'escort', 'desert', 'farm'].map(holiday.rate.bind(holiday)), [2.5, 1.25, 8, 3, 1]);
    assert.deepEqual(holiday.boost('akatsuki', { silver: 100, fame: 7 }), { silver: 300, fame: 21 });
    assert.equal(holiday.bossGift()[0].item.id, 295_209);
    clock.now = noon(2026, 12, 28);
    assert.deepEqual([holiday.rate('desert'), holiday.rate('escort'), holiday.bossGift()], [1, 1, []]);
  });

  it('cuối tuần cũng là sự kiện tầm bảo, mỗi ngày nhắc một lần', () => {
    const { clock, holiday, log, session } = clocked(noon(2026, 12, 19)); // thứ Bảy
    holiday.start();
    holiday.start();
    assert.deepEqual([holiday.rate('escort'), holiday.rate('desert'), log.notices], [8, 1, ['Cuối tuần tầm bảo']]);
    clock.now = noon(2026, 12, 20);
    holiday.start();
    clock.now = noon(2026, 12, 21);
    holiday.start();
    assert.deepEqual([holiday.rate('escort'), log.notices.length], [1, 2]);
    clock.now = noon(2027, 1, 9);
    session.character.level = 40;
    holiday.start();
    assert.equal(log.notices.length, 2, 'chưa mở tầm bảo thì không nhắc');
  });
});

describe('Quỹ trưởng thành và Quỹ ngày lễ', () => {
  it('gói nào cũng hoàn nhiều hơn giá, tối đa tám mốc tăng dần', () => {
    for (const { price, prizes } of [...GROWTH_PLANS, ...HOLIDAY_PLANS]) {
      assert.ok(prizes.length <= 8 && prizes.reduce((sum, [, gift]) => sum + gift, 0) > price);
      assert.ok(prizes.every(([need], i) => i === 0 || need > prizes[i - 1][0]));
    }
  });

  it('quỹ trưởng thành: mua một gói, nhận phiếu theo cấp, mỗi mốc một lần', async () => {
    const c = await reloadWith(await newPlayer('naruto'), 'naruto', (id) => sql('UPDATE characters SET level = 35, gold = 600 WHERE id = ?').run(id));
    assert.equal(new Reader(c.history.findLast((m) => m.cmd === S2C.FUND_BUTTONS).body).int(), 1);
    c.send(C2S.FUND, { type: 1 });
    const offer = new Reader(await c.expect(S2C.FUND_OFFERS));
    assert.deepEqual([offer.int(), offer.int()], [1, 2]);
    await c.expect(S2C.FUND_OFFERS); // gửi nhắc lại, vì client bỏ qua gói tới trước khi tải xong giao diện
    c.send(C2S.FUND_BUY, { type: 1, prizetype: 2 }); // không đủ tiền
    c.send(C2S.FUND_BUY, { type: 1, prizetype: 1 });
    const r = new Reader(await c.expect(S2C.FUND_PRIZES));
    assert.deepEqual([r.int(), r.int(), r.list(() => r.ints(3)).slice(0, 3)], [1, 35, [[20, 100, 1], [30, 120, 1], [40, 150, 0]]]);
    for (const prizeid of [20, 20, 40, 999]) c.send(C2S.FUND_CLAIM, { type: 1, prizeid });
    c.send(C2S.FUND_BUY, { type: 1, prizetype: 1 });
    await settle(c);
    assert.deepEqual([saved('naruto').gold, saved('naruto').gift], [100, 100]);
  });

  it('quỹ ngày lễ: chỉ bán trong dịp lễ, nhận theo ngày đăng nhập, lễ sau mua lại được', () => {
    const { clock, log, funds } = clocked(noon(2026, 12, 28));
    funds().buy({ type: 2, prizetype: 1 });
    assert.equal(log.gold, 10_000, 'ngày thường không bán');
    clock.now = noon(2026, 12, 25);
    const fund = funds();
    fund.buy({ type: 2, prizetype: 1 });
    fund.claim({ type: 2, prizeid: 1 });
    fund.claim({ type: 2, prizeid: 2 });
    assert.deepEqual([log.gold, log.rewards], [9800, [{ gift: 50 }]]);
    fund.state[2].last = 'hôm trước';
    fund.start();
    fund.start();
    assert.equal(fund.state[2].days, 2);
    fund.claim({ type: 2, prizeid: 2 });
    assert.equal(log.rewards.length, 2);
    clock.now = noon(2026, 12, 31);
    fund.buy({ type: 2, prizetype: 2 });
    assert.equal(log.gold, 9800, 'gói cũ chưa nhận xong');
    fund.state[2].claimed = HOLIDAY_PLANS[0].prizes.map(([need]) => need);
    fund.buy({ type: 2, prizetype: 2 });
    assert.equal(log.gold, 8800);
  });
});
