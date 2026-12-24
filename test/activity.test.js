import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { Activity, DID } from '../src/game/activity.js';
import { C2S, S2C } from '../src/game/commands.js';
import { LoginGifts } from '../src/game/login-gifts.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const board = async (c) => {
  c.send(C2S.ACTIVITY);
  return c.json(S2C.ACTIVITY);
};
/** Phiên chơi giả, giữ trạng thái trong bộ nhớ. */
function fakeSession({ level = 60, gold = 0 } = {}) {
  const states = new Map();
  const rewards = [];
  const sent = [];
  return {
    rewards, sent, states, gold, game: server.game, character: { level },
    features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, structuredClone(value)) },
    send: (message) => sent.push(message), reward: (reward, items) => rewards.push({ reward, items }),
    team: { pay({ gold: price }) { if (this.gold < price) return false; this.gold -= price; return true; }, gold },
  };
}

describe('điểm tiên phong', () => {
  it('đăng nhập được 10 điểm, kết ấn được 1; đủ mốc mới nhận quà', async () => {
    const c = await newPlayer('naruto');
    const first = await board(c);
    assert.deepEqual([first.score, first.states[0], first.prized.length, first.checkinprized.length], [10, { type: 1, score: 10 }, 6, 6]);
    assert.ok(!first.states.some((s) => s.type === 7), 'việc cần người chơi khác không hiện');
    c.send(C2S.GESTURE_ROLL);
    assert.deepEqual(await c.json(S2C.ACTIVITY_SCORE), { type: 4, sfi: 1, score: 11 });
    c.send(C2S.ACTIVITY_CLAIM, { id: 1 });
    assert.equal((await board(c)).prized[0].prized, false);
  });

  it('điểm có mức tối đa, tinh lực tính theo tổng đã tiêu, phó bản tính riêng từng cái', () => {
    const s = fakeSession();
    const a = new Activity(s);
    a.record(DID.STRENGTHEN, { amount: 50 });
    a.record(DID.VIGOUR, { amount: 195 });
    a.record(DID.ELITE, { target: 2 });
    assert.deepEqual(s.states.get('activity').scores, { 3: 10 });
    a.record(DID.VIGOUR, { amount: 5 });
    a.record(DID.ELITE, { target: 1 });
    a.record(DID.EXPEDITION, { target: 2 });
    assert.deepEqual(s.states.get('activity').scores, { 2: 20, 3: 10, 5: 5, 6: 10 });
    a.claim({ id: 1 });
    a.claim({ id: 1 });
    a.claim({ id: 6 });
    assert.equal(s.rewards.length, 1);
  });

  it('điểm danh hôm nay miễn phí, điểm danh bù tốn 10, không điểm danh trước', () => {
    const s = fakeSession({ gold: 20 });
    const a = new Activity(s, { now: () => new Date(2026, 4, 10) });
    for (const day of [10, 9, 8, 7, 11, 10]) a.checkIn({ day });
    assert.deepEqual([s.states.get('checkIn').days, s.team.gold], [[10, 9, 8], 0]);
    a.claimCheckIn({ id: 1 });
    a.claimCheckIn({ id: 2 });
    assert.equal(s.rewards.length, 1);
    const june = new Activity(s, { now: () => new Date(2026, 5, 1) });
    june.checkIn({ day: 1 });
    assert.deepEqual(s.states.get('checkIn').days, [1], 'sang tháng thì tính lại');
  });
});

describe('quà đăng nhập và quà online', () => {
  const goals = (body) => {
    const r = new Reader(body);
    r.int(); r.int(); r.list(() => r.int()); r.str(); r.list(() => r.int()); r.str(); r.str(); r.str();
    return { status: r.int(), rest: r };
  };

  it('ngày đầu nhận một món, ngày sau thêm món nữa', async () => {
    const c = await newPlayer('naruto');
    const { status } = goals(c.history.find((m) => m.cmd === S2C.LOGIN_WEEK).body);
    assert.equal(status, 1);
    c.send(C2S.LOGIN_WEEK, { mark: 2 });
    c.send(C2S.LOGIN_WEEK, { mark: 1 });
    await c.expect(S2C.LOGIN_WEEK);
    assert.equal(saved('naruto').gift, 50);
    const again = await reloadWith(c, 'naruto', (id) => {
      const { data } = sql("SELECT data FROM character_features WHERE character_id = ? AND feature = 'loginWeek'").get(id);
      sql("UPDATE character_features SET data = ? WHERE character_id = ? AND feature = 'loginWeek'").run(JSON.stringify({ ...JSON.parse(data), last: '2000-01-01' }), id);
    });
    again.send(C2S.LOGIN_WEEK, { mark: 2 });
    again.send(C2S.LOGIN_WEEK, { mark: 2 });
    await board(again);
    assert.equal(saved('naruto').gift, 100);
  });

  it('chơi đủ phút mới nhận quà online; thoát ra thì thời gian được giữ', () => {
    const s = fakeSession();
    let clock = 0;
    const make = () => new LoginGifts(s, { now: () => clock });
    let gifts = make();
    clock += 40_000;
    gifts.claimOnline();
    assert.equal(s.rewards.length, 0);
    gifts.stop();
    clock += 3_600_000; // lúc đang thoát không tính
    gifts = make();
    gifts.sendOnline();
    assert.deepEqual([s.sent.at(-1)[1].lefttime, s.sent.at(-1)[1].cangetprize], [20, false]);
    clock += 20_000;
    gifts.claimOnline();
    gifts.stop();
    assert.deepEqual([s.rewards.length, s.states.get('online').step], [1, 1]);
  });
});
