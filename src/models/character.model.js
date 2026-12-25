import { randomUUID } from 'node:crypto';
import { sql } from '../config/db.js';

const toCharacter = (row) =>
  row && {
    id: row.id,
    name: row.name,
    heroId: row.hero_id,
    sex: row.sex,
    level: row.level,
    exp: row.exp,
    gold: row.gold,
    silver: row.silver,
    arcana: row.arcana,
    fame: row.fame,
    cards: row.cards,
    gift: row.gift,
    points: row.points,
    tribute: row.tribute,
    vipExp: row.vip_exp,
    vigour: row.vigour,
    vigourAt: row.vigour_at,
    mapId: row.map_id,
    position: row.x === null ? null : { x: row.x, y: row.y },
    createdAt: new Date(row.created_at),
  };

export function create({ ownerId, name, heroId, sex }) {
  return toCharacter(
    sql('INSERT INTO characters (id, owner_id, name, hero_id, sex, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *')
      .get(randomUUID(), ownerId, name, heroId, sex, Date.now()),
  );
}

export const findById = (id) => toCharacter(sql('SELECT * FROM characters WHERE id = ?').get(id));
export const findByOwner = (ownerId) => toCharacter(sql('SELECT * FROM characters WHERE owner_id = ?').get(ownerId));

/** Mọi nhân vật của những tài khoản không bị khóa. */
export const listActive = () => sql('SELECT c.* FROM characters c JOIN users u ON u.id = c.owner_id WHERE u.disabled = 0').all().map(toCharacter);

/** Tài khoản và tên của mọi nhân vật không bị khóa: [{ ownerId, name }]. */
export const listOwners = () => sql('SELECT c.owner_id AS ownerId, c.name FROM characters c JOIN users u ON u.id = c.owner_id WHERE u.disabled = 0 ORDER BY c.created_at').all();

// Luôn kèm owner_id, để người này không xóa được nhân vật của người khác.
export const remove = (ownerId, id) =>
  sql('DELETE FROM characters WHERE id = ? AND owner_id = ?').run(id, ownerId).changes === 1;

export const saveIdentity = ({ id, name, heroId, sex }) => sql('UPDATE characters SET name = ?, hero_id = ?, sex = ? WHERE id = ?').run(name, heroId, sex, id);
export const savePosition = (id, { x, y }) => sql('UPDATE characters SET x = ?, y = ? WHERE id = ?').run(x, y, id);
export const saveProgress = (c) =>
  sql(`UPDATE characters SET level = ?, exp = ?, gold = ?, silver = ?, arcana = ?, fame = ?, cards = ?, gift = ?, points = ?, tribute = ?, vip_exp = ?, vigour = ?, vigour_at = ?
       WHERE id = ?`)
    .run(c.level, c.exp, c.gold, c.silver, c.arcana, c.fame, c.cards, c.gift, c.points, c.tribute, c.vipExp, c.vigour, c.vigourAt, c.id);
