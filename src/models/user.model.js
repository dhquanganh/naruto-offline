import { randomUUID } from 'node:crypto';
import { sql } from '../config/db.js';

export const ROLES = ['user', 'admin'];

// Không bao giờ kèm hash mật khẩu, nên đối tượng user gửi thẳng cho client được.
const toUser = (row) =>
  row && {
    id: row.id,
    username: row.username,
    role: row.role,
    disabled: row.disabled === 1,
    createdAt: new Date(row.created_at),
  };

/** username luôn là chữ thường (chuẩn hóa ở validators.js). */
export function create({ username, passwordHash }) {
  return toUser(
    sql('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?) RETURNING *')
      .get(randomUUID(), username, passwordHash, Date.now()),
  );
}

export const findById = (id) => toUser(sql('SELECT * FROM users WHERE id = ?').get(id));
export const findByUsername = (username) => toUser(sql('SELECT * FROM users WHERE username = ?').get(username));
export const getPasswordHash = (id) => sql('SELECT password_hash FROM users WHERE id = ?').get(id)?.password_hash;

/** Mọi tài khoản, kèm vài thông tin của nhân vật; character là null nếu chưa tạo. */
export const listWithCharacters = () =>
  sql('SELECT u.*, c.name AS hero_name, c.level AS hero_level, c.hero_id FROM users u LEFT JOIN characters c ON c.owner_id = u.id ORDER BY u.rowid')
    .all()
    .map((row) => ({ ...toUser(row), character: row.hero_id === null ? null : { name: row.hero_name, level: row.hero_level, heroId: row.hero_id } }));
export const findAdmin = () => toUser(sql("SELECT * FROM users WHERE role = 'admin' AND disabled = 0 ORDER BY rowid").get());
export const remove = (id) => sql('DELETE FROM users WHERE id = ?').run(id).changes === 1;

export const setPasswordHash = (id, hash) => sql('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
export const setRole = (id, role) => sql('UPDATE users SET role = ? WHERE id = ?').run(role, id);
export const setDisabled = (id, disabled) =>
  toUser(sql('UPDATE users SET disabled = ? WHERE id = ? RETURNING *').get(disabled ? 1 : 0, id));
