import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DID } from '../src/game/activity.js';
import { C2S, S2C } from '../src/game/commands.js';
import { today } from '../src/game/features.js';
import { HokageRoad } from '../src/game/hokage-road.js';
import { Reader } from './game-client.js';
import { newPlayer, server } from './game-player.js';

function road(state = null) {
  const states = new Map(state ? [['road', { day: today(), counts: {}, claimed: {}, stars: 0, boxes: [], ...state }]] : []);
  const rewards = [];
  const session = {
    game: server.game, character: { level: 60 }, send() {}, reward: (reward, items = []) => rewards.push({ ...reward, items: items.map((i) => [i.item.id, i.count]) }),
    features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, value) },
  };
  return { r: new HokageRoad(session), rewards, state: () => states.get('road') };
}

describe('con đường Hokage', () => {
  it('làm đủ số lần thì nhận từng bậc, mỗi bậc được số sao của việc đó', () => {
    const { r, rewards, state } = road();
    r.claim({ taskid: 3 });
    r.record(DID.GESTURE);
    r.claim({ taskid: 3 });
    r.claim({ taskid: 3 }); // bậc hai cần hai lần
    r.record(DID.GESTURE);
    r.claim({ taskid: 3 });
    r.claim({ taskid: 3 }); // hết bậc
    assert.deepEqual(rewards.map((x) => x.items), [[[250_017, 2]], [[250_017, 3]]]);
    assert.equal(state().stars, 10);
  });

  it('phó bản tính riêng từng cái, tinh lực tính tổng, việc cần người khác thì không có', () => {
    const { r, rewards, state } = road();
    r.record(DID.ELITE, { target: 2 });
    assert.equal(state(), undefined);
    r.record(DID.ELITE, { target: 1 });
    r.record(DID.VIGOUR, { amount: 395 });
    r.claim({ taskid: 11 });
    r.record(DID.VIGOUR, { amount: 5 });
    for (const taskid of [11, 12, 57]) r.claim({ taskid });
    assert.deepEqual(rewards.map(({ items, ...money }) => money), [{ transform: 7 }, { exp: 500 }]);
  });

  it('gom đủ sao thì mở hộp, mỗi hộp một lần', () => {
    const { r, rewards } = road({ stars: 30 });
    r.openBox({ level: 1 });
    r.openBox({ level: 1 });
    r.openBox({ level: 2 });
    assert.deepEqual(rewards.map((x) => x.items), [[[295_112, 1]]]);
  });

  it('bảng có đủ dữ liệu client cần, và cập nhật ngay khi làm việc', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.ROAD);
    const r = new Reader(await c.expect(S2C.ROAD));
    assert.equal(r.int(), 3); // việc 57 cần người chơi khác
    assert.deepEqual([r.int(), r.int(), r.int(), r.int()], [3, 0, 1, 2]);
    c.send(C2S.GESTURE_ROLL);
    const task = new Reader(await c.expect(S2C.ROAD_TASK));
    assert.deepEqual([task.int(), task.int(), task.int(), task.int()], [3, 1, 1, 2]);
    assert.equal(task.b.readInt32LE(task.b.length - 8), 1, 'nhận được một bậc');
  });
});
