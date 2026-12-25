import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { S2C } from '../src/game/commands.js';
import { ITEM } from '../src/game/data/tables.js';
import { QUESTS } from '../src/game/data/quests.js';
import * as User from '../src/models/user.model.js';
import { createSession } from '../src/services/session.service.js';
import { stepId } from '../src/game/data/ladder.js';
import { ELITE_MATE, MATE, MATE_CARD, MATE_NEXT, SCROLL, VETERAN } from './fixtures.js';
import { readAllFighters, readPlayerPart } from './game-client.js';
import { newPlayer, saved, server, signIn } from './game-player.js';
import { PASSWORD } from './helpers.js';

const SWORD = 100105; // vũ khí có trong dữ liệu giả, xem fixtures.js
const HERO = { name: 'Hokage', school: 1, sex: 1 };

/** Đăng nhập bằng tài khoản quản lý. Trả về hàm gọi API và mã của một tài khoản khác. */
async function admin() {
  const { user, token } = await server.app.signUp('admin');
  User.setRole(user.id, 'admin');
  const call = async (method, path, body) => {
    const { status, body: data } = await server.app.api(method, `/admin${path}`, { token, body });
    return { code: status, ...data };
  };
  return { call, user, token, of: (id) => (method, path = '', body = undefined) => call(method, `/users/${id}${path}`, body) };
}
const target = async () => {
  const boss = await admin();
  const { user } = await server.app.signUp('naruto');
  return { ...boss, id: user.id, edit: boss.of(user.id) };
};
/** Tài khoản đang chơi thật, có client nối vào server. */
async function online() {
  const boss = await admin();
  const c = await newPlayer('naruto');
  const { owner_id: id } = saved('naruto');
  return { ...boss, c, id, edit: boss.of(id) };
}

describe('trang quản lý: vào trang', () => {
  const page = (path, headers) => fetch(server.app.url + path, { redirect: 'manual', headers });

  it('khách và người thường bị chuyển về trang đăng nhập quản lý', async () => {
    const { token } = await server.app.signUp('naruto');
    for (const cookie of ['', `sid=${token}`]) {
      const res = await page('/admin', { cookie });
      assert.deepEqual([res.status, res.headers.get('location')], [302, '/admin/login']);
    }
    const res = await server.app.form('/admin/login', { username: 'naruto', password: PASSWORD });
    assert.equal(res.status, 403);
    assert.equal(res.headers.getSetCookie().length, 0);
  });

  it('đăng nhập bằng tài khoản quản lý', async () => {
    await admin();
    assert.equal((await server.app.form('/admin/login', { username: 'admin', password: 'sai-mat-khau' })).status, 401);
    const res = await server.app.form('/admin/login', { username: 'admin', password: PASSWORD });
    assert.deepEqual([res.status, res.headers.get('location')], [303, '/admin']);
    const html = await page('/admin', { cookie: res.headers.getSetCookie()[0].split(';')[0] });
    assert.equal(html.status, 200);
    assert.match(await html.text(), /_app\/admin\/app\.js/);
  });

  it('chìa khóa của admin.bat dùng được một lần, và chỉ cho người có quyền', async () => {
    const { user } = await admin();
    const { user: other } = await server.app.signUp('naruto');
    const enter = async (who) => {
      const { token } = createSession(who, { ttlMs: 60_000 });
      return [await page(`/admin/enter?key=${token}`), await page(`/admin/enter?key=${token}`)].map((r) => r.headers.get('location'));
    };
    assert.deepEqual(await enter(user), ['/admin', '/admin/login']);
    assert.deepEqual(await enter(other), ['/admin/login', '/admin/login']);
    assert.equal((await page('/admin/enter?key=<script>')).status, 400);
  });

  it('không có quyền thì không gọi được API nào', async () => {
    const { token, user } = await server.app.signUp('naruto');
    for (const [method, path] of [['GET', '/catalog'], ['POST', '/users'], ['POST', `/users/${user.id}/items`], ['DELETE', `/users/${user.id}`]]) {
      assert.equal((await server.app.api(method, `/admin${path}`, { token, body: method === 'POST' ? {} : undefined })).status, 403, path);
    }
  });
});

