import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ITEM } from '../src/game/data/tables.js';
import { Inventory } from '../src/game/inventory.js';
import { BOOST_FLAT, BOOST_OTHER, BOOST_RATE, COAT, FORGED, GEM_ATTACK, GEM_HP, GIFT, MATE, MATE_CARD, MATE_PLUS, RECIPE, SCROLL, SET, SHARD, SHARD_PRODUCT, SWORD, TSU } from './fixtures.js';
import { readAllFighters, readFighterChange, readForge, readGuidItem, readPacket, readPlayerPart, readRole, readStore } from './game-client.js';
import { cell, newPlayer, reloadWith, saved, server } from './game-player.js';

const MAIN = 1;
const STARTER = 259_001;

const bag = (c) => readPacket(c.history.findLast((m) => m.cmd === S2C.PACKET_INFO).body);
const storage = (c) => readStore(c.history.findLast((m) => m.cmd === S2C.STORAGE_INFO).body);
const inBag = (c, id) => bag(c).find((i) => i.id === id);
const worn = (c, id = MAIN) => readRole(c.role).fighters.find((f) => f.id === id).equips.filter(Boolean);
const rows = (name, item) => sql('SELECT * FROM items WHERE character_id = ? AND item_id = ?').all(saved(name).id, item);
/** Túi đồ dựng thẳng từ database, để thử những việc không có gói tin riêng. */
const inventoryOf = (name) => new Inventory({ character: saved(name), game: server.game, send() {} });
const wallet = async (c) => readPlayerPart(await c.expect(S2C.PLAYER_PART));
const fighter = async (c) => readFighterChange(await c.expect(S2C.FIGHTER));

/** Người chơi có sẵn đồ và tiền. items: [mã, số lượng, { cột: giá trị }]. */
async function playerWith({ items = [], ninjas = [], ...columns } = {}) {
  const c = await newPlayer('naruto');
  return reloadWith(c, 'naruto', (id) => {
    for (const [key, value] of Object.entries(columns)) sql(`UPDATE characters SET ${key} = ? WHERE id = ?`).run(value, id);
    for (const ninja of ninjas) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, ninja);
    sql('DELETE FROM items').run();
    for (const [item, count = 1, extra = {}] of items) {
      const all = { character_id: id, item_id: item, count, ...extra };
      sql(`INSERT INTO items (${Object.keys(all).join(', ')}) VALUES (${Object.keys(all).map(() => '?').join(', ')})`).run(...Object.values(all));
    }
  });
}
const equip = (c, item, ft = MAIN, pos = item.slot) => c.send(C2S.EQUIP, { guid: item.guid, ft, pos });

/** Gửi một yêu cầu không hợp lệ: server không được trả lời gì, trừ những mã trong allowed. */
async function ignored(c, cmd, data, allowed = []) {
  c.history.length = 0;
  c.send(cmd, data);
  c.send(C2S.MOVE, cell(0, 5));
  await c.expect(S2C.OBJECT_ADJUST);
  assert.deepEqual(c.history.map((m) => m.cmd), [...allowed, S2C.OBJECT_ADJUST]);
}

const FRUIT = 250_018; // trái cây nuôi thú, không bấm đúp được

