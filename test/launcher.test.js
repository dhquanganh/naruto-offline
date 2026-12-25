import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';
import { loadConfig } from '../src/config/env.js';
import { TicketStore } from '../src/game/tickets.js';
import { describeBody } from '../src/middlewares/capture-unknown.js';
import { PASSWORD, clearDb, startTestServer } from './helpers.js';

let env;
let app;
before(async () => { env = await startTestServer(); });
beforeEach(async () => {
  clearDb();
  app = await env.start();
});
after(() => env.stop());

const get = (route, headers = {}) => fetch(app.url + route, { redirect: 'manual', headers: { accept: 'text/html', ...headers } });
const cookieOf = (res) => res.headers.getSetCookie()[0]?.split(';')[0];

describe('launcher', () => {
  it('bắt tay rồi mở trang đăng nhập', async () => {
    for (const route of ['/launcher/auth.php?token=abc', '/launcher/auth']) assert.equal(await (await get(route)).text(), 'OK200');
    assert.equal((await get('/startpage.php')).headers.get('location'), '/launcher/login.php');
    assert.equal((await get('/launcher/login.php?token=abc')).status, 200);
  });

  it('không trang nào chứa chữ làm launcher tự chuyển trang', async () => {
    const cookie = cookieOf(await app.form('/register', { username: 'FAIL_OK200', password: PASSWORD }));
    const pages = [
      await get('/launcher/login.php'),
      await get('/register'),
      await get('/play', { cookie }),
      await get('/khong-co'),
      await app.form('/launcher/login.php', { username: 'FAIL OK200', password: 'sai' }),
      await app.form('/register', { username: 'FAIL_OK200', password: PASSWORD }),
    ];
    assert.deepEqual(pages.map((p) => p.status), [200, 200, 200, 404, 400, 409]);
    for (const page of pages) assert.doesNotMatch(await page.text(), /FAIL|OK200/);
  });

  it('đăng ký bằng form, vào /play, đăng xuất', async () => {
    assert.equal((await get('/play')).headers.get('location'), '/launcher/login.php');
    const res = await app.form('/register', { username: 'naruto', password: PASSWORD });
    assert.deepEqual([res.status, res.headers.get('location')], [303, '/play']);
    assert.match(res.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax/);
    const cookie = cookieOf(res);
    assert.match(await (await get('/play', { cookie })).text(), /Chào naruto/);
    assert.equal((await app.form('/logout', {}, { cookie })).status, 303);
    assert.equal((await get('/play', { cookie })).status, 302);
  });

  it('nhúng game bằng vé riêng, và phục vụ file đúng kiểu nội dung', async () => {
    const game = { port: 9010, tickets: new TicketStore(), prepareSteps() {} };
    await writeFile(path.join(app.dir, 'Main.swf'), 'FWS');
    await writeFile(path.join(app.dir, '.env'), 'SECRET=1');
    app = await env.start({}, game);
    const cookie = cookieOf(await app.form('/register', { username: 'naruto', password: PASSWORD }));
    const page = await get('/play', { cookie });
    const html = await page.text();
    assert.match(html, /<embed[^>]+src="\/cdn_rus\/Game\/Client\.swf"/);
    assert.ok(!html.includes(cookie.split('=')[1]), 'không đưa phiên đăng nhập cho Flash');
    assert.match(page.headers.get('content-security-policy'), /object-src 'self'.*script-src 'self' 'unsafe-inline'/);
    assert.doesNotMatch((await get('/register')).headers.get('content-security-policy'), /unsafe-inline/);
    const swf = await get('/Main.swf?v=1');
    assert.equal(swf.headers.get('content-type'), 'application/x-shockwave-flash');
    // Có header này thì Chromium trong launcher không đưa file cho Flash: màn hình đen.
    assert.equal(swf.headers.get('cross-origin-resource-policy'), null);
    assert.equal((await get('/.env')).status, 404);
    assert.notEqual((await get('/..%2f..%2fpackage.json')).status, 200);
  });
});

