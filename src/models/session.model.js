import { randomUUID } from 'node:crypto';
import { sql } from '../config/db.js';

const toSession = (row) => ({
  id: row.id,
  userId: row.user_id,
  userAgent: row.user_agent,
  ip: row.ip,
  createdAt: new Date(row.created_at),
  expiresAt: new Date(row.expires_at),
});

export function create({ tokenHash, userId, userAgent, ip, expiresAt }) {
  sql('INSERT INTO sessions (id, token_hash, user_id, user_agent, ip, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), tokenHash, userId, userAgent, ip, Date.now(), expiresAt.getTime());
}

export function findValid(tokenHash) {
  const row = sql('SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?').get(tokenHash, Date.now());
  return row ? toSession(row) : null;
}

export const listByUser = (userId) =>
  sql('SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC, rowid DESC')
    .all(userId, Date.now())
    .map(toSession);

export const remove = (userId, id) => sql('DELETE FROM sessions WHERE id = ? AND user_id = ?').run(id, userId).changes === 1;
export const removeAll = (userId, exceptId = '') => sql('DELETE FROM sessions WHERE user_id = ? AND id <> ?').run(userId, exceptId);
export const removeExpired = () => sql('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
