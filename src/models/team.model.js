import { sql } from '../config/db.js';

// ---- Đồng đội ----

export const listNinjas = (characterId) =>
  sql('SELECT ninja_id FROM character_ninjas WHERE character_id = ?').all(characterId).map((r) => r.ninja_id);
export const addNinja = (characterId, ninjaId) => sql('INSERT INTO character_ninjas VALUES (?, ?)').run(characterId, ninjaId);
export const replaceNinja = (characterId, from, to) =>
  sql('UPDATE character_ninjas SET ninja_id = ? WHERE character_id = ? AND ninja_id = ?').run(to, characterId, from);

/** Đội hình: mảng 3 vị trí, 0 là trống. null nếu chưa từng lưu. */
export function getFormation(characterId) {
  const rows = sql('SELECT pos, ninja_id FROM character_formation WHERE character_id = ?').all(characterId);
  if (!rows.length) return null;
  const formation = [0, 0, 0];
  for (const { pos, ninja_id: id } of rows) formation[pos] = id;
  return formation;
}
export const saveFormation = (characterId, formation) =>
  formation.forEach((id, pos) =>
    sql(`INSERT INTO character_formation VALUES (?, ?, ?)
         ON CONFLICT (character_id, pos) DO UPDATE SET ninja_id = excluded.ninja_id`).run(characterId, pos, id));

// ---- Kỹ năng và cấm thuật ----

export const listSkills = (characterId) =>
  sql('SELECT kind, slot, level, nodes, equipped FROM character_skills WHERE character_id = ?').all(characterId);
export const saveSkill = (characterId, { kind, slot, level, nodes, equipped = -1 }) =>
  sql(`INSERT INTO character_skills VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (character_id, kind, slot)
       DO UPDATE SET level = excluded.level, nodes = excluded.nodes, equipped = excluded.equipped`)
    .run(characterId, kind, slot, level, nodes, equipped);

// ---- Túi đồ ----

export const listItems = (characterId) =>
  new Map(sql('SELECT item_id, count FROM character_items WHERE character_id = ?').all(characterId).map((r) => [r.item_id, r.count]));
export const saveItem = (characterId, itemId, count) =>
  sql(`INSERT INTO character_items VALUES (?, ?, ?)
       ON CONFLICT (character_id, item_id) DO UPDATE SET count = excluded.count`).run(characterId, itemId, count);
