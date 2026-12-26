import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { UI } from '../src/game/data/quests.js';
import { splitTables } from '../src/game/data/tables.js';
import { strengthenCost, strengthenSpent } from '../src/game/equipment.js';
import { COAT, FORGED, GEM_ATTACK, SET, SWORD } from './fixtures.js';
import { Reader, readItem, readSystemMessage } from './game-client.js';
import { newPlayer, reloadWith, saved, server, settle } from './game-player.js';

const GREEN = 100102;
const YELLOW = 100105;
const COST = 250;

const session = () => server.game.sessionOf(saved('naruto').owner_id);
const inventory = () => session().team.inventory;
const guids = (place) => Object.fromEntries(inventory().in(place).map((e) => [e.pos, e.item.id]));
const told = (c) => c.history.filter((m) => m.cmd === S2C.SYSTEM_MESSAGE).map((m) => readSystemMessage(m.body)).filter((m) => m.type === 1).map((m) => m.index);
const results = (c) => c.history.filter((m) => m.cmd === S2C.FUSED).map((m) => Boolean(m.body[0]));
const rowsOf = (item) => sql('SELECT * FROM items WHERE item_id = ?').all(item);

/** items: [mã, { cột: giá trị }]. */
async function playerWith(items, { silver = 10_000, vipExp = 5000 } = {}, before = null) {
  return reloadWith(before ?? await newPlayer('naruto'), 'naruto', (id) => {
    sql('UPDATE characters SET silver = ?, vip_exp = ?, level = 30 WHERE id = ?').run(silver, vipExp, id);
    sql('DELETE FROM items').run();
    for (const [item, extra = {}] of items) {
      const all = { character_id: id, item_id: item, count: 1, ...extra };
      sql(`INSERT INTO items (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all).map(() => '?').join(', ')})`).run(...Object.values(all));
    }
  });
}
const five = (id = SWORD, extra) => Array.from({ length: 5 }, () => [id, extra]);
/** Đưa năm món đầu trong túi lên lò, món đầu tiên vào ô giữa. */
async function load(c) {
  const list = inventory().in('bag').slice(0, 5);
  [5, 1, 2, 3, 4].slice(0, list.length).forEach((pos, i) => c.send(C2S.FUSION_PUT, { pos, guid: `item-${list[i].id}` }));
  await settle(c);
  return list;
}
async function fuse(c) {
  c.history.length = 0;
  c.send(C2S.FUSE);
  await settle(c);
}