describe('trang quản lý: tài khoản', () => {
  it('tạo, tìm không cần dấu, đổi mật khẩu, đổi quyền, xóa', async () => {
    const { call, of } = await admin();
    const { code, user } = await call('POST', '/users', { username: 'Sasuke', password: PASSWORD });
    assert.deepEqual([code, user.username, user.role], [201, 'sasuke', 'user']);
    const edit = of(user.id);
    await edit('POST', '/character', { ...HERO, name: 'Anh Đào' });
    const found = await call('GET', `/users?search=${encodeURIComponent('anh dao')}`);
    assert.deepEqual([found.total, found.users[0].username, found.users[0].character.name], [1, 'sasuke', 'Anh Đào']);

    assert.equal((await edit('PUT', '/password', { password: 'ngan' })).code, 400);
    await edit('PUT', '/password', { password: 'mat-khau-moi-9' });
    assert.equal((await server.app.api('POST', '/auth/login', { body: { username: 'sasuke', password: 'mat-khau-moi-9' } })).status, 200);
    assert.equal((await edit('PATCH', '', { role: 'admin' })).user.role, 'admin');
    assert.equal((await edit('PATCH', '', { role: 'hokage' })).code, 400);

    assert.equal((await edit('DELETE')).code, 204);
    assert.equal((await edit('GET')).code, 404);
    assert.equal(sql('SELECT count(*) AS n FROM characters').get().n, 0, 'nhân vật bị xóa theo');
  });

  it('không tự khóa, tự hạ quyền hay tự xóa', async () => {
    const { of, user } = await admin();
    const self = of(user.id);
    for (const [method, body] of [['PATCH', { disabled: true }], ['PATCH', { role: 'user' }], ['DELETE']]) assert.equal((await self(method, '', body)).code, 400);
    assert.equal((await self('GET')).user.role, 'admin');
  });

  it('khóa hoặc xóa thì người đang chơi bị thoát ra', async () => {
    const { c, edit } = await online();
    assert.equal((await edit('GET')).status, 'playing');
    await edit('PATCH', '', { disabled: true });
    await c.expect(S2C.KICK);
    assert.equal((await edit('DELETE')).code, 204);
  });
});

