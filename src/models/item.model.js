import { sql } from '../config/db.js';

const toEntry = (r) => ({
  id: r.id, itemId: r.item_id, count: r.count, place: r.place, wearer: r.wearer, pos: r.pos,
  level: r.level, quality: r.quality, refined: r.refined, gems: JSON.parse(r.gems),
});

export const list = (characterId) => sql('SELECT * FROM items WHERE character_id = ? ORDER BY id').all(characterId).map(toEntry);

/** Trả về mã mới. Mã không bao giờ dùng lại, vì client nhận ra vật phẩm bằng mã này. */
export const insert = (characterId, { itemId, count = 1, place = 'bag', pos = -1, level = 0, quality = 0, gems = [] }) =>
  Number(sql('INSERT INTO items (character_id, item_id, count, place, pos, level, quality, gems) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(characterId, itemId, count, place, pos, level, quality, JSON.stringify(gems)).lastInsertRowid);

export const update = (e) =>
  sql('UPDATE items SET count = ?, place = ?, wearer = ?, pos = ?, level = ?, quality = ?, refined = ?, gems = ? WHERE id = ?')
    .run(e.count, e.place, e.wearer, e.pos, e.level, e.quality, e.refined, JSON.stringify(e.gems), e.id);

export const remove = (id) => sql('DELETE FROM items WHERE id = ?').run(id);
/** Lấy khỏi mọi nhân vật. */
export const removeEverywhere = (id) => sql('DELETE FROM items WHERE item_id = ?').run(id);
