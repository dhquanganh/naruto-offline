import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { sql } from '../src/config/db.js';
import { Boosts } from '../src/game/boosts.js';
import { C2S, S2C } from '../src/game/commands.js';
import { FIRST_BUFF } from '../src/game/custom-buffs.js';
import { fieldsOf, recordsOf, splitTables } from '../src/game/data/tables.js';
import { shopTabs } from '../src/game/shop.js';
import * as User from '../src/models/user.model.js';
import { newPlayer, reloadWith, saved, server, session, settle } from './game-player.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const DAY = 86_400;
const FIRE = { name: 'Ý chí của lửa', note: 'Dòng một\nDòng hai', color: 6, forever: false, seconds: 7 * DAY, effects: [{ type: 3, percent: true, value: 10 }, { type: 45, percent: false, value: 5000 }], picture: { icon: 500 } };

/** Dữ liệu game dùng chung cho cả file kiểm thử, nên buff của bài trước phải dọn đi. */
afterEach(() => {
  const { buffs, data } = server.game;
  for (const { id } of buffs.all) {
    data.boosts.delete(id);
    data.items.delete(id);
  }
  buffs.state = { serial: 0, list: [] };
  server.game.forgetCatalog();
  server.game.dictionary.refresh();
});

async function admin() {
  const { user, token } = await server.app.signUp('admin');
  User.setRole(user.id, 'admin');
  const call = async (method, path, body) => {
    const { status, body: data } = await server.app.api(method, `/admin${path}`, { token, body });
    return { code: status, ...data };
  };
  return { call, token, make: async (changes = {}) => (await call('POST', '/buffs', { ...FIRE, ...changes })).buff };
}
async function hero(call, name, level = 50) {
  const { user } = await server.app.signUp(name);
  await call('POST', `/users/${user.id}/character`, { name, school: 0, sex: 0 });
  await call('PATCH', `/users/${user.id}/character`, { level });
  return user.id;
}
const tablesFor = async (userId) => {
  server.game.prepareSteps(userId);
  const res = await fetch(`${server.app.url}/cdn_rus/u-${userId}/Resource/ui/newshare/CompressXML.swf`);
  return splitTables(inflateSync(Buffer.from(await res.arrayBuffer())).toString('utf8'));
};
const rowOf = (tables, table, tag, id) => recordsOf(tables.get(table), tag).map(fieldsOf).find((f) => Number(f.编号) === id);

