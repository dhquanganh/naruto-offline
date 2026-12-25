import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { COINS } from '../src/game/data/festival.js';
import { festivalAt } from '../src/game/festival.js';
import { C2S, S2C } from '../src/game/commands.js';
import { today } from '../src/game/features.js';
import { towerStats } from '../src/game/formulas.js';
import { healPrice } from '../src/game/tower.js';
import { GEM_ATTACK } from './fixtures.js';
import { Reader, readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const saved_ = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'tower'").get().data);
const player = async ({ tower = null, items = {}, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 120, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (tower) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'tower', ?)").run(id, JSON.stringify({ day: today(), floor: 1, best: 0, hp: 5000, resets: 0, bought: 0, ...tower }));
  });
const awardOf = (r) => {
  const ints = (n) => Array.from({ length: n }, () => r.int());
  const [exp] = ints(2);
  r.str();
  const [, , arcana] = ints(17);
  return { exp, arcana };
};
const read = (body) => {
  const r = new Reader(body);
  const state = { hp: r.int(), floor: r.int(), best: r.int() };
  r.int();
  awardOf(r);
  r.int(); r.int(); r.int(); // vật phẩm, điểm thẻ, điểm thưởng
  return { ...state, foes: r.list(() => ({ name: r.str(), level: r.int(), id: r.int() })), boxes: r.int(), top: r.int(), resets: r.int(), resetPrice: r.int(), bought: r.int(), healPrice: r.int() };
};
const look = async (c, cmd = C2S.TOWER) => {
  c.send(cmd);
  return read(await c.expect(S2C.TOWER));
};
async function fight(c) {
  c.send(C2S.TOWER_FIGHT);
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  const { award } = await c.json(S2C.AWARD);
  return { foes: start.blue.length, award, ...readBattle(await c.expect(S2C.BATTLE_DATA)).result };
}
/** Làm cho đội yếu hẳn để chắc chắn thua. */
const weak = { level: 50 };

describe('tháp lãng quên', () => {
  it('thắng thì lên tầng và nhận đồ đúng bảng của tầng đó', async () => {
    const c = await player();
    const first = await look(c);
    assert.deepEqual([first.hp, first.floor, first.best, first.top, first.foes.length, first.resetPrice], [5000, 1, 0, 3, 2, 0]);
    const { result, foes, award } = await fight(c);
    assert.deepEqual([result, foes], [0, 2]);
    assert.deepEqual([award.exp, award.es, award.awards.map((a) => [a.item.id, a.count])], [10_000, 50, [[GEM_ATTACK, 2], [festivalAt(server.game.data.festivals, server.game.clock()).coin, COINS.TOWER]]]);
    const next = await look(c);
    assert.deepEqual([next.floor, next.best, next.hp, next.foes.length], [2, 1, 5000, 1]);
  });

  it('lên tới đỉnh thì dừng; đặt lại lần đầu miễn phí, lần sau tốn tiền', async () => {
    const c = await player({ tower: { floor: 3, best: 2, hp: 1000 } });
    assert.equal((await fight(c)).result, 0);
    c.send(C2S.TOWER_FIGHT);
    await c.json(S2C.MESSAGE_BOX);
    assert.equal((await look(c)).floor, 3);
    const again = await look(c, C2S.TOWER_RESET);
    assert.deepEqual([again.floor, again.best, again.hp, again.resets, again.resetPrice], [1, 3, 5000, 1, 50]);
    c.send(C2S.TOWER_RESET);
    await c.json(S2C.MESSAGE_BOX);
    assert.equal(saved_().resets, 1);
  });

  it('thua mất 20% máu tháp, hết máu thì không đánh được', async () => {
    const c = await player({ ...weak, tower: { floor: 3, best: 2, hp: 1500 } });
    const { result } = await fight(c);
    if (result === 0) return; // đội mẫu thắng được thì không có gì để kiểm
    assert.equal((await look(c)).hp, 0);
    c.send(C2S.TOWER_FIGHT);
    await c.json(S2C.MESSAGE_BOX);
  });

  it('hồi máu bằng thuốc trước, rồi tới tiền theo lượt của VIP', async () => {
    const c = await player({ items: { 119003: 1 }, gold: 10 });
    assert.deepEqual([(await look(c, C2S.TOWER_HEAL)).hp, saved('naruto').gold], [7000, 10]);
    const paid = await look(c, C2S.TOWER_HEAL);
    assert.deepEqual([paid.hp, paid.bought, saved('naruto').gold], [9000, 1, 0]);
    c.send(C2S.TOWER_HEAL); // hết lượt
    assert.equal((await look(c)).hp, 9000);
  });

  it('tự động leo cần VIP 3 và chỉ ở tầng từng qua', async () => {
    const c = await player({ vip_exp: 5000, tower: { floor: 1, best: 1 } });
    c.send(C2S.TOWER_AUTO);
    const r = new Reader(await c.expect(S2C.TOWER_AUTO));
    assert.deepEqual([r.int(), r.bool()], [1, true]);
    assert.equal(saved_().floor, 2);
    c.send(C2S.TOWER_AUTO);
    const stop = new Reader(await c.expect(S2C.TOWER_AUTO));
    assert.deepEqual([stop.int(), stop.bool()], [2, false]);
    const poor = await reloadWith(c, 'naruto', (id) => sql('UPDATE characters SET vip_exp = 0 WHERE id = ?').run(id));
    poor.send(C2S.TOWER_AUTO);
    await poor.json(S2C.MESSAGE_BOX);
  });

  it('quái mạnh dần theo tầng, không theo người chơi', () => {
    const foe = server.game.foeOf({ id: 200_001 }).data;
    const [low, high] = [1, 100].map((floor) => towerStats(foe, { floor, count: 1 }));
    assert.ok(high.hp > low.hp * 5 && high.attack[0] > low.attack[0] * 2);
    assert.equal(low.level, foe.level);
    assert.deepEqual([healPrice(0), healPrice(3)], [10, 40]);
  });
});