describe('trang quản lý: danh mục và hình', () => {
  it('đủ mọi vật phẩm và nhẫn giả, cái nào cũng có hình', async () => {
    const { call } = await admin();
    const { items, ninjas, quests, elites, currencies } = await call('GET', '/catalog');
    assert.equal(items.length, server.game.data.items.size);
    assert.ok([...items.map((i) => i.icon), ...Object.values(currencies)].every((url) => /^\/(cdn_rus|_app\/(icons|admin\/glyphs)|admin\/portraits)\//.test(url)));
    assert.deepEqual(ninjas.find((n) => n.id === MATE).steps.filter((s) => s.id < 40_000_000 || s.name.endsWith('+50)')).map((s) => s.rank), ['C', 'C', 'B', 'B', 'A', 'S', 'SS', 'SSS']);
    assert.ok(ninjas.some((n) => n.id === ELITE_MATE) && !ninjas.some((n) => n.id <= 8), 'không lẫn nhân vật chính');
    assert.deepEqual([quests.length, elites.length], [QUESTS.filter((q) => q.main).length, 11]);
    const glyphs = new Set(items.map((i) => i.icon).filter((url) => url.startsWith('/_app')));
    for (const url of glyphs) assert.equal((await fetch(server.app.url + url)).status, 200, url);
  });

  it('đánh dấu món chưa có tác dụng', async () => {
    const { items } = await (await admin()).call('GET', '/catalog');
    const works = (id) => items.find((i) => i.id === id).works;
    assert.deepEqual([works(SWORD), works(MATE_CARD), works(SCROLL)], [true, true, true]);
    assert.ok(items.some((i) => !i.works));
    const equip = items.find((i) => i.id === SWORD);
    assert.deepEqual([equip.group, equip.slot, equip.qualities.length > 0], ['equip', 0, true]);
  });

  it('hình không có thì báo 404, địa chỉ lạ bị từ chối', async () => {
    const status = async (path) => (await fetch(`${server.app.url}/admin/portraits/${path}`)).status;
    assert.deepEqual([await status('head/999999.svg'), await status('to/1.svg'), await status('head/..%2f1.svg')], [404, 400, 400]);
  });
});

describe('trang quản lý: sửa nhân vật không chơi', () => {
  it('tạo nhân vật, sửa cấp và tiền', async () => {
    const { edit } = await target();
    assert.equal((await edit('GET')).character, null);
    assert.equal((await edit('PATCH', '/character', { level: 5 })).code, 404);
    assert.equal((await edit('POST', '/character', { ...HERO, name: '<b>' })).code, 400);
    const { character } = await edit('POST', '/character', HERO);
    assert.deepEqual([character.name, character.school, character.sex, character.level], ['Hokage', 1, 1, 1]);
    assert.equal((await edit('POST', '/character', { ...HERO, name: 'Khác' })).code, 409);

    const changed = (await edit('PATCH', '/character', { level: 50, silver: 123_456_789_012, gold: 7 })).character;
    assert.deepEqual([changed.level, changed.silver, changed.gold], [50, 123_456_789_012, 7]);
    const wrong = [{ level: 0 }, { level: 121 }, { gold: -1 }, { gold: 3_000_000_000 }, { silver: 1.5 }, { fame: '5' }];
    for (const body of wrong) assert.equal((await edit('PATCH', '/character', body)).code, 400, JSON.stringify(body));
    assert.equal(saved('Hokage').level, 50);
  });

  it('hạ cấp thì kinh nghiệm không vượt mức của cấp mới', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    await edit('PATCH', '/character', { level: 100, exp: 90_000 });
    const { character } = await edit('PATCH', '/character', { level: 2 });
    assert.ok(character.exp < character.expToNext);
  });

  it('đổi tên và hệ phái; trùng tên thì giữ nguyên', async () => {
    const { call, of, edit } = await target();
    await edit('POST', '/character', HERO);
    const { user } = await call('POST', '/users', { username: 'sasuke', password: PASSWORD });
    await of(user.id)('POST', '/character', { ...HERO, name: 'Sasuke' });
    assert.equal((await edit('PUT', '/identity', { ...HERO, name: 'Sasuke' })).code, 409);
    const { character } = await edit('PUT', '/identity', { name: 'Đệ Thất', school: 2, sex: 0 });
    assert.deepEqual([character.name, character.school, character.sex], ['Đệ Thất', 2, 0]);
  });

  it('thêm, sửa, xóa vật phẩm', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    const { added, character } = await edit('POST', '/items', { itemId: SWORD, count: 2, level: 60, quality: 20 });
    const swords = character.items.filter((i) => i.itemId === SWORD);
    assert.deepEqual([added, swords.map((i) => [i.level, i.quality, i.place])], [2, [[60, 20, 'bag'], [60, 20, 'bag']]]);
    await edit('POST', '/items', { itemId: SCROLL, count: 5 });
    const scroll = (await edit('POST', '/items', { itemId: SCROLL, count: 7 })).character.items.find((i) => i.itemId === SCROLL);
    assert.equal(scroll.count, 12, 'gộp vào chồng có sẵn');

    const after = (await edit('PATCH', `/items/${swords[0].id}`, { level: 10, quality: 0 })).character.items.find((i) => i.id === swords[0].id);
    assert.deepEqual([after.level, after.quality], [10, 0]);
    assert.equal((await edit('PATCH', `/items/${swords[0].id}`, { quality: 7 })).code, 400);
    assert.equal((await edit('PATCH', `/items/${scroll.id}`, { count: 3 })).character.items.find((i) => i.id === scroll.id).count, 3);
    assert.ok(!(await edit('DELETE', `/items/${scroll.id}`)).character.items.some((i) => i.id === scroll.id));
    assert.equal((await edit('DELETE', `/items/${scroll.id}`)).code, 404);
    assert.equal((await edit('POST', '/items', { itemId: 9_999_999, count: 1 })).code, 404);
  });

  it('hết chỗ thì báo đã thêm được bao nhiêu', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    const { added } = await edit('POST', '/items', { itemId: SWORD, count: 500 });
    assert.equal(added, 108 + 162 - 1, 'trừ ô của Gói Ninja');
    assert.equal((await edit('POST', '/items', { itemId: SWORD, count: 1 })).code, 409);
  });

  it('thêm, đổi bậc, xếp đội và xóa nhẫn giả; đồ đang mặc trả về túi', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    assert.deepEqual((await edit('POST', '/ninjas', { ids: [MATE, MATE, 424_242] })).character.ninjas, [MATE]);
    assert.equal((await edit('POST', '/ninjas', {})).added, 2, 'thêm những người còn lại, không đòi điều kiện');
    assert.deepEqual((await edit('PATCH', `/ninjas/${MATE}`, { to: MATE_NEXT })).character.ninjas.toSorted(), [ELITE_MATE, VETERAN, MATE_NEXT].toSorted());
    assert.equal((await edit('PATCH', `/ninjas/${MATE_NEXT}`, { to: VETERAN })).code, 400);
    const extra = stepId(MATE, 7, 37);
    assert.ok((await edit('PATCH', `/ninjas/${MATE_NEXT}`, { to: extra })).character.ninjas.includes(extra), 'bậc dựng thêm');
    await edit('PATCH', `/ninjas/${extra}`, { to: MATE_NEXT });

    assert.deepEqual((await edit('PUT', '/formation', { slots: [MATE_NEXT, 1, 0] })).character.formation, [MATE_NEXT, 1, 0]);
    for (const slots of [[MATE_NEXT, 0, 0], [1, 1, 0], [1, 5030, 0], [1, 0]]) assert.equal((await edit('PUT', '/formation', { slots })).code, 400);

    const sword = (await edit('POST', '/items', { itemId: SWORD, count: 1 })).character.items.find((i) => i.itemId === SWORD);
    sql("UPDATE items SET place = 'worn', wearer = ?, pos = 0 WHERE id = ?").run(MATE_NEXT, sword.id);
    await edit('PATCH', `/ninjas/${MATE_NEXT}`, { to: MATE });
    const maxed = await edit('POST', '/ninjas/max', {});
    const best = stepId(MATE, 8, 50);
    assert.deepEqual([maxed.changed, maxed.character.ninjas.includes(best)], [3, true]);
    assert.equal((await edit('PUT', '/power/1', { kekkei: { level: -1 } })).code, 400);
    await edit('POST', '/power', { goal: 'max', systems: ['kekkei'] });
    const kekkei = JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'kekkei'").get().data);
    assert.deepEqual([kekkei[1].level, kekkei[MATE].level, kekkei[1].skills.reduce((a, b) => a + b)], [11, 11, 11]);
    const { character } = await edit('DELETE', `/ninjas/${best}`);
    assert.deepEqual([character.ninjas.includes(best), character.formation, character.items.find((i) => i.id === sword.id).place], [false, [0, 1, 0], 'bag']);
    assert.equal((await edit('DELETE', `/ninjas/${best}`)).code, 404);
  });

  it('kỹ năng nằm trong giới hạn của từng ô', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    const { character } = await edit('PUT', '/skills', { skills: [0, 20, 5, 10], arts: [9, 0, 3, 0, 0, 20] });
    assert.deepEqual([character.skills.map((s) => s.level), character.arts.map((s) => s.level)], [[1, 10, 5, 10], [9, 0, 3, 0, 0, 9]]);
    assert.equal((await edit('PUT', '/skills', { skills: [1] })).code, 400);
  });

  it('chuyển cốt truyện tới rồi lui, và phó bản đã qua', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    const main = QUESTS.filter((q) => q.main);
    const far = main[60];
    const { character } = await edit('PUT', '/quest', { quest: far.id });
    assert.equal(character.quest, far.id);
    assert.ok(character.stages > 0);
    const back = (await edit('PUT', '/quest', { quest: main[0].id })).character;
    assert.deepEqual([back.quest, back.stages], [main[0].id, 0]);
    assert.equal((await edit('PUT', '/quest', { quest: 9100 })).code, 404, 'không phải nhiệm vụ chính');
    assert.deepEqual((await edit('PUT', '/elites', { last: 3 })).character.elites, [1, 2, 3]);
    assert.deepEqual((await edit('PUT', '/elites', { last: 0 })).character.elites, []);
  });

  it('nhân vật tạo từ trang quản lý vào game được', async () => {
    const { edit } = await target();
    await edit('POST', '/character', HERO);
    await edit('PUT', '/quest', { quest: QUESTS.filter((q) => q.main)[30].id });
    const c = await signIn('naruto');
    assert.deepEqual(await c.json(S2C.LOGIN), { success: true, errorCode: 0, first: false });
    assert.equal((await edit('GET')).status, 'entering');
    assert.equal((await edit('PATCH', '/character', { level: 9 })).code, 409, 'đang tải game');
  });
});