describe('buff tự tạo: tạo và sửa', () => {
  it('tạo xong thì thành bùa và món đồ thật trong dữ liệu game', async () => {
    const { call, make } = await admin();
    const buff = await make();
    assert.deepEqual([buff.id, buff.url], [FIRST_BUFF, '/cdn_rus/Resource/icon/500.png']);
    const boost = server.game.data.boosts.get(buff.id);
    assert.deepEqual([boost.effects, boost.seconds, boost.timing], [[{ type: 3, value: 0.1 }, { type: 45, value: 5000 }], 7 * DAY, 1]);
    const { items, power } = await call('GET', '/catalog');
    const item = items.find((i) => i.id === buff.id);
    assert.deepEqual([item.name, item.group, item.works, item.color], ['Ý chí của lửa', 'custom', true, 6]);
    assert.equal(power.boosts.find((b) => b.id === buff.id).text, 'Máu +10%, Công +5.000');
    assert.equal((await make({ name: 'Khác', itemName: 'Bình <lửa>', itemLevel: 30 })).id, FIRST_BUFF + 1);
    const other = (await call('GET', '/catalog')).items.find((i) => i.id === FIRST_BUFF + 1);
    assert.deepEqual([other.name, other.level], ['Bình <lửa>', 30], 'món đồ có tên và cấp dùng riêng');
    assert.deepEqual((await call('GET', '/buffs')).buffs.map((b) => b.name), ['Ý chí của lửa', 'Khác']);
  });

  it('từ chối dữ liệu sai, có câu giải thích', async () => {
    const { call } = await admin();
    const effect = (changes) => ({ effects: [{ ...FIRE.effects[0], ...changes }] });
    const wrong = [
      { name: ' ' }, { name: 'a\nb' }, { color: 9 }, { itemLevel: 0 }, { itemLevel: 121 }, { seconds: 5 }, { effects: [] }, effect({ value: 101 }), effect({ percent: false, value: 1 }), effect({ type: 20_001 }), effect({ type: 1101, percent: false, value: 50 }),
      { picture: undefined }, { picture: { drawing: 'không-có' } }, { picture: { drawing: 'khongco' } }, { picture: { png: Buffer.from('không phải ảnh').toString('base64') } }, { effects: Array(11).fill(FIRE.effects[0]) },
    ];
    for (const body of wrong) {
      const { code, error } = await call('POST', '/buffs', { ...FIRE, ...body });
      assert.deepEqual([code, typeof error.message], [400, 'string'], JSON.stringify(body));
    }
    assert.deepEqual((await call('GET', '/buffs')).buffs, []);
    const { token } = await server.app.signUp('naruto');
    assert.equal((await server.app.api('POST', '/admin/buffs', { token, body: FIRE })).status, 403);
  });

  it('hình: tải lên, hình vẽ sẵn, hình của game; sửa mà không chọn lại thì giữ hình cũ', async () => {
    const { call, make } = await admin();
    const get = async (url) => { const r = await fetch(server.app.url + url); return [r.status, r.headers.get('content-type'), Buffer.from(await r.arrayBuffer()).toString('base64')]; };
    const own = await make({ picture: { png: PNG } });
    assert.deepEqual([own.url, own.picture], [`/cdn_rus/Resource/icon/${own.id}.png`, { uploaded: true }]);
    assert.deepEqual(await get(own.url), [200, 'image/png', PNG]);
    const { buff } = await call('PUT', `/buffs/${own.id}`, { ...FIRE, name: 'Tên mới', picture: undefined });
    assert.deepEqual([buff.name, buff.picture], ['Tên mới', { uploaded: true }]);
    const { buff: drawn } = await call('PUT', `/buffs/${own.id}`, { ...FIRE, picture: { drawing: 'heart' } });
    assert.deepEqual((await get(drawn.url)).slice(0, 2), [200, 'image/png']);
    assert.notEqual((await get(drawn.url))[2], PNG);
  });

  it('client nhận tên, mô tả và chỉ số trong bảng dữ liệu; dấu @ và < không làm hỏng file', async () => {
    const { call, make } = await admin();
    const id = await hero(call, 'naruto');
    const buff = await make({ name: 'A@B <i>', note: 'x@y\n<b>' });
    const tables = await tablesFor(id);
    const row = rowOf(tables, 'skill', '非战斗buff', buff.id);
    const plain = (text) => text.replaceAll('&#64;', '@');
    assert.deepEqual([plain(row.名称), plain(row.Tips), row.Icon, row.功能1, row.数值1, row.持续时间], ['<font color="#FF4444">A@B &lt;i&gt;</font>', 'x@y<br>&lt;b&gt;', '500', '3', '0.1', String(7 * DAY)]);
    const item = rowOf(tables, 'item', 'buff道具', buff.id);
    assert.deepEqual([plain(item.道具名), item.buff编号, item.名字颜色, item.可叠加上限, item.使用等级], ['A@B &lt;i&gt;', String(buff.id), '6', '999', '1'], 'tên món đồ là HTML nên dấu < phải được mã hóa');
    assert.ok(tables.has('zhaomu') && tables.has('config'), 'các bảng phía sau vẫn nguyên');
  });
});