describe('ghép trang bị', () => {
  it('món đầu tiên nằm ở giữa, dời sang ô trống, đổi món và lấy về túi; client nhận đúng từng bước', async () => {
    const c = await playerWith([...five(), [COAT]]);
    const [a, b, d, e, f, coat] = inventory().in('bag');
    c.send(C2S.FUSION_PUT, { pos: 1, guid: `item-${a.id}` });
    assert.deepEqual(await c.json(S2C.ITEM_MOVED), { guid: `item-${a.id}`, ft: 0, fg: 0, fp: 0, tt: 6, tg: 0, tp: 5 });
    c.send(C2S.PEAK_OPEN, { p: [{ guid: `item-${a.id}`, pos: 3 }] });
    c.send(C2S.PEAK_OPEN, { p: null }); // đổi chỗ hai món thì client gửi vậy
    c.send(C2S.FUSION_OPEN);
    const bench = new Reader(await c.expect(S2C.BENCH));
    assert.deepEqual([bench.int(), bench.list(() => readItem(bench)).map((i) => [i.id, i.pos])], [5, [[SWORD, 3]]]);
    for (const { id } of [b, d, e, f]) c.send(C2S.FUSION_PUT, { pos: 1, guid: `item-${id}` }); // kéo nhanh thì client xin cùng một ô
    await settle(c);
    assert.deepEqual(inventory().in('bench').map((x) => [x.id, x.pos]), [[a.id, 3], [b.id, 5], [d.id, 1], [e.id, 2], [f.id, 4]]);
    c.history.length = 0;
    c.send(C2S.FUSION_PUT, { pos: 5, guid: `item-${coat.id}` });
    await settle(c);
    assert.deepEqual(c.history.filter((m) => m.cmd === S2C.ITEM_MOVED).map((m) => JSON.parse(m.body)).map((m) => [m.guid, m.ft, m.tt]), [[`item-${b.id}`, 6, 0], [`item-${coat.id}`, 0, 6]], 'lò đầy thì món cũ về túi trước');
    assert.deepEqual([guids('bench')[5], guids('bag')], [COAT, { 0: SWORD }]);
    c.send(C2S.FUSION_TAKE, { guid: `item-${coat.id}` });
    await settle(c);
    assert.deepEqual([guids('bench')[5], guids('bag')], [undefined, { 0: SWORD, 1: COAT }]);
  });

  it('món trên lò không bán, không mặc được, giữ chỗ trong túi, và về túi khi thoát game', async () => {
    const c = await playerWith([...five(), [COAT]]);
    const list = await load(c);
    assert.equal(inventory().freeSlots, 108 - 6);
    c.send(C2S.SELL, { guids: [`item-${list[0].id}`] });
    c.send(C2S.EQUIP, { guid: `item-${list[0].id}`, ft: 1, pos: 0 });
    await settle(c);
    assert.equal(inventory().in('bench').length, 5);
    assert.equal(server.game.master.describe(saved('naruto').owner_id).items.filter((i) => i.place === 'bag').length, 6);
    await reloadWith(c, 'naruto', () => {});
    assert.deepEqual([inventory().in('bench').length, new Set(inventory().in('bag').map((e) => e.pos)).size], [0, 6]);
  });

  it('ghép được món cao hơn một phẩm: trừ bạc, hoàn bạc cường hóa, giữ phẩm chất tốt hơn', async () => {
    const c = await playerWith(five(SWORD, { level: 3, quality: 20 }));
    await load(c);
    await fuse(c);
    const sword = server.game.data.items.get(SWORD);
    assert.equal(strengthenSpent(sword, 3), [0, 1, 2].reduce((sum, i) => sum + strengthenCost(sword, i), 0));
    assert.deepEqual([results(c), told(c)], [[true], [36_494]]);
    assert.equal(saved('naruto').silver, 10_000 - COST + 5 * strengthenSpent(sword, 3));
    const [made] = inventory().in('bench');
    assert.deepEqual([rowsOf(SWORD).length, made.item.id, made.pos, made.level, made.quality], [0, GREEN, 5, 0, 20]);
    assert.deepEqual(c.history.filter((m) => m.cmd === S2C.ITEM_ADDED).map((m) => JSON.parse(m.body)).map((m) => [m.pt, m.item.id, m.item.pos]), [[6, GREEN, 5]]);
    assert.equal(rowsOf(GREEN)[0].place, 'bag', 'thoát game lúc này cũng không mất');
  });

  it('hụt thì mất bạc và bốn món xung quanh; VIP 4 không bao giờ hụt', async () => {
    const c = await playerWith(five(SWORD, { level: 2 }), { vipExp: 0 });
    const [center] = await load(c);
    const { fusion } = session();
    fusion.random = () => 0.8;
    await fuse(c);
    const sword = server.game.data.items.get(SWORD);
    assert.deepEqual([results(c), inventory().in('bench').map((e) => [e.id, e.pos, e.level]), rowsOf(GREEN)], [[false], [[center.id, 5, 2]], []]);
    assert.equal(saved('naruto').silver, 10_000 - COST + 4 * strengthenSpent(sword, 2));
    const vip = await playerWith(five(), {}, c);
    await load(vip);
    session().fusion.random = () => 0.999;
    await fuse(vip);
    assert.deepEqual(results(vip), [true]);
  });

  it('không ghép khi thiếu món, khác phẩm, còn ngọc, hết phẩm, đồ đặc biệt hoặc thiếu bạc; không mất gì', async () => {
    const cases = [
      [five().slice(1), 36_483], [[...five().slice(1), [GREEN]], 36_484], [[[SWORD], [SWORD], [SWORD], [SWORD], [SWORD, { gems: `[${GEM_ATTACK}]` }]], 36_486],
      [five(YELLOW), 36_482], [five(FORGED), 36_482], [five(), 4, { silver: COST - 1 }],
    ];
    let c = null;
    for (const [items, why, wallet] of cases) {
      c = await playerWith(items, wallet, c);
      await load(c);
      await fuse(c);
      assert.deepEqual([told(c), results(c), inventory().in('bench').length, saved('naruto').silver], [[why], [], items.length, wallet?.silver ?? 10_000]);
    }
  });

  it('lệch quá 20 cấp thì không ghép được, đúng 20 thì được', async () => {
    const c = await playerWith([...five(SWORD).slice(1), [2]]); // món cấp 1 và món cấp 20
    const { data } = server.game;
    const [low, high] = [data.items.get(SWORD), data.items.get(2)];
    await load(c);
    Object.assign(high, { useLevel: low.useLevel + 21 });
    await fuse(c);
    assert.deepEqual(told(c), [36_485]);
    Object.assign(high, { useLevel: low.useLevel + 20 });
    await fuse(c);
    assert.deepEqual(results(c), [true]);
  });

  it('gói sai thì bỏ qua', async () => {
    const c = await playerWith([[SWORD], [SET[0]], [GEM_ATTACK]]);
    const [sword, , gem] = inventory().in('bag');
    for (const data of [{}, { pos: 0, guid: `item-${sword.id}` }, { pos: 6, guid: `item-${sword.id}` }, { pos: 1.5, guid: `item-${sword.id}` }, { pos: 1, guid: `item-${gem.id}` }, { pos: 1, guid: 'x' }]) c.send(C2S.FUSION_PUT, data);
    for (const data of [{}, { guid: `item-${sword.id}` }]) c.send(C2S.FUSION_TAKE, data);
    c.send(C2S.PEAK_OPEN, { p: [{ guid: `item-${sword.id}`, pos: 2 }] });
    await settle(c);
    assert.deepEqual([inventory().in('bench').length, inventory().in('bag').length], [0, 3]);
  });

  it('người mới tới cấp 20 được mở lò, tặng năm vũ khí trắng, lần ghép thử luôn thành công', async () => {
    const c = await reloadWith(await newPlayer('naruto', 'naruto', { tutorial: true }), 'naruto', (id) => {
      sql('UPDATE characters SET level = 20, silver = 1000 WHERE id = ?').run(id);
      sql('DELETE FROM items').run();
    });
    await settle(c);
    assert.ok(session().guide.isOpen(UI.FUSION));
    assert.deepEqual(inventory().in('bag').map((e) => e.item.id), Array(5).fill(2));
    server.game.data.fusions.set(2, GREEN);
    session().fusion.random = () => 0.999;
    await load(c);
    await fuse(c);
    assert.deepEqual(results(c), [true]);
  });

  it('chữ trong bảng của client khớp với luật', async () => {
    const { dictionary } = server.game;
    const notice = splitTables(inflateSync(await dictionary.fileFor(new Set())).toString('utf8')).get('notice');
    assert.match(notice, /<warning><index>6487<\/index>/);
    const { tier } = server.game.data.items.get(YELLOW);
    assert.equal(tier, 5, 'phẩm vàng là phẩm cuối của bảng ghép');
  });
});
