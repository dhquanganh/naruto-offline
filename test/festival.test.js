import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ANCHOR, COINS } from '../src/game/data/festival.js';
import { Festival, festivalAt } from '../src/game/festival.js';
import { giftContents } from '../src/game/gift-text.js';
import { openItem } from '../src/game/loot.js';
import { BOOST_FLAT, EVENT_COINS, SCROLL } from './fixtures.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const data = () => server.game.data; // server chỉ có khi test bắt đầu chạy
const now = () => festivalAt(data().festivals, server.game.clock());
const DAY = 24 * 3_600_000;
const count = (id) => sql('SELECT COALESCE(SUM(count), 0) AS n FROM items WHERE item_id = ?').get(id).n;
const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const player = async ({ items = {}, features = {}, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, n] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), n);
    for (const [name, state] of Object.entries(features)) sql('INSERT OR REPLACE INTO character_features VALUES (?, ?, ?)').run(id, name, JSON.stringify(state));
  });
async function openShop(c) {
  c.send(C2S.OPEN_SHOP, { fun: 'openpkgshop' });
  return c.json(S2C.SHOP);
}
/** Sự kiện chạy bằng đồng hồ giả, chỉ đủ những thứ nó cần. */
function clocked(start) {
  const states = new Map();
  const log = { notices: [], gained: [] };
  const clock = { now: start };
  const festival = new Festival({
    game: server.game, notify: (title) => log.notices.push(title), gain: (_, items) => log.gained.push(...items), reward: (_, items) => log.gained.push(...items), send() {}, later() {},
    features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, value) },
  }, { now: () => clock.now });
  return { festival, clock, log };
}

describe('sự kiện hằng tuần', () => {
  it('mỗi tuần một sự kiện, đổi lúc 0 giờ thứ Hai, hết danh sách thì quay lại', () => {
    const at = (days, hours = 12) => festivalAt(data().festivals, ANCHOR.monday.getTime() + days * DAY + hours * 3_600_000);
    assert.deepEqual([at(0, 0), at(6, 23), at(7, 0), at(14), at(-1)].map((f) => [f.code, f.week]), [['122', 0], ['122', 0], ['121', 1], ['122', 2], ['121', -1]]);
    assert.equal(at(3).endsAt, ANCHOR.monday.getTime() + 7 * DAY);
    assert.deepEqual([at(0).coin, at(0).badge, at(0).rows[0].currency], [EVENT_COINS[1], BOOST_FLAT, -EVENT_COINS[0]], 'dòng đầu đổi tiền của sự kiện trước');
  });

  it('vào game được báo sự kiện và quà đăng nhập, mỗi ngày một lần', () => {
    const { festival, clock, log } = clocked(ANCHOR.monday.getTime() + 10 * 3_600_000);
    festival.start();
    festival.start();
    assert.deepEqual([log.notices.length, log.gained.map((g) => [g.item.id, g.count])], [1, [[EVENT_COINS[1], COINS.LOGIN]]]);
    clock.now += DAY;
    festival.start();
    assert.equal(log.notices[1], 'Quà đăng nhập');
    clock.now += 7 * DAY;
    festival.start();
    assert.match(log.notices[2], /Sự kiện mới/);
    assert.equal(log.gained.at(-1).item.id, EVENT_COINS[0]);
  });

  it('sang sự kiện mới thì giới hạn mua tính lại', () => {
    const { festival, clock } = clocked(ANCHOR.monday.getTime() + 1000);
    const scroll = () => festival.tabs(0)[0].rows.find((r) => r.item.id === SCROLL);
    const [tab] = festival.tabs(0);
    festival.bought(scroll(), 2);
    assert.deepEqual([scroll().left, festival.isOver(tab)], [3, false]);
    clock.now += 7 * DAY;
    assert.deepEqual([scroll().left, festival.isOver(tab)], [5, true]);
  });
});