describe('trang quản lý: sửa nhân vật đang chơi', () => {
  it('cấp, tiền và vật phẩm hiện ngay trong game', async () => {
    const { c, edit } = await online();
    assert.equal((await edit('GET')).status, 'playing');
    await edit('PATCH', '/character', { level: 30, silver: 5_000_000 });
    assert.equal((await c.json(S2C.LEVEL_EXP)).level, 30);
    const wallet = readPlayerPart(await c.expect(S2C.PLAYER_PART));
    assert.deepEqual([wallet.level, wallet.silver], [30, '5000000']);
    await edit('POST', '/items', { itemId: SWORD, count: 1, level: 15, quality: 20 });
    const { item } = await c.json(S2C.ITEM_ADDED);
    assert.deepEqual([item.type, item.id], [ITEM.EQUIP, SWORD]);
  });

  it('thêm nhẫn giả thì đội trong game có ngay người đó', async () => {
    const { c, edit } = await online();
    await edit('POST', '/ninjas', { ids: [VETERAN] });
    assert.deepEqual(readAllFighters(await c.expect(S2C.ALL_FIGHTERS)).map((f) => f.id), [1, VETERAN]);
    await edit('DELETE', `/ninjas/${VETERAN}`);
    assert.deepEqual(readAllFighters(await c.expect(S2C.ALL_FIGHTERS)).map((f) => f.id), [1]);
  });

  it('đổi tên hoặc cốt truyện thì cho vào lại, dữ liệu mới không bị phiên cũ ghi đè', async () => {
    const { c, edit } = await online();
    await edit('PATCH', '/character', { gold: 77 });
    const { code, character } = await edit('PUT', '/identity', { ...HERO, name: 'Đệ Thất' });
    assert.equal(code, 200);
    await c.expect(S2C.KICK);
    assert.deepEqual([character.name, character.gold], ['Đệ Thất', 77]);
    const row = saved('Đệ Thất');
    assert.deepEqual([row.hero_id, row.gold], [4, 77]);
  });
});
