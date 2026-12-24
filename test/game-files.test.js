import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { copyGameFolder, findGameFolder, missingFiles } from '../scripts/game-files.js';

let dir;
const put = async (file, text = 'x') => {
  await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await writeFile(path.join(dir, file), text);
};
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-files-'));
  await put('Tải về/swf_cache/cdn_rus/Game/Client.swf', 'mới');
  await put('Tải về/swf_cache/cdn_rus/Game/bins/dll/scripts/Main.as');
  await put('Tải về/swf_cache/cdn_rus/Resource/map/1/1.swf');
  await put('dich/Game/Client.swf', 'cũ');
  await put('dich/Resource/icon/1.png', 'từ cache');
});
after(() => rm(dir, { recursive: true, force: true }));

describe('file game', () => {
  it('nhận ra cdn_rus dù người dùng đưa thư mục cha', () => {
    const found = path.join(dir, 'Tải về/swf_cache/cdn_rus');
    for (const given of ['Tải về/swf_cache/cdn_rus', 'Tải về/swf_cache', 'Tải về']) {
      assert.equal(findGameFolder(path.join(dir, given), 'cdn_rus'), found);
    }
    assert.equal(findGameFolder(dir, 'cdn_rus'), null);
    assert.equal(findGameFolder(path.join(dir, 'không có'), 'cdn_rus'), null);
  });

  it('chép đè bản cũ, giữ file khác, bỏ mã nguồn, và biết còn thiếu gì', async () => {
    const to = path.join(dir, 'dich');
    assert.ok(missingFiles(to).includes('Resource/map/10001/10001.swf'));
    await copyGameFolder(path.join(dir, 'Tải về/swf_cache/cdn_rus'), to);
    assert.equal(await readFile(path.join(to, 'Game/Client.swf'), 'utf8'), 'mới');
    assert.equal(await readFile(path.join(to, 'Resource/icon/1.png'), 'utf8'), 'từ cache');
    await assert.rejects(readFile(path.join(to, 'Game/bins/dll/scripts/Main.as')), { code: 'ENOENT' });
    assert.ok(!missingFiles(to).includes('Resource/map/1/1.swf'));
    assert.ok(missingFiles(to).includes('version/index.bin'));
  });
});
