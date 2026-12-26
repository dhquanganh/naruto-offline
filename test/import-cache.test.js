import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { gzipSync } from 'node:zlib';
import { addFromLauncher, importCache } from '../scripts/import-cache.js';

const SITE = 'https://narutoinfinity.online';
const NGINX = 'HTTP/1.1 200 OK\0server: nginx';
const ENTRIES = [
  { url: `${SITE}/cdn_rus/Resource/icon/1.png`, body: 'icon cũ' },
  { url: `${SITE}/cdn_rus/Resource/icon/2.png`, body: 'đã có, không ghi đè' },
  { url: `${SITE}/cdn_rus/Resource/ui/bang.xml`, body: gzipSync('bảng'), head: `${NGINX}\0content-encoding: gzip` },
  { url: `${SITE}/cdn/Resource/creature/5065/fight.swf?v=1`, body: 'hình ở thư mục mới' },
  { url: `${SITE}/cdn/Resource/ui/nen/53.jpg`, body: 'nền' },
  { url: `${SITE}/cdn/Resource/ui/newshare/CompressXML.swf`, body: 'bảng của bản khác' },
  { url: `${SITE}/cdn/Game/Client.swf`, body: 'client bản khác' },
  { url: 'http://www.narutoinfinity.online/cdn_rus/Resource/creature/9/fight.swf', body: 'server này tự dựng', head: 'HTTP/1.1 200 OK\0X-DNS-Prefetch-Control: off' },
  { url: `${SITE}/cdn_rus/Resource/icon/3.png`, body: 'trang lỗi', head: 'HTTP/1.1 404 Not Found\0server: nginx' },
  { url: `${SITE}/cdn_rus/Resource/icon/4.png`, body: 'hỏng', head: `${NGINX}\0content-encoding: gzip` },
  { url: 'https://quangcao.example/cdn_rus/Resource/icon/5.png', body: 'trang khác' },
];

/** Dựng thư mục cache như Chromium: mục trong data_1, phần đầu trong data_2, nội dung trong file f_*. */
async function writeCache(dir, list) {
  const entries = Buffer.alloc(8192 + list.length * 256);
  const heads = Buffer.alloc(8192 + list.length * 1024);
  await mkdir(dir, { recursive: true });
  for (const [i, { url, body, head = NGINX }] of list.entries()) {
    const at = 8192 + i * 256;
    const content = Buffer.from(body);
    entries.writeInt32LE(url.length, at + 32);
    entries.writeInt32LE(head.length, at + 40);
    entries.writeInt32LE(content.length, at + 44);
    entries.writeUInt32LE((0xb0020000 | i) >>> 0, at + 56);
    entries.writeUInt32LE((0x80000000 | (i + 1)) >>> 0, at + 60);
    entries.write(url, at + 96, 'latin1');
    heads.write(head, 8192 + i * 1024, 'latin1');
    await writeFile(path.join(dir, `f_${(i + 1).toString(16).padStart(6, '0')}`), content);
  }
  await Promise.all([Buffer.alloc(8192), entries, heads, Buffer.alloc(8192)].map((b, i) => writeFile(path.join(dir, `data_${i}`), b)));
}

let dir;
let config;
const file = (name) => path.join(dir, 'game/cdn_rus', name);
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-cache-'));
  config = { gameFilesDir: path.join(dir, 'game'), gameRoot: 'cdn_rus' };
  await writeCache(path.join(dir, 'launcher/cache/global_cache/Cache'), ENTRIES);
  await mkdir(file('Resource/icon'), { recursive: true });
  await writeFile(file('Resource/icon/2.png'), 'bản đang dùng');
});
after(() => rm(dir, { recursive: true, force: true }));

describe('lấy file từ cache của launcher', () => {
  it('lấy ở cả thư mục cũ và mới, chỉ thêm file còn thiếu', async () => {
    assert.deepEqual(await importCache(path.join(dir, 'launcher/cache/global_cache/Cache'), config), { added: 4, kept: 1 });
    const text = (name) => readFile(file(name), 'utf8');
    assert.deepEqual(await Promise.all(['Resource/icon/1.png', 'Resource/icon/2.png', 'Resource/ui/bang.xml', 'Resource/creature/5065/fight.swf', 'Resource/ui/nen/53.jpg'].map(text)), ['icon cũ', 'bản đang dùng', 'bảng', 'hình ở thư mục mới', 'nền']);
  });

  it('không lấy mã và bảng dữ liệu của bản khác, hình server này tự dựng, file hỏng, trang khác', () => {
    for (const name of ['Resource/ui/newshare/CompressXML.swf', 'Game/Client.swf', 'Resource/creature/9/fight.swf', 'Resource/icon/3.png', 'Resource/icon/4.png', 'Resource/icon/5.png']) assert.equal(existsSync(file(name)), false, name);
  });

  it('launcher chưa có cache hay cache đọc không được thì bỏ qua', async () => {
    await addFromLauncher(path.join(dir, 'không có'), config);
    await mkdir(path.join(dir, 'hỏng/cache/global_cache/Cache'), { recursive: true });
    await addFromLauncher(path.join(dir, 'hỏng'), config);
  });
});
