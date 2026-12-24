import { sql } from '../config/db.js';

/** Trả về Map: mã phó bản -> { cleared, claimed, passed, beaten, lineup }. */
export const listByCharacter = (characterId) =>
  new Map(
    sql('SELECT * FROM character_elites WHERE character_id = ?')
      .all(characterId)
      .map((r) => [
        r.elite_id,
        { cleared: r.cleared, claimed: r.claimed, passed: r.passed === 1, beaten: JSON.parse(r.beaten), lineup: JSON.parse(r.lineup) },
      ]),
  );

export const save = (characterId, eliteId, { cleared, claimed, passed, beaten, lineup }) =>
  sql(`INSERT OR REPLACE INTO character_elites (character_id, elite_id, cleared, claimed, passed, beaten, lineup) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(characterId, eliteId, cleared, claimed, passed ? 1 : 0, JSON.stringify(beaten), JSON.stringify(lineup));

/** Ngày chơi gần nhất và số lần đã đặt lại trong ngày đó. */
export function findDay(characterId) {
  const row = sql('SELECT day, resets FROM character_elite_days WHERE character_id = ?').get(characterId);
  return row ? { day: row.day, resets: row.resets } : null;
}

export const saveDay = (characterId, { day, resets }) =>
  sql('INSERT OR REPLACE INTO character_elite_days (character_id, day, resets) VALUES (?, ?, ?)').run(characterId, day, resets);