describe('buff tự tạo: trao cho người chơi', () => {
  it('cho mọi người dùng ngay: chỉ số tăng, và báo ai không nhận được', async () => {
    const { call, make } = await admin();
    const [one, two] = [await hero(call, 'naruto'), await hero(call, 'sasuke')];
    const before = (await call('GET', `/users/${one}?power`)).power.members[0].stats;
    const buff = await make();
    assert.deepEqual(await call('POST', `/buffs/${buff.id}/give`, { asItem: false }), { code: 200, given: 2, failed: [] });
    const { power } = await call('GET', `/users/${one}?power`);
    assert.deepEqual([power.boosts[0].id, power.members[0].stats.hp, power.members[0].stats.attack[0]], [buff.id, Math.round(before.hp * 1.1), before.attack[0] + 5000]);
    assert.deepEqual((await call('POST', `/buffs/${buff.id}/give`, { asItem: true, count: 3, to: [two] })).given, 1);
    assert.deepEqual(sql('SELECT count FROM items WHERE item_id = ?').all(buff.id).map((r) => r.count), [3]);
    assert.equal((await call('POST', '/buffs/5/give', { asItem: false })).code, 404);
  });

  it('khống chế, kháng... tính theo phần trăm', async () => {
    const { call, make } = await admin();
    await hero(call, 'naruto');
    const buff = await make({ effects: [{ type: 1103, percent: true, value: 25 }, { type: 5, percent: false, value: 900 }] });
    const boosts = new Boosts({ character: { id: 'x' }, game: server.game }, { store: { list: () => [{ id: buff.id, endsAt: Date.now() + 1e6 }], save() {}, remove() {} } });
    assert.deepEqual(boosts.effects(), { bonus: { chakra: 900 }, traits: { resistControl: 0.25 } });
  });

  it('vĩnh viễn: nhận nhiều lần không vượt số mà client đọc được', async () => {
    const { call, make } = await admin();
    const id = await hero(call, 'naruto');
    const buff = await make({ forever: true });
    let last;
    for (let i = 0; i < 4; i += 1) last = await call('POST', `/users/${id}/boosts?power`, { id: buff.id });
    assert.ok(last.power.boosts[0].left > 40 * 365 * DAY && last.power.boosts[0].left < 2 ** 31);
  });

  it('người đang chơi: client chưa biết buff thì mời tải lại, biết rồi thì có ngay và dùng được món đồ', async () => {
    const { call, make } = await admin();
    let c = await newPlayer('naruto');
    const { owner_id: id } = saved('naruto');
    const buff = await make();
    await call('POST', `/buffs/${buff.id}/give`, { asItem: true, count: 2, to: [id] });
    await c.expect(S2C.KICK);
    assert.equal(sql('SELECT count FROM items WHERE item_id = ?').get(buff.id).count, 2, 'vẫn nhận được');
    await tablesFor(id);
    c = await reloadWith(c, 'naruto', () => {});
    const hp = session().team.members[0].stats.hp;
    const entry = session().team.inventory.in('bag').find((e) => e.item.id === buff.id);
    c.send(C2S.USE_ITEM, { guid: `item-${entry.id}` });
    await settle(c);
    const near = (rate) => Math.abs(session().team.members[0].stats.hp - hp * rate) <= 1; // chỉ số gốc đã làm tròn sẵn
    assert.deepEqual([entry.count, near(1.1)], [1, true]);

    await call('PUT', `/buffs/${buff.id}`, { ...FIRE, effects: [{ type: 3, percent: true, value: 50 }] });
    assert.ok(near(1.5), 'sửa buff thì người đang dùng đổi theo');
  });

  it('xóa: lấy lại từ mọi người, mã không dùng lại', async () => {
    const { call, make } = await admin();
    const id = await hero(call, 'naruto');
    const buff = await make();
    await call('POST', `/buffs/${buff.id}/give`, { asItem: false });
    await call('POST', `/buffs/${buff.id}/give`, { asItem: true });
    assert.equal((await call('DELETE', `/buffs/${buff.id}`)).code, 204);
    const { power, character } = await call('GET', `/users/${id}?power`);
    assert.deepEqual([power.boosts, character.items.filter((i) => i.itemId === buff.id)], [[], []]);
    assert.ok(!(await call('GET', '/catalog')).items.some((i) => i.id === buff.id));
    for (const [method, path, body] of [['DELETE', `/buffs/${buff.id}`], ['PUT', `/buffs/${buff.id}`, FIRE], ['POST', `/buffs/${buff.id}/give`, { asItem: false }], ['POST', `/users/${id}/items`, { itemId: buff.id, count: 1 }], ['POST', `/users/${id}/boosts`, { id: buff.id }]]) {
      assert.equal((await call(method, path, body)).code, 404, `${method} ${path}`);
    }
    assert.equal((await make()).id, buff.id + 1, 'mã không dùng lại');
  });

  it('chọn được làm quà sự kiện, và sự kiện biết mình đang dùng món nào', async () => {
    const { call, make } = await admin();
    const buff = await make();
    const goals = [{ value: 5, prize: { reward: {}, items: [[buff.id, 2]] } }];
    const { code, event } = await call('PUT', '/events/firstCharge', { ...server.game.settings.get('firstCharge'), goals });
    assert.deepEqual([code, server.game.settings.eventsWith(buff.id)], [200, [event.name]]);
    assert.equal((await call('DELETE', `/buffs/${buff.id}`)).code, 409, 'đang là quà thì không cho xóa');
    await call('DELETE', '/events/firstCharge');
    assert.deepEqual(server.game.settings.eventsWith(buff.id), []);
  });
});

