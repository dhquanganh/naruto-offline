import { existsSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SHOWN = 5;

/** Bản sao trọn vẹn của database, kể cả khi server đang chạy. */
export async function copyDatabase(from, to) {
  await mkdir(path.dirname(to), { recursive: true });
  const db = new DatabaseSync(from, { readOnly: true });
  try {
    db.prepare('VACUUM INTO ?').run(to);
  } finally {
    db.close();
  }
}

// ---- Bản đóng gói có tài khoản riêng: chọn chơi tiếp bộ nào ----

/** Các nhân vật trong một database, cấp cao đứng trước. Không có hoặc không đọc được thì là danh sách rỗng. */
export function charactersIn(file) {
  if (!existsSync(file)) return [];
  let db = null;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return db.prepare('SELECT u.username, c.name, c.level, c.exp, c.gold, c.silver, c.arcana, c.fame FROM characters c JOIN users u ON u.id = c.owner_id ORDER BY c.level DESC, c.exp DESC, u.username').all();
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

const changedAt = (file) => Math.max(0, ...[file, `${file}-wal`].map((f) => statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0));

const describe = (label, file, list) => {
  const names = list.slice(0, SHOWN).map((c) => `${c.name} (cấp ${c.level})`).join(', ') || 'chưa có nhân vật';
  const time = changedAt(file);
  return `${label}: ${names}${list.length > SHOWN ? ` và ${list.length - SHOWN} người khác` : ''}${time ? `. Chơi lần cuối ${new Date(time).toLocaleString('vi')}` : ''}`;
};

/** Thay database, bản cũ được cất lại bên cạnh. Trả về đường dẫn bản cất, null nếu trước đó chưa có gì. */
async function replaceDatabase(from, to, now = new Date()) {
  const fresh = `${to}.moi`;
  rmSync(fresh, { force: true });
  await copyDatabase(from, fresh);
  let kept = null;
  if (existsSync(to)) {
    kept = path.join(path.dirname(to), `game-cu-${now.getTime()}.db`);
    await copyDatabase(to, kept);
  }
  for (const part of ['-wal', '-shm', '']) rmSync(to + part, { force: true });
  renameSync(fresh, to);
  return kept;
}

/**
 * play.bat dùng own (data/game.db). Bản đóng gói từng được mở chơi thì có thể có nhân vật tiến xa hơn trong packed, nên hỏi một lần xem dùng bộ nào.
 * hasPlayed: bản đóng gói đã từng chạy chưa. Server phải đang tắt.
 */
export async function chooseAccounts({ own, packed, hasPlayed, ask }) {
  const answered = path.join(path.dirname(own), 'da-chon-du-lieu.txt');
  if (!hasPlayed || existsSync(answered)) return;
  const [mine, theirs] = [own, packed].map(charactersIn);
  if (!theirs.length || JSON.stringify(mine) === JSON.stringify(theirs)) return;
  const preferred = changedAt(packed) > changedAt(own) ? 2 : 1;
  const answer = await ask(`\nBạn có hai bộ nhân vật khác nhau:\n  ${describe('1. Của play.bat', own, mine)}\n  ${describe('2. Của bản đóng gói', packed, theirs)}\nChơi tiếp bộ nào? Bộ còn lại vẫn được giữ. (Gõ 1 hoặc 2, Enter = ${preferred})\n> `);
  const choice = /^[12]$/.test(answer) ? Number(answer) : preferred;
  if (choice === 2) {
    const kept = await replaceDatabase(packed, own);
    console.log(`Đã chép nhân vật từ bản đóng gói sang.${kept ? ` Bộ cũ cất ở:\n  ${kept}` : ''}`);
  }
  writeFileSync(answered, 'play.bat đã hỏi chơi tiếp bộ nhân vật nào. Xóa file này để được hỏi lại.\r\n');
}
