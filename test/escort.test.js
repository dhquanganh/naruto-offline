import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { EVENT_RATE, LANDS, PATHS, SHIPS } from '../src/game/data/escort.js';
import { Escort, cargoOf, fastPrice, rollTreasure } from '../src/game/escort.js';
import { Reader, readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'escort'").get().data);
const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const player = async ({ items = {}, voyage = null, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (voyage) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'escort', ?)").run(id, JSON.stringify({ voyage }));
  });
const readShip = (r) => {
  const [guid, name] = [r.str(), r.str()];
  const [ship, path, treasure, start, robbed] = r.ints(5);
  r.str(); r.str();
  const level = r.int();
  r.str();
  return { guid, name, ship, path, treasure, start, robbed, level };
};
async function open(c) {
  c.send(C2S.ESCORT_OPEN);
  await settle(c);
  const last = (cmd) => new Reader(c.history.findLast((m) => m.cmd === cmd).body);
  const [escorts, robberies, price] = last(S2C.ESCORT_INFO).ints(3);
  const r = last(S2C.ESCORT_SHIPS);
  return { escorts, robberies, price, own: readShip(r), ships: r.list(() => readShip(r)) };
}

/** Một chuyến đi chạy bằng đồng hồ giả. */
function sail({ random = () => 0.99, level = 60 } = {}) {
  const clock = { now: 1_000_000_000_000 };
  const log = { rewards: [], achieved: [], paid: [], taken: [], notices: [] };
  const states = new Map();
  const used = {};
  const bot = server.game.arenaBots.get(300);
  const escort = new Escort({
    game: server.game, character: { id: 'a', name: 'A', level }, send() {}, later() {}, notify: (t) => log.notices.push(t), notifyLater: (t) => log.notices.push(t), reward: (r) => log.rewards.push(r),
    wallet: { perk: () => 4 }, team: { inventory: { count: () => 1, take: (id) => log.taken.push(id) }, pay: (p) => log.paid.push(p), battleSpecs: () => bot.session.team.battleSpecs(), battleArts: () => [] },
    features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, value), used: (key) => used[key] ?? 0, use: (key) => { used[key] = (used[key] ?? 0) + 1; } },
    achievements: { count: (key) => log.achieved.push(key), streak: (key, ok) => log.achieved.push(`${key}:${ok}`) }, activity: { record: (id) => log.achieved.push(id) },
  }, { now: () => clock.now, random });
  return { escort, clock, log };
}

