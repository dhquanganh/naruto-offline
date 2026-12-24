import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, afterEach, before, describe, it } from 'node:test';
import { closeDb, isUniqueViolation, openDb, pingDb, sql } from '../src/config/db.js';
import { QuestLog } from '../src/game/quest-log.js';
import * as Character from '../src/models/character.model.js';
import * as questModel from '../src/models/quest.model.js';
import * as stageModel from '../src/models/stage.model.js';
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

  it('chuyển tiến độ nhiệm vụ của bản cũ sang mã mới, các ải tương ứng tính là đã qua', () => {
    const migrate = (name, quests) => {
      const file = path.join(dir, `${name}.db`);
      openDb(file);
      const { id: ownerId } = User.create({ username: 'naruto', passwordHash: 'x' });
      const { id } = Character.create({ ownerId, name: 'A', heroId: 1, sex: 0 });
      // Đưa file về như trước khi có các chương.
      for (const table of ['stages', 'chapters', 'elites', 'elite_days']) sql(`DROP TABLE character_${table}`).run();
      for (const [quest, progress, done] of quests) sql('INSERT INTO character_quests VALUES (?, ?, ?, ?)').run(id, quest, progress, done);
      sql('PRAGMA user_version = 5').run();
      closeDb();
      openDb(file);
      const states = questModel.listByCharacter(id);
      const active = new QuestLog(id, questModel).active().map((q) => q.id);
      const stages = [...stageModel.listStars(id).keys()];
      closeDb();
      return { states, active, stages };
    };
    const fresh = migrate('moi', [[1, 1, 0]]);
    assert.deepEqual([fresh.active, fresh.states.get(4000), fresh.stages], [[4000], { progress: 1, done: false }, []]);

    const midway = migrate('giua', [[1, 0, 1], [2, 0, 1], [3, 0, 1], [4, 1, 0], [103, 0, 1], [104, 1, 0]]);
    assert.deepEqual([midway.active, midway.stages], [[4, 9104], [131]], 'nhiệm vụ đánh ải làm dở thì đánh lại trên bản đồ chương');
    assert.equal(midway.states.get(9104).progress, 1);

    const veteran = migrate('xong', [...Array.from({ length: 11 }, (_, i) => [i + 1, 0, 1]), [100, 2, 0], [101, 0, 1], [102, 0, 1], [103, 0, 1], [104, 0, 1], [105, 0, 1]]);
    assert.deepEqual(veteran.active, [13, 9100], 'xong hết truyện cũ thì làm tiếp nhiệm vụ kế, không phải làm lại');
    assert.deepEqual(veteran.stages, [131, 132, 133, 134, 135, 136]);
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