describe('trang Sự kiện của cửa hàng', () => {
  it('đứng đầu, có đồng hồ và số còn lại; trang VIP theo bậc; hàng không dùng được thì bỏ', async () => {
    const c = await player();
    const shop = await openShop(c);
    assert.deepEqual([shop.lablenames[0], shop.limit.length], ['event', 1]);
    const [event] = shop.limit;
    assert.ok(event.start === 0 && event.end > 0 && event.end <= 7 * 86_400);
    const { coin } = now();
    assert.deepEqual(event.lable.itemlist.map((r) => [r.item.id, r.num, r.price, r.type]), [
      [coin, 15_000, 1, -EVENT_COINS.find((id) => id !== coin)], [coin, 3000, 2, 3], [BOOST_FLAT, 10, 10_000, -coin], [SCROLL, 5, 20, -coin], [250_502, 100, 2000, 12],
    ]);
    const vip = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET vip_exp = 4000').run());
    const [, tier] = (await openShop(vip)).limit;
    assert.deepEqual([tier.lable.lablename, tier.lable.itemlist.map((r) => [r.item.id, r.num])], ['eventvip', [[coin, 4000], [SCROLL, 4]]]);
  });

  it('mua thì trừ tiền sự kiện, số còn lại giảm, hết thì thôi', async () => {
    const { coin } = now();
    const c = await player({ items: { [coin]: 200 } });
    const before = count(coin);
    await openShop(c);
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 4, num: 2, type: 0 });
    const row = await c.json(S2C.SHOP_ROW);
    assert.deepEqual([row.lablename, row.item.sortid, row.item.num], ['event', 4, 3]);
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 4, num: 99, type: 0 });
    assert.equal((await c.json(S2C.SHOP_ROW)).item.num, 0);
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 4, num: 1, type: 0 });
    await settle(c);
    assert.deepEqual([count(SCROLL), before - count(coin)], [5, 100]);
    assert.equal((await openShop(c)).limit[0].lable.itemlist[3].num, 0, 'mở lại vẫn nhớ');
  });

  it('đổi tiền sự kiện trước, mua bằng nguyên bảo, trả bằng năng lượng bát môn', async () => {
    const { coin } = now();
    const old = EVENT_COINS.find((id) => id !== coin);
    const c = await player({ gold: 100, items: { [old]: 50 }, features: { gates: { chakra: 5000, shards: 0, gates: {}, crystals: [], refiners: [true, false, false, false], serial: 0 } } });
    const before = count(coin);
    await openShop(c);
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 1, num: 50, type: 0 });
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 2, num: 10, type: 0 });
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 5, num: 2, type: 0 });
    c.send(C2S.SHOP_BUY, { lablename: 'event', id: 5, num: 2, type: 0 }); // chỉ còn 1000, không đủ
    await settle(c);
    assert.deepEqual([count(coin) - before, count(old), saved('naruto').gold, count(250_502)], [60, 0, 80, 2]);
  });

  it('client đếm ngược xong thì xin lại trang', async () => {
    const c = await player();
    await openShop(c);
    c.send(C2S.SHOP_TAB_ENDED, { lablename: 'event' });
    const tab = await c.json(S2C.SHOP_LIMIT_TAB);
    assert.deepEqual([tab.lable.lablename, tab.lable.itemlist.length, tab.end > 0], ['event', 5, true]);
  });

  it('phiếu đổi huy hiệu VIP một lần mỗi sự kiện', async () => {
    const c = await player({ items: { 250_055: 30_000 } });
    const use = async () => {
      c.send(C2S.USE_ITEM, { guid: `item-${sql('SELECT id FROM items WHERE item_id = 250055').get().id}` });
      await settle(c);
    };
    await use();
    assert.deepEqual([count(250_055), count(BOOST_FLAT)], [15_000, 1]);
    await use();
    assert.deepEqual([count(250_055), count(BOOST_FLAT)], [15_000, 1]);
  });
});

describe('hộp quà sự kiện', () => {
  const box = (tips) => ({ id: 1, tips, type: 6, gift: true, useLevel: 1 });
  it('hộp ghi "một trong" chỉ cho một món, hộp khác cho hết', () => {
    const list = 'Bạc*10 triệu<br>Cuộn (B)*3<br>Lệnh bài tìm kiếm Kate*5';
    const one = giftContents(box(`Chứa một trong các vật phẩm ngẫu nhiên:<br>${list}`), data().items, { random: () => 0 });
    assert.deepEqual(one, { reward: { silver: 10_000_000 }, items: [] });
    const all = giftContents(box(`Nội dung:<br>${list}`), data().items);
    assert.deepEqual([all.reward, all.items.map((i) => [i.item.id, i.count]).filter(([id]) => id === 250_090)], [{ silver: 10_000_000 }, [[250_090, 5]]]);
  });

  it('"Xu sk" là tiền của sự kiện đang diễn ra', () => {
    const opened = openItem(box('Nội dung:<br>Xu sk*250'), 60, data(), { coin: EVENT_COINS[0] });
    assert.deepEqual(opened.items.map((i) => [i.item.id, i.count]), [[EVENT_COINS[0], 250]]);
    assert.equal(openItem(box('Nội dung:<br>Xu sk*250'), 60, data()), null);
  });
});