describe('túi và kho', () => {
  it('nhân vật mới có Gói Ninja, mở ra bạc và gói kế tiếp', async () => {
    const c = await newPlayer('naruto');
    const pack = inBag(c, STARTER);
    assert.equal(pack.pos, 0);
    c.send(C2S.USE_ITEM, { guid: pack.guid });
    assert.equal((await c.json(S2C.ITEM_REMOVED)).guid, pack.guid);
    assert.deepEqual(await c.json(S2C.ITEM_ADDED).then(({ pt, item }) => [pt, item.id, item.pos]), [0, STARTER + 1, 0]);
    const { awards } = await c.json(S2C.AWARD_HINT);
    assert.deepEqual([awards.silver, awards.awards.map((a) => a.item.id)], ['8888', [STARTER + 1]]);
    assert.equal(saved('naruto').silver, 8888);
  });

  it('vật phẩm không dùng được hoặc chưa đủ cấp thì báo và giữ nguyên', async () => {
    const c = await playerWith({ items: [[FRUIT, 3], [250_801]] });
    for (const id of [FRUIT, 250_801]) {
      c.send(C2S.USE_ITEM, { guid: inBag(c, id).guid });
      assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Chưa dùng được');
    }
    assert.equal(rows('naruto', FRUIT)[0].count, 3);
    await ignored(c, C2S.USE_ITEM, { guid: 'item-999999' });
    await ignored(c, C2S.USE_ITEM, { guid: { $gt: '' } });
  });

  it('vị trí do client xếp được lưu; dữ liệu sai bị bỏ qua', async () => {
    let c = await playerWith({ items: [[SWORD], [COAT], [SCROLL, 2]] });
    const [sword, coat, scroll] = [SWORD, COAT, SCROLL].map((id) => inBag(c, id));
    assert.deepEqual([sword.pos, coat.pos, scroll.pos], [0, 1, 2]);
    await ignored(c, C2S.BAG_POSITIONS, { p: [{ guid: sword.guid, pos: 1 }, { guid: coat.guid, pos: 9999 }, { guid: 'item-0', pos: 3 }] });
    await ignored(c, C2S.BAG_POSITIONS, { p: 'x' });
    c = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual([SWORD, COAT, SCROLL].map((id) => inBag(c, id).pos), [1, 0, 2], 'món bị chiếm chỗ dời sang ô trống');
  });

  it('gộp chồng, cất kho và lấy ra', async () => {
    let c = await playerWith({ items: [[SCROLL, 990], [SCROLL, 20], [SWORD]] });
    const [big, small] = bag(c).filter((i) => i.id === SCROLL);
    c.send(C2S.STACK_ITEM, { guid: small.guid, tguid: big.guid });
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.c, 999);
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.c, 11);
    await ignored(c, C2S.STACK_ITEM, { guid: small.guid, tguid: inBag(c, SWORD).guid });
    c.send(C2S.TO_STORE, { guid: small.guid });
    assert.deepEqual(await c.json(S2C.ITEM_MOVED).then((m) => [m.guid, m.ft, m.tt]), [small.guid, 0, 4]);
    c = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual(storage(c).map((i) => [i.id, i.count]), [[SCROLL, 11]]);
    c.send(C2S.FROM_STORE, { guid: storage(c)[0].guid });
    assert.deepEqual(await c.json(S2C.ITEM_MOVED).then((m) => [m.ft, m.tt]), [4, 0]);
    await ignored(c, C2S.FROM_STORE, { guid: big.guid });
  });

  it('bán rồi mua lại đúng món đó', async () => {
    const c = await playerWith({ silver: 0, items: [[SWORD, 1, { level: 3, quality: 12 }], [SCROLL, 5]] });
    const sword = inBag(c, SWORD);
    c.send(C2S.SELL_ITEM, { guids: [sword.guid, sword.guid, 'item-0'] });
    await c.expect(S2C.ITEM_REMOVED);
    assert.equal(Number((await wallet(c)).silver), sword.price);
    assert.ok(sword.price > 80, 'giá đã gồm một phần bạc cường hóa');
    await ignored(c, C2S.SELL_ITEM, { guids: [sword.guid] });
    c.send(C2S.OPEN_SHOP, { fun: 'openpkgshop' });
    const shop = await c.json(S2C.SHOP);
    assert.deepEqual([shop.showrepo, shop.lablenames.at(-1)], [false, 'sold']);
    const [row] = shop.normal.at(-1).lable.itemlist;
    assert.deepEqual([row.price, row.item.eq.sl], [sword.price, 3]);
    c.send(C2S.SHOP_BUY, { lablename: 'sold', id: 1, num: 5, type: 0 });
    assert.equal(Number((await wallet(c)).silver), 0);
    const { item } = await c.json(S2C.ITEM_ADDED);
    assert.deepEqual([item.id, item.eq.sl, item.eq.pp], [SWORD, 3, 12]);
    assert.notEqual(item.guid, sword.guid);
    assert.ok(!(await c.json(S2C.SHOP)).lablenames.includes('sold'));
    await ignored(c, C2S.SHOP_BUY, { lablename: 'sold', id: 1, num: 1, type: 0 });
  });

  it('mảnh gom đủ thì thành trang bị', async () => {
    const c = await playerWith({ items: [[SHARD, 3]] });
    assert.equal(inBag(c, SHARD).product.id, SHARD_PRODUCT);
    const inventory = inventoryOf('naruto');
    inventory.add(server.game.data.items.get(SHARD), 6);
    assert.deepEqual([inventory.count(SHARD), rows('naruto', SHARD)[0].count, rows('naruto', SHARD_PRODUCT).length], [1, 1, 2]);
  });

  it('túi đầy thì vào kho, kho cũng đầy thì trả lại phần dư', async () => {
    await playerWith({ items: Array.from({ length: 107 }, () => [SWORD]) });
    const inventory = inventoryOf('naruto');
    const coat = server.game.data.items.get(COAT);
    assert.equal(inventory.add(coat, 3), 0);
    assert.deepEqual([inventory.in('bag').length, inventory.in('store').length], [108, 2]);
    assert.equal(inventory.add(coat, 200), 40);
  });
});

