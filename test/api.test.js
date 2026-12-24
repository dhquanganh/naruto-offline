import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import * as Character from '../src/models/character.model.js';
import * as User from '../src/models/user.model.js';
import { PASSWORD, clearDb, startTestServer } from './helpers.js';

let env;
let app;
before(async () => { env = await startTestServer(); });
beforeEach(async () => {
  clearDb();
  app = await env.start();
});
after(() => env.stop());

const login = (username, password = PASSWORD) => app.api('POST', '/auth/login', { body: { username, password } });

describe('tài khoản', () => {
  it('đăng ký, đăng nhập, xem thông tin, đăng xuất', async () => {
    const reg = await app.api('POST', '/auth/register', { body: { username: 'Naruto', password: PASSWORD } });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.user.username, 'naruto');

    const { status, body } = await login('NARUTO');
    assert.equal(status, 200);
    assert.equal((await app.api('GET', '/auth/me', { token: body.token })).body.user.username, 'naruto');
    assert.equal((await app.api('POST', '/auth/logout', { token: body.token })).status, 204);
    assert.equal((await app.api('GET', '/auth/me', { token: body.token })).status, 401);
    assert.equal((await app.api('GET', '/auth/me', { token: reg.body.token })).status, 200, 'phiên khác không bị ảnh hưởng');
  });

  it('không để lộ hash mật khẩu, không lưu token hay mật khẩu gốc', async () => {
    const { token, user } = await app.signUp('naruto');
    assert.deepEqual(Object.keys(user).sort(), ['createdAt', 'disabled', 'id', 'role', 'username']);
    const [u, s] = [sql('SELECT * FROM users').get(), sql('SELECT * FROM sessions').get()];
    assert.match(u.password_hash, /^scrypt\$131072\$8\$1\$/);
    assert.ok(!JSON.stringify([u, s]).includes(token) && !JSON.stringify([u, s]).includes(PASSWORD));
  });

  it('chặn trùng tên kể cả khi hai yêu cầu đến cùng lúc', async () => {
    const body = { username: 'sasuke', password: PASSWORD };
    const results = await Promise.all([1, 2, 3].map(() => app.api('POST', '/auth/register', { body })));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409]);
  });

  it('sai mật khẩu và tài khoản không tồn tại trả lời giống hệt nhau', async () => {
    await app.signUp('naruto');
    const [a, b] = [await login('naruto', 'sai-mat-khau'), await login('khong_co', 'sai-mat-khau')];
    assert.equal(a.status, 401);
    assert.deepEqual([a.status, a.body], [b.status, b.body]);
  });

  it('đổi mật khẩu thì các phiên khác bị đăng xuất', async () => {
    const first = await app.signUp('naruto');
    const second = (await login('naruto')).body;
    const change = (currentPassword) =>
      app.api('POST', '/auth/change-password', { token: second.token, body: { currentPassword, newPassword: 'mat-khau-moi-2' } });
    assert.equal((await change('sai')).status, 400);
    assert.equal((await change(PASSWORD)).status, 204);
    assert.equal((await app.api('GET', '/auth/me', { token: first.token })).status, 401);
    assert.equal((await app.api('GET', '/auth/me', { token: second.token })).status, 200);
    assert.equal((await login('naruto')).status, 401);
    assert.equal((await login('naruto', 'mat-khau-moi-2')).status, 200);
  });

  it('phiên hết hạn không dùng được, và được dọn khi có người đăng nhập', async () => {
    const { token } = await app.signUp('naruto');
    sql('UPDATE sessions SET expires_at = ?').run(Date.now() - 1000);
    assert.equal((await app.api('GET', '/auth/me', { token })).status, 401);
    await login('naruto');
    assert.equal(sql('SELECT count(*) AS n FROM sessions').get().n, 1);
  });

  it('chỉ hủy được phiên của chính mình', async () => {
    const a = await app.signUp('naruto');
    const b = await app.signUp('sasuke');
    const id = (await app.api('GET', '/auth/sessions', { token: b.token })).body.sessions[0].id;
    assert.equal((await app.api('DELETE', `/auth/sessions/${id}`, { token: a.token })).status, 404);
    assert.equal((await app.api('DELETE', `/auth/sessions/${id}`, { token: b.token })).status, 204);
    assert.equal((await app.api('GET', '/auth/me', { token: b.token })).status, 401);
  });

  it('đăng xuất tất cả', async () => {
    const a = await app.signUp('naruto');
    const b = (await login('naruto')).body;
    assert.equal((await app.api('POST', '/auth/logout-all', { token: a.token })).status, 204);
    for (const { token } of [a, b]) assert.equal((await app.api('GET', '/auth/me', { token })).status, 401);
  });
});

