import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Club } from '../src/game/club.js';
import { C2S, S2C } from '../src/game/commands.js';
import { MATE, MATE_CARD } from './fixtures.js';
import { Reader } from './game-client.js';
import { newPlayer, server } from './game-player.js';

const MIN = 60_000;
function club({ gold = 0, tokens = 0 } = {}) {
  const clock = { now: 1_000_000 };
  const states = new Map();
  const gained = [];
  const { data, recruitable } = server.game;
  const ninjas = new Map([[MATE, { ...data.ninjas.get(MATE), rank: 4 }]]);
  const inventory = { count: () => tokens, take: () => { tokens -= 1; } };
  const team = { gold, inventory, recruitEntry: (id) => ({ id, skills: [], next: 0, unlocked: true }), pay: ({ gold: price }) => { if (team.gold < price) return false; team.gold -= price; return true; } };
  const session = {
    game: { data: { ...data, ninjas }, recruitable, itemMsg: server.game.itemMsg }, character: { cards: 0 }, team, notify() {}, send() {}, gain: (_, items) => gained.push(...items), reward: (_, items) => gained.push(...items),
    features: { get: (key, fallback) => states.get(key) ?? fallback, set: (key, value) => states.set(key, value) },
  };
  const c = new Club(session, { now: () => clock.now, random: () => 0.5 });
  return { c, clock, gained, team, table: (type) => c.state.tables[type] };
}

describe('câu lạc bộ nhẫn giả', () => {
  it('chia thẻ, bỏ bớt, úp xuống rồi chọn; nhận thẻ chiêu mộ', () => {
    const { c, gained, team, table } = club({ gold: 20 });
    c.pick({ type: 1, pos: 1 }); // chưa chia
    c.deal({ type: 1 }); // lượt miễn phí
    assert.deepEqual([table(1).state, table(1).cards.length, team.gold], [1, 4, 20]);
    c.pick({ type: 1, pos: 1 }); // chưa úp
    c.discard({ type: 1, pos: 2 });
    c.discard({ type: 1, pos: 2 });
    assert.deepEqual([table(1).cards.map((x) => x.pos), team.gold], [[1, 3, 4], 10]);
    c.shuffle({ type: 1 });
    c.deal({ type: 1 }); // đang úp thì không đổi được
    c.pick({ type: 1, pos: 2 }); // thẻ đã bỏ
    c.pick({ type: 1, pos: 3 });
    c.pick({ type: 1, pos: 1 });
    assert.deepEqual(gained.map((g) => [g.item.id, g.count]), [[MATE_CARD, 2]]);
    assert.deepEqual([table(1).state, c.state.picks], [3, 1]);
  });

  it('hết lượt miễn phí thì dùng thẻ, hết thẻ thì trả tiền; chờ đủ lại được miễn phí', () => {
    const { c, clock, team, table } = club({ gold: 20, tokens: 1 });
    for (let i = 0; i < 4; i += 1) c.deal({ type: 1 });
    assert.equal(team.gold, 0);
    assert.deepEqual(c.waits(), [600, 0, 0]);
    clock.now += 10 * MIN;
    const before = table(1).cards;
    c.deal({ type: 1 });
    assert.notEqual(table(1).cards, before);
    assert.equal(c.waits()[0], 600);
  });

  it('rút đủ 10 lần trong ngày thì được tặng thẻ', () => {
    const { c, gained } = club();
    c.claim();
    c.state.picks = 10;
    c.claim();
    c.claim();
    assert.deepEqual(gained.map((g) => g.item.id), [250_120]);
  });

  it('client đọc được các gói', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.CLUB, { type: 1 });
    const r = new Reader(await c.expect(S2C.CLUB_CARDS));
    assert.deepEqual([r.int(), r.int(), r.int(), r.int(), r.int(), r.int(), r.int()], [1, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(new Reader(await c.expect(S2C.CLUB_PRIZE)).ints(3), [0, 10, 4]);
  });
});
