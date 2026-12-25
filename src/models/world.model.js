import { sql } from '../config/db.js';

/** Trạng thái chung của cả server, mỗi thứ một đối tượng JSON. */
export const get = (name) => {
  const row = sql('SELECT data FROM world_state WHERE name = ?').get(name);
  return row ? JSON.parse(row.data) : null;
};
export const save = (name, data) => sql('INSERT OR REPLACE INTO world_state (name, data) VALUES (?, ?)').run(name, JSON.stringify(data));
export const remove = (name) => sql('DELETE FROM world_state WHERE name = ?').run(name);
