import { sql } from '../config/db.js';

/** Trả về Map: mã nhiệm vụ -> { progress, done }. */
export const listByCharacter = (characterId) =>
  new Map(
    sql('SELECT quest_id, progress, done FROM character_quests WHERE character_id = ?')
      .all(characterId)
      .map((row) => [row.quest_id, { progress: row.progress, done: row.done === 1 }]),
  );

export const remove = (characterId, questId) => sql('DELETE FROM character_quests WHERE character_id = ? AND quest_id = ?').run(characterId, questId);

export const save = (characterId, questId, { progress, done }) =>
  sql(`INSERT INTO character_quests (character_id, quest_id, progress, done) VALUES (?, ?, ?, ?)
       ON CONFLICT (character_id, quest_id) DO UPDATE SET progress = excluded.progress, done = excluded.done`)
    .run(characterId, questId, progress, done ? 1 : 0);