describe('trang bị', () => {
  it('mặc vào thì chỉ số tăng, tháo ra thì về như cũ', async () => {
    let c = await playerWith({ items: [[SWORD]] });
    const [before] = readRole(c.role).fighters;
    const sword = inBag(c, SWORD);
    equip(c, sword);
    assert.deepEqual(await c.json(S2C.ITEM_MOVED), { guid: sword.guid, ft: 0, fg: 0, fp: 0, tt: 2, tg: MAIN, tp: 0 });
    assert.equal((await fighter(c)).attack, before.attack + 100);
    c = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual(worn(c).map((e) => e.id), [SWORD]);
    assert.equal(bag(c).length, 0);
    c.send(C2S.UNEQUIP, { guid: worn(c)[0].guid });
    assert.deepEqual(await c.json(S2C.ITEM_MOVED).then((m) => [m.ft, m.fg, m.tt]), [2, MAIN, 0]);
    assert.equal((await fighter(c)).attack, before.attack);
  });

  it('đang mặc món khác thì đổi chỗ cho nhau', async () => {
    let c = await playerWith({ items: [[SCROLL], [100_102], [SWORD, 1, { place: 'worn', wearer: MAIN, pos: 0 }]] });
    const better = inBag(c, 100_102);
    equip(c, better);
    assert.deepEqual(await c.json(S2C.ITEM_SWAPPED).then((m) => [m.guid1, m.guid2, m.ft, m.tt, m.tg]), [better.guid, worn(c)[0].guid, 0, 2, MAIN]);
    c = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual([worn(c).map((e) => e.id), bag(c).map((i) => [i.id, i.pos])], [[100_102], [[SCROLL, 0], [SWORD, 1]]]);
  });

  it('không mặc được: sai ô, chưa đủ cấp, không phải trang bị, người không có', async () => {
    const c = await playerWith({ items: [[SWORD], [SHARD_PRODUCT], [SCROLL]] });
    const failed = [[SWORD, MAIN, 1], [SHARD_PRODUCT, MAIN, 0], [SCROLL, MAIN, 0], [SWORD, MATE, 0]];
    for (const [id, ft, pos] of failed) {
      equip(c, inBag(c, id), ft, pos);
      assert.deepEqual(await c.json(S2C.EQUIP_RESULT), { suc: false });
    }
    c.send(C2S.UNEQUIP, { guid: inBag(c, SWORD).guid });
    assert.deepEqual(await c.json(S2C.UNEQUIP_RESULT), { suc: false });
  });

  it('đồng đội thăng cấp thì vẫn mặc đồ cũ', async () => {
    let c = await playerWith({ silver: 5000, cards: 50, fame: 1000, level: 12, ninjas: [MATE], items: [[SWORD, 1, { place: 'worn', wearer: MATE, pos: 0 }], [SCROLL, 1]] });
    c.send(C2S.UPGRADE_NINJA, { fightid: MATE });
    const members = readAllFighters(await c.expect(S2C.ALL_FIGHTERS));
    assert.deepEqual(members.find((f) => f.id === MATE_PLUS).equips.filter(Boolean).map((e) => e.id), [SWORD]);
    c = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual(worn(c, MATE_PLUS).map((e) => e.id), [SWORD]);
  });

  it('đủ bộ thì có thêm máu, chakra và tấn công', async () => {
    const wear = (ids) => ids.map((id, pos) => [id, 1, { place: 'worn', wearer: MAIN, pos }]);
    const stats = [];
    for (const count of [2, 3, 4, 6]) {
      const c = await playerWith({ items: wear(SET.slice(0, count)) });
      stats.push(readRole(c.role).fighters[0]);
      const { suit } = worn(c)[0];
      assert.deepEqual([suit.items, suit.tips.map((t) => t.count)], [SET, [3, 4, 5, 6]]);
      await c.close();
      sql('DELETE FROM users').run();
    }
    const [two, three, four, six] = stats;
    assert.equal(three.hp - two.hp, 1600);
    assert.deepEqual([three.chakra - two.chakra, four.chakra - three.chakra], [0, 20]);
    assert.deepEqual([six.attack - four.attack, six.specialAttack - four.specialAttack], [160, 160]);
  });
});