describe('chống giả mạo', () => {
  it('thiếu hình thì trả hình gần giống nhất trong máy người chơi', async () => {
    const save = async (file) => {
      const full = path.join(env.dir, 'cdn_rus/Resource', file);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, file);
    };
    await Promise.all(['icon/skill/10201.png', 'icon/skill/10206.png', 'creature/2/99003.swf', 'creature/1/99003.swf', 'creature/5059/99004.swf', 'creature/10014/99004.swf', 'icon/petskill/7.png', 'icon/100101.png', 'icon/100214.png', 'icon/30205.png', 'icon/160003.png'].map(save));
    const got = async (file) => {
      const res = await get(`/cdn_rus/Resource/${file}?v=1`);
      return res.status === 200 ? res.text() : res.status;
    };
    assert.equal((await get('/cdn_rus/Resource/icon/skill/10203.png')).headers.get('cache-control'), 'no-store', 'hình thay thế không nằm lại trong cache của launcher');
    assert.equal(await got('icon/skill/10203.png'), 'icon/skill/10201.png');
    assert.equal(await got('icon/skill/10210.png'), 'icon/skill/10206.png');
    assert.equal(await got('icon/skill/10211.png'), 404, 'không lấy nhầm kỹ năng khác');
    assert.equal(await got('creature/4/99003.swf'), 'creature/2/99003.swf', 'cùng giới tính');
    assert.equal(await got('creature/5/99003.swf'), 'creature/1/99003.swf');
    assert.equal(await got('creature/5006/99003.swf'), 404);
    assert.equal(await got('creature/5059/99000.swf'), 'creature/5059/99004.swf', 'cỡ khác của cùng nhân vật');
    assert.equal(await got('creature/5059/99003.swf'), 404, 'ảnh nửa người thì không thay bằng ảnh đầu');
    assert.equal(await got('creature/11014/99002.swf'), 'creature/10014/99004.swf', 'vĩ thú nhỏ mượn hình của vĩ thú lớn cùng số đuôi');
    assert.equal(await got('icon/petskill/10.png'), 'icon/petskill/7.png', 'kỹ năng linh thú, khác cấp');
    assert.equal(await got('icon/petskill/11.png'), 404);
    assert.equal(await got('icon/100104.png'), 'icon/100101.png', 'cùng món, màu khác');
    assert.equal(await got('icon/10103.png'), 'icon/100214.png', 'đồ cũ dùng hình cùng ô');
    assert.equal(await got('icon/30207.png'), 'icon/30205.png');
    assert.equal(await got('icon/160009.png'), 'icon/160003.png');
    assert.equal(await got('icon/100134.png'), 404, 'không lấy nhầm ô khác');
  });

  it('icon tiền sự kiện: có file của game thì dùng, không thì dùng hình tự vẽ', async () => {
    const icon = () => get('/cdn_rus/Resource/icon/119766.png');
    const drawn = await icon();
    assert.deepEqual([drawn.status, drawn.headers.get('content-type')], [200, 'image/png']);
    const file = path.join(env.dir, 'cdn_rus/Resource/icon/119766.png');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, 'của game');
    assert.equal(await (await icon()).text(), 'của game');
  });

  it('chặn CSRF từ trang khác', async () => {
    const cookie = cookieOf(await app.form('/register', { username: 'naruto', password: PASSWORD }));
    for (const origin of ['http://evil.example', 'null']) {
      assert.equal((await app.form('/logout', {}, { cookie, origin })).status, 403);
      assert.equal((await app.api('POST', '/auth/logout-all', { headers: { cookie, origin } })).status, 403);
    }
    assert.equal((await app.api('POST', '/auth/logout-all', { headers: { cookie } })).status, 403, 'có cookie mà không rõ nguồn');
    assert.equal((await app.api('POST', '/auth/logout-all', { headers: { cookie, referer: `${app.url}/play` } })).status, 204);
  });

  it('trang có form phải cho trình duyệt gửi Origin thật', async () => {
    for (const route of ['/launcher/login.php', '/register']) {
      assert.equal((await get(route)).headers.get('referrer-policy'), 'same-origin');
    }
  });

  it('chặn tên miền lạ', async () => {
    const status = await new Promise((resolve, reject) => {
      http.get(`${app.url}/healthz`, { headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
    assert.equal(status, 421);
  });

  it('thoát ký tự HTML trong form', async () => {
    const res = await app.form('/launcher/login.php', { username: '"><script>', password: 'x' });
    const html = await res.text();
    assert.ok(!html.includes('"><script>') && html.includes('&lt;script&gt;'));
  });
});

describe('ghi lại yêu cầu lạ', () => {
  it('ghi đủ thông tin nhưng ẩn bí mật', async () => {
    const captureDir = path.join(app.dir, 'captures-1');
    await mkdir(captureDir);
    app = await env.start({ captureDir });
    const res = await fetch(`${app.url}/api/role.php?act=info&token=BIMAT1`, { method: 'POST', body: new URLSearchParams({ uid: '7', password: 'BIMAT2' }) });
    assert.equal(res.status, 404);
    await fetch(`${app.url}/gateway`, { method: 'POST', headers: { 'content-type': 'application/x-amf' }, body: Buffer.from([0, 3, 0, 255]) });
    const raw = await readFile(path.join(captureDir, (await readdir(captureDir))[0]), 'utf8');
    const [form, amf] = raw.trim().split('\n').map((line) => JSON.parse(line));
    assert.doesNotMatch(raw, /BIMAT/);
    assert.deepEqual([form.method, form.path, form.query.act, form.body.data.uid], ['POST', '/api/role.php', 'info', '7']);
    assert.deepEqual(amf.body, { type: 'binary', size: 4, base64: 'AAMA/w==' });
  });

  it('nhận dạng các kiểu nội dung', () => {
    assert.equal(describeBody(Buffer.alloc(0)), null);
    assert.deepEqual(describeBody(Buffer.from('{"a":{"sessionId":1,"hp":5}}')), { type: 'json', data: { a: { sessionId: '[đã ẩn]', hp: 5 } } });
    assert.equal(describeBody(Buffer.from('<xml/>')).type, 'text');
  });
});

describe('cấu hình', () => {
  it('báo lỗi rõ ràng khi .env sai', () => {
    assert.throws(() => loadConfig({ PORT: 'abc', GAME_ROOT: '../x' }), /PORT[\s\S]*GAME_ROOT/);
    assert.equal(loadConfig({ COOKIE_SECURE: 'false' }).cookieSecure, false);
  });
});
