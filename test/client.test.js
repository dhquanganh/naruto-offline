import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import serverProcess from '../client/server-process.js';
import settings from '../client/settings.js';
import { closeDb, openDb, sql } from '../src/config/db.js';
import { charactersIn, chooseAccounts } from '../scripts/accounts.js';
import { pointsHere } from '../scripts/hosts.js';
import { pack } from '../scripts/pack.js';
import { hasShell, placeShell } from '../scripts/shell.js';
import { unzip } from '../scripts/unzip.js';
import { writeGameFiles } from './fixtures.js';

const { DEFAULT_TEXT, parseLaunch, parseSettings } = settings;
const { ServerProcess } = serverProcess;

let dir;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-client-')); });
after(() => rm(dir, { recursive: true, force: true }));

/** Dựng một file zip nhỏ. files: { tên: nội dung }; packed: những tên được nén, còn lại để nguyên. */
function zipOf(files, packed = Object.keys(files)) {
  const [bodies, index] = [[], []];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const isPacked = packed.includes(name) && raw.length > 0;
    const data = isPacked ? deflateRawSync(raw) : raw;
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0);
    fields.writeUInt16LE(isPacked ? 8 : 0, 4);
    fields.writeUInt32LE(crc32(raw), 10);
    fields.writeUInt32LE(data.length, 14);
    fields.writeUInt32LE(raw.length, 18);
    fields.writeUInt16LE(Buffer.byteLength(name), 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), fields, Buffer.from(name), data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.concat([Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), fields, tail, Buffer.from(name)]));
    bodies.push(local);
    offset += local.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(index.length, 8);
  end.writeUInt16LE(index.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, list, end]);
}
const zipFile = async (name, ...args) => { const file = path.join(dir, name); await writeFile(file, zipOf(...args)); return file; };

describe('client riêng: file cài đặt', () => {
  it('mặc định là chơi trên máy này; ghi địa chỉ thì vào máy khác', () => {
    assert.deepEqual(parseSettings(DEFAULT_TEXT), { server: null, shared: false });
    assert.deepEqual(parseSettings(`\uFEFF# ghi chú\r\nmay-chu = 192.168.1.5\r\n`), { server: { host: '192.168.1.5', port: 8017 }, shared: false });
    assert.deepEqual(parseSettings('MAY-CHU=http://May-Cu.local:80/').server, { host: 'may-cu.local', port: 80 });
    for (const word of ['co', 'Có', 'yes']) assert.equal(parseSettings(`cho-may-khac-vao = ${word}`).shared, true);
    for (const wrong of ['10.0.0 .5', 'a b', 'x:99999', 'javascript:alert(1)', 'http://a/b']) assert.throws(() => parseSettings(`may-chu = ${wrong}`), /không đúng/);
  });
});