describe('cường hóa, tẩy luyện và ngọc', () => {
  it('cường hóa từng cấp hoặc hết bạc, không vượt cấp nhân vật', async () => {
    const c = await playerWith({ level: 10, silver: 100_000, items: [[SWORD, 1, { place: 'worn', wearer: MAIN, pos: 0 }]] });
    const [sword] = worn(c);
    c.send(C2S.STRENGTHEN_RATE);
    assert.deepEqual(await c.json(S2C.STRENGTHEN_RATE), { rate: 100, up: true });
    c.send(C2S.STRENGTHEN, { guid: sword.guid, fighterId: MAIN, ug: false, fast: false });
    assert.equal(Number((await wallet(c)).silver), 100_000 - sword.cost);
    const { where, gl, item } = await c.json(S2C.ITEM_CHANGED);
    assert.deepEqual([where, gl, item.eq.sl, item.eq.pps[0]], [2, MAIN, 1, { type: 45, base: 100, count: 105, nc: 110 }]);
    await fighter(c);
    c.send(C2S.STRENGTHEN, { guid: sword.guid, fighterId: MAIN, ug: false, fast: true });
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.eq.sl, 10);
    await fighter(c);
    await ignored(c, C2S.STRENGTHEN, { guid: sword.guid, fast: true });
  });

  it('thiếu bạc thì không cường hóa', async () => {
    const c = await playerWith({ level: 10, silver: 10, items: [[SWORD]] });
    await ignored(c, C2S.STRENGTHEN, { guid: inBag(c, SWORD).guid, fast: true });
  });

  it('tẩy luyện: xem trước, giữ hoặc bỏ', async () => {
    let c = await playerWith({ level: 40, silver: 100_000_000, items: [[SWORD, 1, { quality: 20 }]] });
    const { guid } = inBag(c, SWORD);
    let result;
    do {
      c.send(C2S.REFINE, { guid });
      result = readGuidItem(await c.expect(S2C.REFINED));
    } while (result.item.quality === 20);
    assert.equal(rows('naruto', SWORD)[0].quality, 20, 'chưa chọn giữ thì chưa đổi');
    c = await reloadWith(c, 'naruto', () => {});
    c.send(C2S.REFINE_QUERY, { guid });
    assert.equal(readGuidItem(await c.expect(S2C.REFINE_PENDING)).item.quality, result.item.quality);
    c.send(C2S.REFINE_SAVE, { guid, issave: true });
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.eq.pp, result.item.quality);
    await c.expect(S2C.REFINE_SAVED);
    await ignored(c, C2S.REFINE_SAVE, { guid, issave: true });
  });

  it('khảm, tháo và ghép ngọc', async () => {
    const c = await playerWith({ silver: 5000, items: [[SWORD, 1, { place: 'worn', wearer: MAIN, pos: 0 }], [GEM_ATTACK, 5], [GEM_HP, 1]] });
    const [before] = readRole(c.role).fighters;
    const [sword] = worn(c);
    const [attack, hp] = [GEM_ATTACK, GEM_HP].map((id) => inBag(c, id));
    c.send(C2S.EMBED_GEM, { guid: attack.guid, eqguid: sword.guid });
    assert.equal((await fighter(c)).attack, before.attack + 50);
    await c.expect(S2C.GEM_CHANGED);
    await ignored(c, C2S.EMBED_GEM, { guid: attack.guid, eqguid: sword.guid }); // trùng loại
    c.send(C2S.EMBED_GEM, { guid: hp.guid, eqguid: sword.guid });
    assert.equal((await fighter(c)).hp, before.hp + 50);
    await c.expect(S2C.GEM_CHANGED);
    c.send(C2S.REMOVE_GEM, { guid: sword.guid, itemId: GEM_HP });
    assert.equal((await fighter(c)).hp, before.hp);
    await c.expect(S2C.GEM_CHANGED);
    await ignored(c, C2S.REMOVE_GEM, { guid: sword.guid, itemId: GEM_HP });

    await ignored(c, C2S.MERGE_GEM, { guid: attack.guid, count: 2 });
    await ignored(c, C2S.MERGE_GEM, { guid: attack.guid, count: -1 });
    c.send(C2S.MERGE_GEM, { guid: attack.guid, count: 1 });
    await c.expect(S2C.GEM_MERGED);
    assert.deepEqual([rows('naruto', GEM_ATTACK)[0].count, rows('naruto', GEM_ATTACK + 1)[0].count, saved('naruto').silver], [1, 1, 4500]);
  });
});