describe('Đại hải trình', () => {
  it('năm tuyến đúng số lượt săn và thời gian client ghi', () => {
    const stops = PATHS.map((p) => p.legs.filter(([land]) => LANDS.find((l) => l.id === land).odds).length);
    assert.deepEqual(stops, [1, 3, 3, 3, 3]);
    assert.deepEqual(PATHS.map((p) => p.legs.reduce((sum, [, s]) => sum + s, 0) / 60), [5, 10, 10, 13, 13]);
    assert.ok(LANDS.filter((l) => l.odds).every((l) => l.odds.reduce((a, b) => a + b, 0) === 100));
    assert.deepEqual([0, 0.31, 0.99].map((x) => rollTreasure([30, 45, 15, 8, 2], () => x)), [1, 2, 5]);
  });

  it('mở bảng: mỗi tuyến có một thuyền của bot ngang cấp', async () => {
    const c = await player();
    const board = await open(c);
    assert.deepEqual([board.escorts, board.robberies, board.own.guid], [4, 8, '']);
    assert.deepEqual(board.ships.map((s) => s.path).sort(), [1, 2, 3, 4, 5]);
    assert.ok(board.ships.every((s) => s.guid.startsWith('bot-') && s.treasure >= 1 && s.ship >= 1 && s.ship <= 5 && Math.abs(s.level - 60) <= 6));
    const low = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 40').run());
    low.send(C2S.ESCORT_OPEN);
    assert.equal((await low.json(S2C.MESSAGE_BOX)).title, 'Chưa đủ cấp');
  });

  it('ra khơi tốn một lệnh và một lượt; thiếu lệnh thì không đi được', async () => {
    const c = await player({ items: { [SHIPS[2].item]: 1 } });
    await open(c);
    c.send(C2S.ESCORT_START, { ship: 1, path: 2 });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Thiếu lệnh thuyền');
    c.send(C2S.ESCORT_START, { ship: 3, path: 2 });
    c.send(C2S.ESCORT_START, { ship: 3, path: 1 });
    const board = await open(c);
    assert.deepEqual([board.own.name, board.own.ship, board.own.path, board.escorts, board.ships.length], [saved('naruto').name, 3, 2, 3, 4]);
    assert.ok(board.price >= 1 && board.ships.every((s) => s.path !== 2), 'không để thuyền bot trùng tuyến');
  });

  it('về bến thì có bạc và uy danh theo thuyền và kho báu, bị cướp thì hao', () => {
    const { escort, clock, log } = sail();
    escort.start({ ship: 5, path: 2 });
    assert.deepEqual([log.taken, escort.state.voyage.treasure], [[SHIPS[4].item], 0]);
    clock.now += 160_000;
    escort.advance();
    assert.equal(escort.state.voyage.treasure, 5);
    escort.state.voyage.robbed = 1;
    clock.now += 600_000;
    escort.advance();
    const full = cargoOf({ ship: 5, treasure: 5 }, 60);
    assert.deepEqual(log.rewards, [{ silver: Math.round(full.silver * 0.8), fame: Math.round(full.fame * 0.8) }]);
    assert.equal(escort.state.voyage, null);
    assert.deepEqual(log.achieved, [10, 'escort', 'cleanEscort:false']);
  });

  it('bot chặn cướp: thua mất một phần, tối đa hai lần', () => {
    const { escort, clock } = sail({ random: () => 0.01 }); // luôn gặp cướp
    escort.start({ ship: 1, path: 1 });
    const raids = escort.state.voyage.events.filter((e) => e.raider);
    assert.equal(raids.length, 2);
    assert.ok(raids.every((r) => r.at > 0 && r.at < 300));
    escort.state.voyage.events = [1, 11, 11].map((raider, i) => ({ at: 10 + i, raider: raider + 10 }));
    clock.now += 60_000;
    escort.advance();
    assert.equal(escort.state.voyage.robbed, 2);
  });

  it('trả nguyên bảo thì về ngay, vẫn nhặt đủ kho báu', () => {
    const { escort, log } = sail();
    escort.start({ ship: 1, path: 5 });
    escort.finishNow();
    assert.deepEqual([log.paid, log.rewards.length, escort.state.voyage], [[{ gold: fastPrice(780) }], 1, null]);
    assert.deepEqual([fastPrice(1), fastPrice(780), fastPrice(99_999)], [1, 7, 10]);
  });

  it('thoát game giữa chừng thì thuyền vẫn về', async () => {
    const start = Math.floor(Date.now() / 1000) - 3600;
    const c = await player({ silver: 0, voyage: { ship: 1, path: 1, treasure: 0, start, robbed: 0, events: [{ at: 150, treasure: 3 }] } });
    await settle(c);
    assert.equal(state().voyage, null);
    assert.ok(saved('naruto').silver >= cargoOf({ ship: 1, treasure: 3 }, 60).silver);
  });

  it('lệnh vàng được nhiều nhất; cấp 120 có sự kiện thì trung bình 2 tỷ bạc và 200 triệu uy danh', () => {
    const colors = SHIPS.map((_, i) => cargoOf({ ship: i + 1, treasure: 3 }, 90));
    assert.ok(colors.every((c, i) => !i || (c.silver > colors[i - 1].silver * 1.9 && c.fame > colors[i - 1].fame * 1.9)));
    let seed = 7;
    const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
    const oddsOf = (path) => path.legs.map(([land]) => LANDS.find((l) => l.id === land).odds).filter(Boolean);
    const trips = PATHS.slice(1).flatMap((path) => Array.from({ length: 4000 }, () => cargoOf({ ship: 5, treasure: Math.max(...oddsOf(path).map((o) => rollTreasure(o, random))) }, 120)));
    const average = (key) => (trips.reduce((sum, c) => sum + c[key], 0) / trips.length) * EVENT_RATE;
    assert.ok(Math.abs(average('silver') / 2e9 - 1) < 0.03, average('silver'));
    assert.ok(Math.abs(average('fame') / 2e8 - 1) < 0.03, average('fame'));
  });

  it('uy danh dừng ở 2 tỷ vì client giữ bằng số 32 bit, bạc thì không giới hạn', async () => {
    const start = Math.floor(Date.now() / 1000) - 3600;
    const c = await player({ level: 120, silver: 5_000_000_000, fame: 1_990_000_000, voyage: { ship: 5, path: 2, treasure: 5, start, robbed: 0, events: [] } });
    await settle(c);
    const { silver, fame } = saved('naruto');
    assert.deepEqual([fame, silver > 5_400_000_000], [2_000_000_000, true]);
  });

  it('đi cướp: mất một lượt, thắng được một phần hàng, mỗi thuyền một lần', async () => {
    const c = await player({ level: 120, silver: 0 });
    const { ships } = await open(c);
    const [target] = ships;
    c.send(C2S.ESCORT_ROB, { guuid: target.guid });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.equal(start.blue.length, 3);
    c.send(C2S.BATTLE_SKIP);
    const { result } = readBattle(await c.expect(S2C.BATTLE_DATA));
    await settle(c);
    const board = await open(c);
    assert.equal(board.robberies, 7);
    const share = Math.round(cargoOf(target, target.level).silver * 0.2);
    assert.equal(saved('naruto').silver, result === 0 ? share : 0);
    c.send(C2S.ESCORT_ROB, { guuid: 'không có' });
    await settle(c);
    assert.equal((await open(c)).robberies, 7);
  });
});