describe('play.bat mở client', () => {
  it('tham số chỉ ra server của dự án; không có thì client tự lo', () => {
    assert.equal(parseLaunch(['Naruto Offline.exe', '--allow-file-access']), null);
    assert.deepEqual(parseLaunch(['x.exe', '--naruto-server=127.0.0.1:80', '--naruto-project=C:\\Trò chơi\\a=b', '--naruto-node=C:\\node.exe', '--naruto-fresh']),
      { host: '127.0.0.1', port: 80, project: 'C:\\Trò chơi\\a=b', node: 'C:\\node.exe', fresh: true });
  });

  it('dựng phần vỏ một lần, lần sau không hỏi lại launcher và không tải lại Electron', async () => {
    const out = path.join(dir, 'vo');
    const launcher = path.join(dir, 'launcher-vo');
    await mkdir(path.join(launcher, 'plugins'), { recursive: true });
    await writeFile(path.join(launcher, 'plugins', 'pepflashplayer.dll'), 'flash');
    await writeFile(path.join(launcher, 'Page_icon.ico'), 'icon');
    const zip = await zipFile('vo.zip', { 'electron.exe': 'exe', version: '11.5.0' });
    assert.equal(hasShell(out), false);
    const exe = await placeShell(out, { electronZip: async () => zip, launcherDir: async () => launcher });
    assert.equal(await readFile(exe, 'utf8'), 'exe');
    assert.ok(hasShell(out));
    await writeFile(path.join(out, 'resources', 'app', 'main.js'), 'bản cũ');
    const never = () => assert.fail('đã đủ rồi');
    await placeShell(out, { electronZip: never, launcherDir: never });
    assert.match(await readFile(path.join(out, 'resources', 'app', 'main.js'), 'utf8'), /BrowserWindow/);
    assert.equal(await readFile(path.join(out, 'resources', 'app', 'icon.ico'), 'utf8'), 'icon');
    assert.equal(existsSync(path.join(out, 'server')), false, 'dùng server của dự án nên không chép');
  });

  it('nhận ra dòng cũ trong file hosts, bỏ qua dòng ghi chú và tên miền khác', async () => {
    const file = path.join(dir, 'hosts');
    const has = async (text) => { await writeFile(file, text); return pointsHere(file); };
    assert.equal(await has('# x\r\n127.0.0.1 localhost\r\n\r\n127.0.0.1 www.narutoinfinity.online\r\n'), true);
    assert.equal(await has('127.0.0.1\tnarutoinfinity.online  www.narutoinfinity.online'), true);
    for (const text of ['# 127.0.0.1 www.narutoinfinity.online\r\n', '127.0.0.1 www.narutoinfinity.online.vn\r\n', '10.0.0.5 www.narutoinfinity.online\r\n', '']) assert.equal(await has(text), false, text);
    assert.equal(pointsHere(path.join(dir, 'khong-co')), false);
  });

  describe('bản đóng gói có nhân vật khác', () => {
    let folder;
    let own;
    let packed;
    const make = async (file, level, time) => {
      await rm(file, { force: true });
      openDb(file);
      sql("INSERT INTO users (id, username, password_hash, created_at) VALUES ('u', 'naruto', 'x', 1)").run();
      sql("INSERT INTO characters (id, owner_id, name, hero_id, sex, level, created_at) VALUES ('c', 'u', 'Naruto', 1, 0, ?, 1)").run(level);
      closeDb();
      await utimes(file, time, time);
    };
    const prepare = async (mine, theirs) => {
      folder = await mkdtemp(path.join(dir, 'chon-'));
      [own, packed] = [path.join(folder, 'game.db'), path.join(folder, 'dong-goi.db')];
      await make(own, mine, 1000);
      await make(packed, theirs, 2000);
    };
    const choose = (answer, hasPlayed = true) => chooseAccounts({ own, packed, hasPlayed, ask: async (question) => { asked.push(question); return answer; } });
    const levels = () => [own, packed].map((file) => charactersIn(file)[0].level);
    let asked;

    it('Enter thì lấy bộ chơi gần đây hơn, bộ cũ được cất lại, và chỉ hỏi một lần', async () => {
      asked = [];
      await prepare(30, 64);
      await choose('');
      assert.match(asked[0], /Naruto \(cấp 30\)[\s\S]*Naruto \(cấp 64\)[\s\S]*Enter = 2/);
      assert.deepEqual(levels(), [64, 64]);
      const kept = (await readdir(folder)).filter((name) => /^game-cu-\d+\.db$/.test(name));
      assert.equal(charactersIn(path.join(folder, kept[0]))[0].level, 30);
      await make(own, 65, 3000);
      await choose('2');
      assert.deepEqual([asked.length, levels()], [1, [65, 64]]);
    });

    it('chọn 1 thì giữ nguyên; giống nhau hoặc bản đóng gói chưa từng mở thì không hỏi', async () => {
      asked = [];
      await prepare(30, 64);
      await choose('', false);
      assert.equal(asked.length, 0);
      await choose('1');
      assert.deepEqual([asked.length, levels()], [1, [30, 64]]);
      await prepare(30, 30);
      await choose('2');
      await rm(packed);
      await choose('2');
      assert.equal(asked.length, 1);
    });
  });
});

describe('giải nén', () => {
  it('đọc được file nén, file để nguyên, file rỗng; bỏ qua file không cần', async () => {
    const zip = await zipFile('a.zip', { 'a/': '', 'a/nen.txt': 'xin chào '.repeat(500), 'thô.txt': 'abc', 'rong.txt': '', 'bo.txt': 'x' }, ['a/nen.txt', 'bo.txt']);
    const out = path.join(dir, 'a');
    assert.equal(await unzip(zip, out, (name) => name !== 'bo.txt'), 3);
    assert.deepEqual([await readFile(path.join(out, 'a/nen.txt'), 'utf8'), await readFile(path.join(out, 'thô.txt'), 'utf8'), await readFile(path.join(out, 'rong.txt'), 'utf8'), existsSync(path.join(out, 'bo.txt'))], ['xin chào '.repeat(500), 'abc', '', false]);
  });

  it('không ghi ra ngoài thư mục đích, không nhận file hỏng', async () => {
    await assert.rejects(unzip(await zipFile('b.zip', { '../ra-ngoai.txt': 'x' }), path.join(dir, 'b')), /đường dẫn lạ/);
    assert.equal(existsSync(path.join(dir, 'ra-ngoai.txt')), false);
    const cut = path.join(dir, 'c.zip');
    await writeFile(cut, zipOf({ 'x.txt': 'x'.repeat(999) }).subarray(0, 30));
    await assert.rejects(unzip(cut, path.join(dir, 'c')), /Không phải file zip/);
  });
});

