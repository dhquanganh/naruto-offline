import { sql } from '../config/db.js';

/** Trạng thái của từng hệ thống nhỏ (bát môn, chiến dịch, lượt trong ngày...), mỗi hệ thống một đối tượng JSON. */
export const list = (characterId) =>
  new Map(sql('SELECT feature, data FROM character_features WHERE character_id = ?').all(characterId).map((r) => [r.feature, JSON.parse(r.data)]));

/** Nhân vật vừa bị xóa thì bỏ qua, vì phiên chơi còn lưu lần cuối lúc đóng. */
export const save = (characterId, feature, data) =>
  sql('INSERT OR REPLACE INTO character_features (character_id, feature, data) SELECT id, ?, ? FROM characters WHERE id = ?').run(feature, JSON.stringify(data), characterId);

/** Trạng thái của một hệ thống ở mọi nhân vật, trừ tài khoản bị khóa: [{ id, data }]. */
export const everyone = (feature) =>
  sql('SELECT f.character_id AS id, f.data FROM character_features f JOIN characters c ON c.id = f.character_id JOIN users u ON u.id = c.owner_id WHERE f.feature = ? AND u.disabled = 0')
    .all(feature).map((r) => ({ id: r.id, data: JSON.parse(r.data) }));
