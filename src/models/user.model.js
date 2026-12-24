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

export const list = ({ limit, offset }) =>
  sql('SELECT * FROM users ORDER BY rowid LIMIT ? OFFSET ?').all(limit, offset).map(toUser);
export const count = () => sql('SELECT count(*) AS total FROM users').get().total;

export const setPasswordHash = (id, hash) => sql('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, id);
export const setRole = (id, role) => sql('UPDATE users SET role = ? WHERE id = ?').run(role, id);
export const setDisabled = (id, disabled) =>
  toUser(sql('UPDATE users SET disabled = ? WHERE id = ? RETURNING *').get(disabled ? 1 : 0, id));