describe('đóng gói rồi chạy server kèm theo', () => {
  const gameFilesDir = () => path.join(dir, 'may-cu');
  const out = () => path.join(dir, 'NarutoOffline');
  const serverIn = () => new ServerProcess(path.join(out(), 'server'), path.join(out(), 'nhat-ky.txt'));
  const packAgain = async (wantsAccounts) => pack({
    out: out(), config: { gameFilesDir: gameFilesDir(), gameRoot: 'cdn_rus', dbFile: path.join(dir, 'cu.db') }, launcherDir: async () => path.join(dir, 'launcher'),
    electronZip: () => zipFile('electron.zip', { 'electron.exe': 'exe', version: '11.5.0', 'locales/vi.pak': 'v', 'locales/fr.pak': 'f', 'resources/default_app.asar': 'x' }), nodeExe: process.execPath, wantsAccounts,
  });

  before(async () => {
    await writeGameFiles(gameFilesDir());
    await mkdir(path.join(dir, 'launcher'));
    await writeFile(path.join(dir, 'launcher', 'pepflashplayer.dll'), 'flash');
    openDb(path.join(dir, 'cu.db'));
    sql("INSERT INTO users (id, username, password_hash, created_at) VALUES ('u', 'naruto', 'x', 1)").run();
    closeDb();
    await packAgain(async () => true);
    await copyFile(process.execPath, path.join(out(), 'server', 'node')); // ngoài Windows thì client tìm file tên này
  });

  it('đủ các phần, bỏ những phần không cần', () => {
    const has = (name) => existsSync(path.join(out(), name));
    for (const name of ['Naruto Offline.exe', 'flash/pepflashplayer.dll', 'resources/app/main.js', 'locales/vi.pak', 'server/node.exe', 'server/src/server.js', 'server/scripts/embedded.js', 'server/node_modules/express/package.json', 'server/data/game.db', 'server/game-files/cdn_rus/Resource/ui/newshare/CompressXML.swf']) assert.ok(has(name), name);
    for (const name of ['electron.exe', 'locales/fr.pak', 'resources/default_app.asar', 'server/scripts/play.js', 'server/.env']) assert.ok(!has(name), name);
  });

  it('server chạy ở cổng trống, cho vào trang quản lý một lần, đóng stdin thì tự tắt', async () => {
    const server = serverIn();
    const port = await server.start({ shared: false, onexit: () => assert.fail('tắt ngoài ý muốn') });
    const get = (url) => fetch(url, { redirect: 'manual' });
    assert.equal((await (await get(`http://127.0.0.1:${port}/healthz`)).json()).ok, true);
    const link = (await server.adminLink()).replace('localhost', '127.0.0.1');
    assert.deepEqual([(await get(link)).headers.get('location'), (await get(link)).headers.get('location')], ['/admin', '/admin/login']);
    await server.stop();
    await assert.rejects(get(`http://127.0.0.1:${port}/healthz`));
    await assert.rejects(server.adminLink(), /chưa chạy/);
  });

  it('thiếu file game thì báo lý do', async () => {
    const files = path.join(out(), 'server', 'game-files');
    await rm(files, { recursive: true });
    await assert.rejects(serverIn().start({ shared: false, onexit: () => assert.fail('chưa chạy thì không báo tắt') }), /thiếu file game/);
  });

  it('đóng gói lại: thêm file còn thiếu, giữ nguyên tài khoản đang có', async () => {
    openDb(path.join(out(), 'server', 'data', 'game.db'));
    assert.deepEqual(sql('SELECT username FROM users ORDER BY username').all().map((u) => u.username), ['admin', 'naruto']);
    sql("DELETE FROM users WHERE username = 'naruto'").run();
    closeDb();
    await packAgain(async () => assert.fail('đã có tài khoản thì không hỏi'));
    openDb(path.join(out(), 'server', 'data', 'game.db'));
    assert.deepEqual(sql('SELECT username FROM users').all().map((u) => u.username), ['admin']);
    closeDb();
    assert.ok(existsSync(path.join(out(), 'server/game-files/cdn_rus/Resource/ui/newshare/CompressXML.swf')));
  });
});
