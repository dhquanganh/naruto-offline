import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/*
 * Mỗi phần tử nâng database lên một phiên bản. Muốn đổi cấu trúc thì thêm phần tử mới ở cuối,
 * không sửa phần tử cũ, để dữ liệu của người chơi được giữ lại khi cập nhật.
 */
const MIGRATIONS = [
  `CREATE TABLE users (
     id            TEXT PRIMARY KEY,
     username      TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
     disabled      INTEGER NOT NULL DEFAULT 0,
     created_at    INTEGER NOT NULL
   ) STRICT;

   -- Chỉ lưu SHA-256 của token: lộ database cũng không dùng lại được phiên.
   CREATE TABLE sessions (
     id         TEXT PRIMARY KEY,
     token_hash TEXT NOT NULL UNIQUE,
     user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     user_agent TEXT NOT NULL,
     ip         TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX sessions_user ON sessions (user_id);
   CREATE INDEX sessions_expiry ON sessions (expires_at);

   -- Mỗi tài khoản một nhân vật, giống client gốc.
   CREATE TABLE characters (
     id         TEXT PRIMARY KEY,
     owner_id   TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
     name       TEXT NOT NULL UNIQUE,
     hero_id    INTEGER NOT NULL,
     sex        INTEGER NOT NULL CHECK (sex IN (0, 1)),
     level      INTEGER NOT NULL DEFAULT 1,
     exp        INTEGER NOT NULL DEFAULT 0,
     gold       INTEGER NOT NULL DEFAULT 0,
     silver     INTEGER NOT NULL DEFAULT 0,
     map_id     INTEGER NOT NULL DEFAULT 1,
     x          INTEGER,
     y          INTEGER,
     created_at INTEGER NOT NULL
   ) STRICT;`,

  `CREATE TABLE character_quests (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     quest_id     INTEGER NOT NULL,
     progress     INTEGER NOT NULL,
     done         INTEGER NOT NULL,
     PRIMARY KEY (character_id, quest_id)
   ) STRICT;`,

  // Bí kỹ (arcana) để nâng kỹ năng; uy danh (fame) và số thẻ (cards) để thăng cấp nhẫn giả.
  // Đổi bản đồ làng nên vị trí cũ không còn dùng được.
  `ALTER TABLE characters ADD COLUMN arcana INTEGER NOT NULL DEFAULT 300;
   ALTER TABLE characters ADD COLUMN fame INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE characters ADD COLUMN cards INTEGER NOT NULL DEFAULT 0;
   UPDATE characters SET x = NULL, y = NULL;
   CREATE TABLE character_ninjas (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     ninja_id     INTEGER NOT NULL,
     PRIMARY KEY (character_id, ninja_id)
   ) STRICT;
   CREATE TABLE character_formation (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     pos          INTEGER NOT NULL,
     ninja_id     INTEGER NOT NULL,
     PRIMARY KEY (character_id, pos)
   ) STRICT;
   CREATE TABLE character_skills (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     kind         TEXT NOT NULL CHECK (kind IN ('skill', 'art')),
     slot         INTEGER NOT NULL,
     level        INTEGER NOT NULL,
     nodes        INTEGER NOT NULL,
     equipped     INTEGER NOT NULL DEFAULT -1,
     PRIMARY KEY (character_id, kind, slot)
   ) STRICT;
   CREATE TABLE character_items (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     item_id      INTEGER NOT NULL,
     count        INTEGER NOT NULL,
     PRIMARY KEY (character_id, item_id)
   ) STRICT;`,

  // Mỗi dòng là một món hoặc một chồng, ở trong túi, trong kho hoặc đang mặc (wearer là mã nhẫn giả).
  // 259001 là Gói Ninja tân thủ, tặng cả những nhân vật tạo từ trước khi có túi đồ.
  `CREATE TABLE items (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     item_id      INTEGER NOT NULL,
     count        INTEGER NOT NULL DEFAULT 1,
     place        TEXT NOT NULL DEFAULT 'bag' CHECK (place IN ('bag', 'store', 'worn')),
     wearer       INTEGER NOT NULL DEFAULT 0,
     pos          INTEGER NOT NULL DEFAULT -1,
     level        INTEGER NOT NULL DEFAULT 0,
     quality      INTEGER NOT NULL DEFAULT 0,
     refined      INTEGER,
     gems         TEXT NOT NULL DEFAULT '[]'
   ) STRICT;
   CREATE INDEX items_character ON items (character_id);
   INSERT INTO items (character_id, item_id, count) SELECT character_id, item_id, count FROM character_items WHERE count > 0;
   INSERT INTO items (character_id, item_id) SELECT id, 259001 FROM characters;
   DROP TABLE character_items;`,

  // Bùa tăng sức đang có tác dụng. ends_at tính bằng mili giây.
  `CREATE TABLE character_boosts (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     boost_id     INTEGER NOT NULL,
     ends_at      INTEGER NOT NULL,
     PRIMARY KEY (character_id, boost_id)
   ) STRICT;`,

  // Các chương cốt truyện. stars: số sao cao nhất từng đạt ở mỗi ải.
  // claimed: mốc sao đã nhận thưởng. finished_at: lúc qua hết chương (mili giây, 0 là chưa). ranked: đã nhận thưởng qua chương.
  // Nhiệm vụ được đánh số lại theo phân cảnh gốc, nên chuyển tiến độ cũ sang mã mới và tính các ải tương ứng là đã qua.
  // Ai đã xong bài học cuối cùng (9) thì coi như xong những nhiệm vụ mới chen vào trước đó.
  `CREATE TABLE character_stages (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     stage_id     INTEGER NOT NULL,
     stars        INTEGER NOT NULL,
     PRIMARY KEY (character_id, stage_id)
   ) STRICT;
   CREATE TABLE character_chapters (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     seq          INTEGER NOT NULL,
     claimed      INTEGER NOT NULL,
     finished_at  INTEGER NOT NULL,
     ranked       INTEGER NOT NULL,
     PRIMARY KEY (character_id, seq)
   ) STRICT;
   CREATE TEMP TABLE moved (old INTEGER, new INTEGER, stage INTEGER);
   INSERT INTO moved VALUES
     (1, 4000, NULL), (2, 2, NULL), (3, 3, 131), (4, 4, 132), (5, 5, NULL), (6, 4013, NULL), (7, 6, 133),
     (8, 7, 134), (8, 1108, NULL), (8, 8, NULL), (9, 9, 135), (10, 1003, NULL), (10, 10, NULL), (11, 11, 136),
     (100, 9100, NULL), (101, 9101, NULL), (102, 9102, NULL), (103, 9103, NULL), (104, 9104, NULL), (105, 9105, NULL);
   CREATE TEMP TABLE old_quests AS SELECT * FROM character_quests;
   DELETE FROM character_quests;
   INSERT INTO character_quests (character_id, quest_id, progress, done)
     SELECT q.character_id, m.new, q.progress, q.done FROM old_quests q JOIN moved m ON m.old = q.quest_id
     WHERE q.done = 1 OR m.stage IS NULL;
   INSERT INTO character_stages (character_id, stage_id, stars)
     SELECT q.character_id, m.stage, 3 FROM old_quests q JOIN moved m ON m.old = q.quest_id WHERE q.done = 1 AND m.stage IS NOT NULL;
   DROP TABLE moved;
   DROP TABLE old_quests;`,

  // Phó bản tinh anh. cleared: số cửa đã qua hôm nay; claimed: số phần thưởng đã nhận hôm nay (qua hết và nhận cả thưởng cuối
  // thì bằng số cửa + 1); passed: từng qua trọn chưa; beaten, lineup: đối thủ đã thua và đối thủ của cửa kế tiếp, dạng JSON.
  `CREATE TABLE character_elites (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     elite_id     INTEGER NOT NULL,
     cleared      INTEGER NOT NULL,
     claimed      INTEGER NOT NULL,
     passed       INTEGER NOT NULL,
     beaten       TEXT NOT NULL,
     lineup       TEXT NOT NULL,
     PRIMARY KEY (character_id, elite_id)
   ) STRICT;
   CREATE TABLE character_elite_days (
     character_id TEXT PRIMARY KEY REFERENCES characters (id) ON DELETE CASCADE,
     day          TEXT NOT NULL,
     resets       INTEGER NOT NULL
   ) STRICT;`,

  // gift: phiếu (lễ kim), tiêu trước nguyên bảo. vip_exp: kinh nghiệm VIP tích lũy. vigour: tinh lực, vigour_at: lúc tính hồi phục lần cuối.
  // character_features: trạng thái dạng JSON của các hệ thống nhỏ, mỗi hệ thống một dòng.
  `ALTER TABLE characters ADD COLUMN gift INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE characters ADD COLUMN vip_exp INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE characters ADD COLUMN vigour INTEGER NOT NULL DEFAULT 200;
   ALTER TABLE characters ADD COLUMN vigour_at INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE character_features (
     character_id TEXT NOT NULL REFERENCES characters (id) ON DELETE CASCADE,
     feature      TEXT NOT NULL,
     data         TEXT NOT NULL,
     PRIMARY KEY (character_id, feature)
   ) STRICT;`,

  // world_state: trạng thái chung của cả server (boss thế giới), dạng JSON, mỗi thứ một dòng.
  `CREATE TABLE world_state (
     name TEXT PRIMARY KEY,
     data TEXT NOT NULL
   ) STRICT;`,

  // points: điểm tích lũy (từ máy tìm mỹ vị), tiêu ở trang Đổi điểm của cửa hàng. tribute: cống hiến bang.
  `ALTER TABLE characters ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE characters ADD COLUMN tribute INTEGER NOT NULL DEFAULT 0;`,

  // replays: bản ghi các trận đấu để xem lại, xem models/replay.model.js.
  `CREATE TABLE replays (
     id      INTEGER PRIMARY KEY AUTOINCREMENT,
     owner   TEXT NOT NULL,
     made_at INTEGER NOT NULL,
     red     TEXT NOT NULL,
     blue    TEXT NOT NULL,
     packets BLOB NOT NULL
   ) STRICT;
   CREATE INDEX replays_by_owner ON replays (owner, made_at);`,
];