describe('cửa hàng', () => {
  const open = async (c, fun = 'openpkgshop') => {
    c.send(C2S.OPEN_SHOP, { fun });
    return c.json(S2C.SHOP);
  };

  it('chỉ bán hàng dùng được, giá đúng loại tiền', async () => {
    const c = await playerWith({ level: 1 });
    const shop = await open(c);
    assert.deepEqual([shop.lablenames, shop.dn.length], [['event', 'equip', 'rare', 'forge', 'gem', 'card', 'goods'], 7]);
    const tab = Object.fromEntries(shop.normal.map((t) => [t.lable.lablename, t.lable.itemlist]));
    assert.deepEqual(tab.gem.map((r) => [r.item.id, r.price, r.type]), [[GEM_ATTACK, 15, 3], [161_700, 15, 3]]);
    assert.deepEqual(tab.card.map((r) => [r.item.id, r.type]), [[MATE_CARD, 22], [90_099, 22]], 'thẻ không ai bán thì bản offline bán thêm');
    assert.deepEqual(tab.forge.map((r) => [r.item.id, r.price, r.type]), [[RECIPE, 30, -TSU]]);
    assert.ok(tab.equip.every((r) => r.price > r.item.sm && r.type === 2 && r.num === -1 && r.id === 0));
    for (const [button, tab] of [['cardshop', 'card'], ['changeshop', 'form'], ['epshop', 'rare']]) assert.deepEqual((await open(c, button)).lablenames, [tab]);
  });

  it('mua thì trừ tiền và nhận hàng; yêu cầu sai bị bỏ qua', async () => {
    const c = await playerWith({ gold: 40, silver: 2000 });
    await ignored(c, C2S.SHOP_BUY, { lablename: 'equip', id: 1, num: 1, type: 0 }); // chưa mở cửa hàng
    await open(c);
    c.send(C2S.SHOP_BUY, { lablename: 'gem', id: 1, num: 2, type: 0 });
    assert.equal((await wallet(c)).gold, 10);
    assert.deepEqual(await c.json(S2C.ITEM_ADDED).then((m) => [m.item.id, m.item.c]), [GEM_ATTACK, 2]);
    c.send(C2S.SHOP_BUY, { lablename: 'equip', id: 1, num: 2, type: 0 });
    for (let i = 0; i < 2; i += 1) assert.deepEqual(await c.json(S2C.ITEM_ADDED).then((m) => [m.item.id, m.item.eq.pp]), [SWORD, 0]);
    for (const bad of [{ num: 1 }, { num: 0 }, { num: -5 }, { num: 1.5 }, { num: 1e9 }, { id: 99 }, { lablename: 'constructor' }]) {
      await ignored(c, C2S.SHOP_BUY, { lablename: 'gem', id: 1, num: 1, type: 0, ...bad });
    }
  });

  it('túi đầy thì không bán', async () => {
    const c = await playerWith({ silver: 5000, items: Array.from({ length: 108 }, () => [SWORD]) });
    await open(c);
    c.send(C2S.SHOP_BUY, { lablename: 'equip', id: 1, num: 1, type: 0 });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Túi đã đầy');
    assert.equal(saved('naruto').silver, 5000);
  });
});