describe('buff tự tạo: bán ở Cửa hàng', () => {
  const shelf = (tab, level = 60) => shopTabs(server.game, level).find((t) => t.key === tab)?.rows ?? [];

  it('đặt giá ngay lúc tạo, sửa giá, thôi bán; cùng một chỗ với thẻ Cửa hàng', async () => {
    const { call, make } = await admin();
    const buff = await make({ shop: { price: 300, currency: 'gold' } });
    assert.deepEqual([buff.shop, buff.usedIn], [{ price: 300, currency: 'gold' }, ['Cửa hàng']]);
    const [first] = shelf('boost');
    assert.deepEqual([first.item.id, first.price, first.currency], [buff.id, 300, 'gold'], 'đứng đầu trang Bùa, bình');
    const goods = () => server.game.settings.get('shop').goods;
    await call('PUT', '/events/shop', { goods: [{ ...goods()[0], tab: 'goods' }], event: [] });
    const { buff: cheaper } = await call('PUT', `/buffs/${buff.id}`, { ...FIRE, shop: { price: 5, currency: 'fame' } });
    assert.deepEqual([cheaper.shop, goods()], [{ price: 5, currency: 'fame' }, [{ id: buff.id, price: 5, currency: 'fame', tab: 'goods' }]], 'giữ trang đã chọn');
    assert.deepEqual((await call('PUT', `/buffs/${buff.id}`, FIRE)).buff.shop, { price: 5, currency: 'fame' }, 'không nhắc tới thì giữ nguyên');
    assert.equal((await call('PUT', `/buffs/${buff.id}`, { ...FIRE, shop: null })).buff.shop, null);
    assert.deepEqual(goods(), []);
    for (const shop of [{ price: 0, currency: 'gold' }, { price: 5, currency: 'exp' }]) assert.equal((await call('POST', '/buffs', { ...FIRE, shop })).code, 400);
  });

  it('xóa buff thì cửa hàng tự gỡ món đó', async () => {
    const { call, make } = await admin();
    const buff = await make({ shop: { price: 300, currency: 'gold' } });
    await call('PUT', '/events/shop', { goods: server.game.settings.get('shop').goods, event: [{ id: buff.id, price: 20, stock: 3 }] });
    assert.equal((await call('DELETE', `/buffs/${buff.id}`)).code, 204);
    assert.deepEqual(server.game.settings.get('shop'), { goods: [], event: [] });
  });

  it('mua được trong game rồi dùng được', async () => {
    const { call, make } = await admin();
    let c = await newPlayer('naruto');
    const { owner_id: id } = saved('naruto');
    const buff = await make({ shop: { price: 7, currency: 'gold' } });
    await tablesFor(id);
    c = await reloadWith(c, 'naruto', (hero) => sql('UPDATE characters SET gold = 100, gift = 0, level = 30 WHERE id = ?').run(hero));
    c.send(C2S.OPEN_SHOP, { fun: 'boost' });
    const { normal } = await c.json(S2C.SHOP);
    const { lablename, itemlist } = normal[0].lable;
    assert.deepEqual([lablename, itemlist[0].item.id, itemlist[0].price], ['boost', buff.id, 7]);
    c.send(C2S.SHOP_BUY, { lablename, id: 1, num: 2 });
    await settle(c);
    const entry = session().team.inventory.in('bag').find((e) => e.item.id === buff.id);
    assert.deepEqual([entry.count, session().character.gold], [2, 86]);
    c.send(C2S.USE_ITEM, { guid: `item-${entry.id}` });
    await settle(c);
    assert.deepEqual([entry.count, session().team.boosts.active.map((b) => b.id)], [1, [buff.id]]);
  });

  it('hàng sự kiện: trả bằng tiền sự kiện của tuần, có giới hạn', async () => {
    const { call, make } = await admin();
    const buff = await make();
    assert.equal((await call('PUT', '/events/shop', { goods: [], event: [{ id: buff.id, price: 20, stock: 3 }] })).code, 200);
    assert.equal((await call('PUT', '/events/shop', { goods: [], event: Array(2).fill({ id: buff.id, price: 20, stock: 3 }) })).code, 400, 'không ghi trùng');
    await newPlayer('naruto');
    const { festival } = session();
    const row = festival.tabs(0)[0].rows.find((r) => r.item.id === buff.id);
    assert.deepEqual([row.price, row.left, row.currency], [20, 3, -festival.current.coin]);
    festival.bought(row, 2);
    assert.equal(festival.tabs(0)[0].rows.find((r) => r.item.id === buff.id).left, 1);
  });
});