const UNIQUE_VIOLATION = 2067; // SQLITE_CONSTRAINT_UNIQUE
export const isUniqueViolation = (err) => err.errcode === UNIQUE_VIOLATION;

let db = null;

function migrate(target) {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > MIGRATIONS.length) throw new Error('file này do bản server mới hơn tạo ra, hãy cập nhật server');
  for (let i = version; i < target; i += 1) {
    db.exec(`BEGIN; ${MIGRATIONS[i]} PRAGMA user_version = ${i + 1}; COMMIT;`);
  }
}

/** target: phiên bản cần nâng tới, chỉ dùng để dựng database cũ khi kiểm thử. */
export function openDb(file, target = MIGRATIONS.length) {
  mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  try {
    // WAL cho phép chạy "npm run user" trong lúc server đang mở.
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    migrate(target);
  } catch (err) {
    closeDb();
    throw err;
  }
}

export function closeDb() {
  db?.close();
  db = null;
}

/** Chuẩn bị một câu lệnh. Giá trị luôn truyền riêng qua dấu ?, không ghép vào câu SQL. */
export function sql(text) {
  if (!db) throw new Error('Database chưa mở');
  return db.prepare(text);
}

export function pingDb() {
  try {
    return sql('SELECT 1 AS ok').get().ok === 1;
  } catch {
    return false;
  }
}
