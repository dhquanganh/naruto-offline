import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import serverProcess from '../client/server-process.js';
import settings from '../client/settings.js';
import { closeDb, openDb, sql } from '../src/config/db.js';
import { pack } from '../scripts/pack.js';
import { unzip } from '../scripts/unzip.js';
import { writeGameFiles } from './fixtures.js';

const { DEFAULT_TEXT, parseSettings } = settings;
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
    out: out(), config: { gameFilesDir: gameFilesDir(), gameRoot: 'cdn_rus', dbFile: path.join(dir, 'cu.db') }, launcherDir: path.join(dir, 'launcher'),
    electronZip: await zipFile('electron.zip', { 'electron.exe': 'exe', version: '11.5.0', 'locales/vi.pak': 'v', 'locales/fr.pak': 'f', 'resources/default_app.asar': 'x' }), nodeExe: process.execPath, wantsAccounts,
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
