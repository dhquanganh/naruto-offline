import { sql } from '../config/db.js';

/** Trạng thái của từng hệ thống nhỏ (bát môn, chiến dịch, lượt trong ngày...), mỗi hệ thống một đối tượng JSON. */
export const list = (characterId) =>
  new Map(sql('SELECT feature, data FROM character_features WHERE character_id = ?').all(characterId).map((r) => [r.feature, JSON.parse(r.data)]));

export const save = (characterId, feature, data) =>
  sql('INSERT OR REPLACE INTO character_features (character_id, feature, data) VALUES (?, ?, ?)').run(characterId, feature, JSON.stringify(data));
