import { sql } from '../config/db.js';

/** Trả về Map: mã ải -> số sao cao nhất từng đạt. */
export const listStars = (characterId) =>
  new Map(sql('SELECT stage_id, stars FROM character_stages WHERE character_id = ?').all(characterId).map((r) => [r.stage_id, r.stars]));

export const saveStars = (characterId, stageId, stars) =>
  sql(`INSERT INTO character_stages (character_id, stage_id, stars) VALUES (?, ?, ?)
       ON CONFLICT (character_id, stage_id) DO UPDATE SET stars = excluded.stars`)
    .run(characterId, stageId, stars);

export const removeStars = (characterId, stageId) => sql('DELETE FROM character_stages WHERE character_id = ? AND stage_id = ?').run(characterId, stageId);

/** Trả về Map: số chương -> { claimed, finishedAt, ranked }. */
export const listChapters = (characterId) =>
  new Map(
    sql('SELECT seq, claimed, finished_at, ranked FROM character_chapters WHERE character_id = ?')
      .all(characterId)
      .map((r) => [r.seq, { claimed: r.claimed, finishedAt: r.finished_at, ranked: r.ranked === 1 }]),
  );

export const saveChapter = (characterId, seq, { claimed, finishedAt, ranked }) =>
  sql(`INSERT INTO character_chapters (character_id, seq, claimed, finished_at, ranked) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (character_id, seq) DO UPDATE SET claimed = excluded.claimed, finished_at = excluded.finished_at, ranked = excluded.ranked`)
    .run(characterId, seq, claimed, finishedAt, ranked ? 1 : 0);
