import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { sql } from '../src/config/db.js';
import { S2C } from '../src/game/commands.js';
import { fieldsOf, recordsOf, splitTables } from '../src/game/data/tables.js';
import { ItemPictures } from '../src/game/item-pictures.js';
import { FIRST_PICTURE } from '../src/game/pictures.js';
import * as User from '../src/models/user.model.js';
import { COAT, SWORD } from './fixtures.js';
import { readPacket } from './game-client.js';
import { newPlayer, server, session, settle } from './game-player.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Dữ liệu game dùng chung cho cả file kiểm thử, nên hình đã đổi phải trả lại. */
afterEach(() => {
  const { pictures } = server.game;
  for (const id of Object.keys(pictures.state.items)) if (server.game.data.items.has(Number(id))) pictures.reset(Number(id));
  pictures.state.serial = 0;
});

async function admin(role = 'admin') {
  const { user, token } = await server.app.signUp(role === 'admin' ? 'admin' : 'khach');
  if (role === 'admin') User.setRole(user.id, 'admin');
  return async (method, path, body) => {
    const { status, body: data } = await server.app.api(method, `/admin${path}`, { token, body });
    return { code: status, ...data };
  };
}
const file = async (url) => { const r = await fetch(server.app.url + url); return [r.status, Buffer.from(await r.arrayBuffer()).toString('base64')]; };
const urlOf = (icon) => `/cdn_rus/Resource/icon/${icon}.png`;
const iconInClient = async (id) => {
  const tables = splitTables(inflateSync(await server.game.dictionary.fileFor(new Set())).toString('utf8'));
  return recordsOf(tables.get('item'), '装备表').map(fieldsOf).filter((f) => Number(f.编号) === id).map((f) => Number(f.Icon编号));
};

describe('đổi icon vật phẩm ở trang quản lý', () => {
  it('dùng hình có sẵn của game, ảnh tải lên hoặc hình vẽ sẵn; trả lại được hình gốc', async () => {
    const call = await admin();
    const { data } = server.game;
    const item = data.items.get(SWORD);
    const original = item.icon;
    const others = [...data.items.values()].filter((i) => i.id !== SWORD).map((i) => i.icon);

    const borrowed = await call('PUT', `/items/${SWORD}/picture`, { icon: data.items.get(COAT).icon });
    assert.deepEqual([borrowed.code, borrowed.item], [200, { id: SWORD, icon: urlOf(data.items.get(COAT).icon), exact: true, repainted: true }]);

    const { item: uploaded } = await call('PUT', `/items/${SWORD}/picture`, { png: PNG });
    assert.equal(uploaded.icon, urlOf(FIRST_PICTURE));
    assert.deepEqual(await file(uploaded.icon), [200, PNG]);
    assert.deepEqual([item.icon, await iconInClient(SWORD)], [FIRST_PICTURE, [FIRST_PICTURE]], 'client cũng đọc icon trong bảng của nó');

    const { item: drawn } = await call('PUT', `/items/${SWORD}/picture`, { drawing: 'heart' });
    assert.equal(drawn.icon, urlOf(FIRST_PICTURE + 1), 'mỗi lần đổi một mã mới để client không hiện hình cũ');
    assert.equal((await file(drawn.icon))[0], 200);
    const listed = (await call('GET', '/catalog')).items.find((i) => i.id === SWORD);
    assert.deepEqual([listed.icon, listed.repainted], [drawn.icon, true]);

    const { item: back } = await call('DELETE', `/items/${SWORD}/picture`);
    assert.deepEqual([back.repainted, item.icon, await iconInClient(SWORD)], [false, original, [original]]);
    assert.deepEqual([...data.items.values()].filter((i) => i.id !== SWORD).map((i) => i.icon), others, 'món khác không đổi');
  });

  it('người đang chơi thấy icon mới ngay trong túi; mở lại server vẫn còn', async () => {
    const c = await newPlayer('naruto');
    session().team.inventory.add(server.game.data.items.get(SWORD), 1);
    await settle(c);
    c.inbox.length = 0;
    server.game.pictures.change(SWORD, { png: PNG });
    const bag = readPacket(await c.expect(S2C.PACKET_INFO));
    assert.equal(bag.find((e) => e.id === SWORD).icon, FIRST_PICTURE);

    const saved = JSON.parse(sql("SELECT data FROM world_state WHERE name = 'itemPictures'").get().data);
    assert.equal(saved.items[SWORD].icon, FIRST_PICTURE);
    const restarted = { data: { items: new Map([[SWORD, { id: SWORD, icon: 5 }]]) } };
    const pictures = new ItemPictures(restarted);
    assert.deepEqual([restarted.data.items.get(SWORD).icon, pictures.picture(FIRST_PICTURE).toString('base64')], [FIRST_PICTURE, PNG]);
  });

  it('món của buff tự tạo thì đổi luôn hình của buff', async () => {
    const call = await admin();
    const { buff } = await call('POST', '/buffs', { name: 'A', color: 1, forever: true, seconds: 60, effects: [{ type: 3, percent: true, value: 10 }], picture: { icon: 500 } });
    const { item } = await call('PUT', `/items/${buff.id}/picture`, { png: PNG });
    assert.deepEqual([item.icon, item.repainted], [urlOf(buff.id), false]);
    assert.deepEqual(await file(item.icon), [200, PNG]);
    assert.deepEqual([server.game.data.boosts.get(buff.id).icon, server.game.data.items.get(buff.id).icon], [buff.id, buff.id]);
  });

  it('từ chối ảnh hỏng, món không có, và người không phải quản lý', async () => {
    const call = await admin();
    const codes = async (...bodies) => Promise.all(bodies.map(async (body) => (await call('PUT', `/items/${SWORD}/picture`, body)).code));
    assert.deepEqual(await codes({}, { icon: 0 }, { icon: FIRST_PICTURE }, { drawing: 'khongco' }, { png: Buffer.from('chữ').toString('base64') }), [400, 400, 400, 400, 400]);
    assert.equal((await call('PUT', '/items/999999999/picture', { icon: 500 })).code, 404);
    assert.equal((await call('DELETE', '/items/999999999/picture')).code, 404);
    const guest = await admin('user');
    assert.equal((await guest('PUT', `/items/${SWORD}/picture`, { icon: 500 })).code, 403);
    assert.deepEqual(server.game.pictures.state.items, {});
  });
});
