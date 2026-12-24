import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, afterEach, before, describe, it } from 'node:test';
import { closeDb, isUniqueViolation, openDb, pingDb, sql } from '../src/config/db.js';
import * as Character from '../src/models/character.model.js';
import * as User from '../src/models/user.model.js';

let dir;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-db-')); });
afterEach(closeDb);
after(() => rm(dir, { recursive: true, force: true }));

describe('database', () => {
  it('tự tạo thư mục và file, mở lại vẫn còn dữ liệu', () => {
    const file = path.join(dir, 'chua/co/game.db');
    openDb(file);
    const { id } = User.create({ username: 'naruto', passwordHash: 'x' });
    Character.create({ ownerId: id, name: 'Đệ', heroId: 1, sex: 0 });
    closeDb();
    assert.equal(pingDb(), false);
    openDb(file);
    assert.equal(pingDb(), true);
    assert.equal(User.findByUsername('naruto').id, id);
    assert.equal(Character.findByOwner(id).name, 'Đệ');
  });

  it('phân biệt lỗi trùng với lỗi khác, xóa tài khoản thì nhân vật mất theo', () => {
    openDb(path.join(dir, 'a.db'));
    const { id } = User.create({ username: 'naruto', passwordHash: 'x' });
    assert.throws(() => User.create({ username: 'naruto', passwordHash: 'y' }), isUniqueViolation);
    assert.throws(() => Character.create({ ownerId: 'không có', name: 'A', heroId: 1, sex: 0 }), (err) => !isUniqueViolation(err));
    assert.throws(() => Character.create({ ownerId: id, name: 'A', heroId: 1, sex: 5 }), (err) => !isUniqueViolation(err));
    Character.create({ ownerId: id, name: 'A', heroId: 1, sex: 0 });
    sql('DELETE FROM users').run();
    assert.equal(sql('SELECT count(*) AS n FROM characters').get().n, 0);
  });

  it('từ chối file của bản mới hơn và file không phải SQLite', async () => {
    const newer = path.join(dir, 'newer.db');
    const raw = new DatabaseSync(newer);
    raw.exec('PRAGMA user_version = 999');
    raw.close();
    assert.throws(() => openDb(newer), /mới hơn/);
    const junk = path.join(dir, 'junk.db');
    await writeFile(junk, 'đây không phải database'.repeat(100));
    assert.throws(() => openDb(junk), /not a database/);
    assert.throws(() => sql('SELECT 1'), /chưa mở/);
  });
});
