import { sql } from '../config/db.js';

export const list = (characterId) =>
  sql('SELECT boost_id, ends_at FROM character_boosts WHERE character_id = ?').all(characterId).map((r) => ({ id: r.boost_id, endsAt: r.ends_at }));
export const save = (characterId, { id, endsAt }) =>
  sql('INSERT INTO character_boosts VALUES (?, ?, ?) ON CONFLICT (character_id, boost_id) DO UPDATE SET ends_at = excluded.ends_at').run(characterId, id, endsAt);
export const remove = (characterId, id) => sql('DELETE FROM character_boosts WHERE character_id = ? AND boost_id = ?').run(characterId, id);
/** Lấy khỏi mọi nhân vật. */
export const removeEverywhere = (id) => sql('DELETE FROM character_boosts WHERE boost_id = ?').run(id);