describe('phân quyền', () => {
  it('nhân vật: chỉ chủ mới xem và xóa được', async () => {
    const a = await app.signUp('naruto');
    const b = await app.signUp('sasuke');
    const { id } = Character.create({ ownerId: a.user.id, name: 'Uzumaki', heroId: 1, sex: 0 });
    assert.equal((await app.api('GET', '/characters', { token: a.token })).body.characters[0].name, 'Uzumaki');
    assert.deepEqual((await app.api('GET', '/characters', { token: b.token })).body.characters, []);
    assert.equal((await app.api('DELETE', `/characters/${id}`, { token: b.token })).status, 404);
    assert.equal((await app.api('DELETE', `/characters/${id}`, { token: a.token })).status, 204);
    assert.equal((await app.api('DELETE', `/characters/${id}`, { token: a.token })).status, 404);
  });

  it('không tự đăng ký làm admin, người thường không vào được /admin', async () => {
    const res = await app.api('POST', '/auth/register', { body: { username: 'hacker', password: PASSWORD, role: 'admin' } });
    assert.equal(res.body.user.role, 'user');
    assert.equal((await app.api('GET', '/admin/users', { token: res.body.token })).status, 403);
    assert.equal((await app.api('GET', '/admin/users')).status, 401);
  });

  it('admin khóa tài khoản thì người đó bị đăng xuất và không vào lại được', async () => {
    const admin = await app.signUp('kakashi');
    User.setRole(admin.user.id, 'admin');
    const user = await app.signUp('naruto');
    const patch = (id, body) => app.api('PATCH', `/admin/users/${id}`, { token: admin.token, body });

    assert.equal((await app.api('GET', '/admin/users?limit=1', { token: admin.token })).body.total, 2);
    assert.equal((await patch(admin.user.id, { disabled: true })).status, 400);
    assert.equal((await patch(user.user.id, { disabled: true })).status, 200);
    assert.equal((await app.api('GET', '/auth/me', { token: user.token })).status, 401);
    assert.equal((await login('naruto')).status, 403);
    await patch(user.user.id, { disabled: false });
    assert.equal((await login('naruto')).status, 200);
  });
});

describe('dữ liệu độc hại', () => {
  it('chặn SQL injection và kiểu dữ liệu lạ', async () => {
    await app.signUp('naruto');
    for (const body of [
      { username: "naruto' --", password: 'x' },
      { username: 'naruto', password: { $ne: null } },
      { username: ['naruto'], password: PASSWORD },
    ]) assert.equal((await app.api('POST', '/auth/login', { body })).status, 400);
    assert.equal((await login('naruto', "' OR '1'='1")).status, 401);
    // Lớp bảo vệ thứ hai: ngay cả khi lọt qua kiểm tra, giá trị cũng không bao giờ thành câu lệnh.
    assert.equal(User.findByUsername("x' OR '1'='1"), undefined);
    assert.throws(() => User.findByUsername({ a: 1 }));
  });

  it('JSON hỏng, quá lớn, ID sai đều trả lỗi 4xx gọn gàng', async () => {
    const { token } = await app.signUp('naruto');
    assert.equal((await app.api('POST', '/auth/login', { body: '{hỏng' })).status, 400);
    assert.equal((await app.api('POST', '/auth/login', { body: { username: 'x'.repeat(200_000) } })).status, 413);
    assert.equal((await app.api('DELETE', '/characters/abc', { token })).status, 400);
    assert.equal((await app.api('GET', '/khong-co', { token })).status, 404);
  });

  it('giới hạn số lần đăng nhập sai, tài khoản khác không bị vạ lây', async () => {
    await app.signUp('naruto');
    await app.signUp('sasuke');
    const wrong = await Promise.all(Array.from({ length: 10 }, () => login('naruto', 'sai')));
    assert.ok(wrong.every((r) => r.status === 401));
    assert.equal((await login('naruto')).status, 429);
    assert.equal((await login(' Naruto ')).status, 429, 'đổi hoa thường không lách được');
    assert.equal((await login('sasuke')).status, 200);
  });
});
