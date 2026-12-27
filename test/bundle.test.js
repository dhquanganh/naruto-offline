import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fits, makeBundle, openBundle, parseKey } from '../scripts/bundle.js';

const key = randomBytes(32);
const big = randomBytes(5000);
const quiet = { log() {} };

describe('gói dữ liệu mã hóa', () => {
  let dir;
  let manifest;
  const at = (...names) => path.join(dir, ...names);
  const fromDisk = ({ name }) => readFile(at('goi', name));
  const target = (name) => ({ roots: { game: at(name, 'game'), launcher: at(name, 'launcher') }, work: at(name, 'work'), sources: [fromDisk], manifest, key, ...quiet });
  before(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'goi-'));
    await mkdir(at('nguon', 'Resource'), { recursive: true });
    await mkdir(at('launcher'));
    await writeFile(at('nguon', 'Client.swf'), 'BI-MAT client');
    await writeFile(at('nguon', 'Resource', 'Hình lớn.png'), big);
    await writeFile(at('nguon', 'Resource', 'rong.txt'), '');
    await writeFile(at('launcher', 'pepflashplayer.dll'), 'BI-MAT flash');
    await writeFile(at('launcher', 'Page_icon.ico'), 'icon');
    manifest = await makeBundle({ gameDir: at('nguon'), launcherDir: at('launcher'), out: at('goi'), key, partSize: 700 });
  });
  after(() => rm(dir, { recursive: true }));

  it('cắt thành nhiều phần, không để lộ nội dung hay tên file; mở ra đúng như cũ', async () => {
    assert.ok(manifest.parts.length > 5);
    assert.deepEqual((await readdir(at('goi'))).sort(), manifest.parts.map((p) => p.name));
    const all = Buffer.concat([...await Promise.all(manifest.parts.map(fromDisk)), Buffer.from(JSON.stringify(manifest))]);
    for (const word of ['BI-MAT', 'Client.swf', 'pepflash', key.toString('base64url')]) assert.equal(all.includes(word), false, word);
    assert.equal(await openBundle(target('a')), 5);
    assert.deepEqual(await readFile(at('a', 'game', 'Resource', 'Hình lớn.png')), big);
    assert.equal(await readFile(at('a', 'launcher', 'pepflashplayer.dll'), 'utf8'), 'BI-MAT flash');
    assert.equal(existsSync(at('a', 'work')), false);
    assert.equal(await openBundle(target('a')), 0, 'file đã có thì giữ nguyên');
  });

  it('khóa sai thì biết ngay; chỉ nhận khóa đúng dạng', () => {
    assert.deepEqual([fits(key, manifest), fits(randomBytes(32), manifest)], [true, false]);
    assert.deepEqual(parseKey(` ${key.toString('base64url')}\r\n`), key);
    assert.deepEqual([parseKey(''), parseKey('abc')], [null, null]);
  });

  it('mất mạng giữa chừng thì lần sau làm tiếp, không tải lại phần đã có', async () => {
    const options = target('b');
    const asked = [];
    const flaky = (stopAt) => (part) => { asked.push(part.name); if (asked.length === stopAt) throw new Error('mất mạng'); return fromDisk(part); };
    await assert.rejects(openBundle({ ...options, sources: [flaky(4)] }), /mất mạng/);
    assert.ok(existsSync(path.join(options.work, 'dang-lam.txt')));
    asked.length = 0;
    await openBundle({ ...options, sources: [flaky(0)] });
    assert.equal(asked.length, manifest.parts.length - 3);
  });

  it('phần bị sửa hay bị tráo chỗ thì không mở', async () => {
    const options = target('c');
    await assert.rejects(openBundle({ ...options, sources: [async (p) => { const b = await fromDisk(p); b[50] ^= 1; return b; }] }), /mã kiểm/);
    const [one, two, ...rest] = manifest.parts;
    await assert.rejects(openBundle({ ...options, manifest: { ...manifest, parts: [two, one, ...rest] } }));
    assert.equal(existsSync(at('c', 'game')), false);
  });
});