describe('mọi loại vật phẩm trong bảng của game', () => {
  it('chỉ trang bị mới có màu phẩm, để client không vẽ lấp lánh lên món khác', () => {
    const { data, itemMsg } = server.game;
    const items = [...data.items.values()];
    const colorOf = (item) => itemMsg.itemObject({ item, count: 1 }).color;
    const equips = items.filter((i) => i.type === ITEM.EQUIP);
    assert.deepEqual(equips.map(colorOf), equips.map((i) => i.color));
    assert.deepEqual([...new Set(items.filter((i) => i.type !== ITEM.EQUIP).map(colorOf))], [1]);
  });

  it('đều gửi được cho client, cả dạng nhị phân lẫn JSON', async () => {
    const { data, itemMsg } = server.game;
    const types = new Set();
    for (const item of data.items.values()) {
      types.add(item.type);
      const [read] = readPacket(itemMsg.bag([{ id: 1, item, pos: 0 }])[1]);
      const object = itemMsg.itemObject({ id: 1, item });
      assert.deepEqual([read.id, read.type, object.id, object.type], [item.id, item.type, item.id, item.type]);
    }
    assert.deepEqual([...types].sort((a, b) => a - b), [1, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('bùa tăng chỉ số cả đội, còn tác dụng khi vào lại, hết hạn thì mất', async () => {
    let c = await playerWith({ items: [[BOOST_FLAT, 2], [BOOST_RATE], [BOOST_OTHER]] });
    const [before] = readRole(c.role).fighters;
    c.send(C2S.USE_ITEM, { guid: inBag(c, BOOST_FLAT).guid });
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.c, 1);
    assert.deepEqual((await c.json(S2C.BUFF_LIST)).buffs.map((b) => [b.id, b.t, b.time]), [[5065, 7, 3600]]);
    assert.equal(readAllFighters(await c.expect(S2C.ALL_FIGHTERS))[0].attack, before.attack + 1000);
    c.send(C2S.USE_ITEM, { guid: inBag(c, BOOST_RATE).guid });
    assert.equal(readAllFighters(await c.expect(S2C.ALL_FIGHTERS))[0].hp, Math.round(before.hp * 1.5));
    c.send(C2S.USE_ITEM, { guid: inBag(c, BOOST_FLAT).guid });
    const longer = (await c.json(S2C.BUFF_LIST)).buffs.find((b) => b.id === 5065);
    assert.ok(longer.time > 7100, 'dùng thêm thì cộng thời gian');
    await c.expect(S2C.ALL_FIGHTERS);
    c.send(C2S.USE_ITEM, { guid: inBag(c, BOOST_OTHER).guid });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Chưa dùng được');

    c = await reloadWith(c, 'naruto', () => sql('UPDATE character_boosts SET ends_at = 1 WHERE boost_id = 5066').run());
    assert.deepEqual(readRole(c.role).fighters.map((f) => [f.attack, f.hp]), [[before.attack + 1000, before.hp]]);
    c.send(C2S.CLEAR_BOOST, { id: 5065 });
    assert.deepEqual((await c.json(S2C.BUFF_LIST)).buffs, []);
    await ignored(c, C2S.CLEAR_BOOST, { id: 5065 });
  });

  it('rèn: xem trước, đủ nguyên liệu thì đổi món đang mặc lấy món mới', async () => {
    const sword = [SWORD, 1, { place: 'worn', wearer: MAIN, pos: 0, level: 4, quality: 8, gems: `[${GEM_ATTACK}]` }];
    const c = await playerWith({ level: 5, gold: 200, items: [sword, [RECIPE], [TSU, 25]] });
    const { guid } = inBag(c, RECIPE);
    c.send(C2S.USE_ITEM, { guid });
    const panel = readForge(await c.expect(S2C.FORGE));
    assert.deepEqual([panel.guid, panel.materials.map((m) => [m.item.id, m.count]), panel.base.level, panel.plain.id], [guid, [[TSU, 20]], 4, FORGED]);
    assert.deepEqual([panel.keepLevel.level, panel.keepQuality.quality, panel.keepBoth.level], [4, 8, 4]);
    await ignored(c, C2S.FORGE, { itemguid: guid, holdlevel: true, holdquality: true, isuseyb: false }); // thiếu vàng
    c.send(C2S.FORGE, { itemguid: guid, holdlevel: true, holdquality: false, isuseyb: false });
    await fighter(c);
    const [forged] = rows('naruto', FORGED);
    assert.deepEqual([forged.level, forged.quality, forged.place, saved('naruto').gold], [4, 20, 'bag', 0]);
    assert.deepEqual([SWORD, RECIPE].map((id) => rows('naruto', id).length), [0, 0]);
    assert.deepEqual([rows('naruto', TSU)[0].count, rows('naruto', GEM_ATTACK)[0].count], [5, 1], 'ngọc trả về túi');
  });

  it('hộp quà lấy nội dung từ câu mô tả, bỏ qua thứ không biết', async () => {
    const c = await playerWith({ silver: 0, items: [[GIFT]] });
    c.send(C2S.USE_ITEM, { guid: inBag(c, GIFT).guid });
    const { awards } = await c.json(S2C.AWARD_HINT);
    assert.deepEqual([awards.silver, awards.awards.map((a) => [a.item.id, a.count])], ['28888', [[SCROLL, 3], [90_099, 2]]]);
    assert.equal(saved('naruto').silver, 28_888);
  });

  it('thẻ chiêu mộ tức thời đưa người vào đội, đã có rồi thì giữ lại thẻ', async () => {
    const c = await playerWith({ items: [[290_000 + MATE, 2]] });
    const { guid } = inBag(c, 290_000 + MATE);
    c.send(C2S.USE_ITEM, { guid });
    assert.deepEqual(readAllFighters(await c.expect(S2C.ALL_FIGHTERS)).map((f) => f.id), [MAIN, MATE]);
    await c.json(S2C.ITEM_CHANGED);
    c.send(C2S.USE_ITEM, { guid });
    await c.json(S2C.MESSAGE_BOX);
    assert.equal(rows('naruto', 290_000 + MATE)[0].count, 1);
  });

  it('đổi hàng bằng vật phẩm: thiếu thì báo, đủ thì trừ', async () => {
    const c = await playerWith({ items: [[TSU, 40]] });
    c.send(C2S.OPEN_SHOP, { fun: 'openpkgshop' });
    await c.json(S2C.SHOP);
    c.send(C2S.SHOP_BUY, { lablename: 'forge', id: 1, num: 2, type: 0 });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Chưa đủ nguyên liệu');
    c.send(C2S.SHOP_BUY, { lablename: 'forge', id: 1, num: 1, type: 0 });
    assert.equal((await c.json(S2C.ITEM_CHANGED)).item.c, 10);
    assert.equal((await c.json(S2C.ITEM_ADDED)).item.id, RECIPE);
  });
});
