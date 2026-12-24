import { sql } from '../config/db.js';

/** Trả về Map: mã ải -> số sao cao nhất từng đạt. */
export const listStars = (characterId) =>
  new Map(sql('SELECT stage_id, stars FROM character_stages WHERE character_id = ?').all(characterId).map((r) => [r.stage_id, r.stars]));

export const saveStars = (characterId, stageId, stars) =>
  sql(`INSERT INTO character_stages (character_id, stage_id, stars) VALUES (?, ?, ?)
       ON CONFLICT (character_id, stage_id) DO UPDATE SET stars = excluded.stars`)
    .run(characterId, stageId, stars);

/** Trả về Map: số chương -> mốc sao đã nhận thưởng. */
export const listClaimed = (characterId) =>
  new Map(sql('SELECT seq, claimed FROM character_chapters WHERE character_id = ?').all(characterId).map((r) => [r.seq, r.claimed]));

export const saveClaimed = (characterId, seq, claimed) =>
  sql(`INSERT INTO character_chapters (character_id, seq, claimed) VALUES (?, ?, ?)
       ON CONFLICT (character_id, seq) DO UPDATE SET claimed = excluded.claimed`)
    .run(characterId, seq, claimed);
