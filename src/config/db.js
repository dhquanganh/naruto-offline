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
];

const UNIQUE_VIOLATION = 2067; // SQLITE_CONSTRAINT_UNIQUE
export const isUniqueViolation = (err) => err.errcode === UNIQUE_VIOLATION;

let db = null;

function migrate() {
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version > MIGRATIONS.length) throw new Error('file này do bản server mới hơn tạo ra, hãy cập nhật server');
  for (let i = version; i < MIGRATIONS.length; i += 1) {
    db.exec(`BEGIN; ${MIGRATIONS[i]} PRAGMA user_version = ${i + 1}; COMMIT;`);
  }
}

export function openDb(file) {
  mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  try {
    // WAL cho phép chạy "npm run user" trong lúc server đang mở.
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
    migrate();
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
