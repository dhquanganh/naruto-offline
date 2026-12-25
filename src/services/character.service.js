import { isUniqueViolation } from '../config/db.js';
import { MAX_LEVEL, expToNext } from '../game/formulas.js';
import { STARTER_PACK } from '../game/loot.js';
import * as Character from '../models/character.model.js';
import * as Item from '../models/item.model.js';
import { addNinja, listNinjas } from '../models/team.model.js';
import { HttpError } from '../utils/http-error.js';

/** Mã nhân vật chính trong bảng dữ liệu: 1-2 thể thuật, 3-4 nhẫn thuật, 5-6 ảo thuật (nam, nữ). */
export const heroIdFor = (school, sex) => school * 2 + sex + 1;

export const { findByOwner } = Character;

/** Nhân vật tạm, không lưu, dùng khi người chơi chưa đặt tên. */
export const draft = (heroId, sex) => ({ id: '', name: '', heroId, sex, level: 1, exp: 0, gold: 0, silver: 0, arcana: 0, fame: 0, cards: 0, gift: 0, points: 0, tribute: 0, vipExp: 0, vigour: 0, vigourAt: 0 });

function withUniqueName(write) {
  try {
    return write();
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'NAME_TAKEN', 'Tên nhân vật đã có người dùng');
    throw err;
  }
}

export function createCharacter(ownerId, { name, school, sex }) {
  const character = withUniqueName(() => Character.create({ ownerId, name, sex, heroId: heroIdFor(school, sex) }));
  Item.insert(character.id, { itemId: STARTER_PACK });
  return character;
}

export const changeIdentity = ({ id }, { name, school, sex }) =>
  withUniqueName(() => Character.saveIdentity({ id, name, sex, heroId: heroIdFor(school, sex) }));

/** Chỉ đổi tên, giữ hệ phái và giới tính. */
export function rename(character, name) {
  withUniqueName(() => Character.saveIdentity({ ...character, name }));
  character.name = name;
}

export function deleteCharacter(ownerId, id) {
  if (!Character.remove(ownerId, id)) throw new HttpError(404, 'CHARACTER_NOT_FOUND', 'Không tìm thấy nhân vật');
}

/**
 * Cho nhân vật mọi nhẫn giả chiêu mộ được mà chưa có, dùng để thử nghiệm. Người đã có thì giữ nguyên bậc.
 * Trả về số người vừa thêm.
 */
export function giveAllNinjas(character, { list, familyOf }) {
  const owned = new Set(listNinjas(character.id).map(familyOf));
  const missing = list.filter((id) => !owned.has(id));
  for (const id of missing) addNinja(character.id, id);
  return missing.length;
}

export const savePosition = (character, position) => Character.savePosition(character.id, position);

const CURRENCIES = ['gold', 'gift', 'silver', 'arcana', 'fame', 'cards', 'points', 'tribute'];
/** Trừ bạc, client giữ mọi loại tiền bằng số 32 bit. */
export const PURSE_MAX = 2_000_000_000;

/** Cộng thưởng và lên cấp (có thể nhiều cấp một lúc). */
export function addReward(character, { exp = 0, ...reward }) {
  for (const key of CURRENCIES) {
    const sum = character[key] + (reward[key] ?? 0);
    character[key] = key === 'silver' ? sum : Math.min(Math.max(PURSE_MAX, character[key]), sum);
  }
  character.exp += exp;
  while (character.level < MAX_LEVEL && character.exp >= expToNext(character.level)) {
    character.exp -= expToNext(character.level);
    character.level += 1;
  }
  character.watch?.gained({ exp, ...reward });
  Character.saveProgress(character);
}

/**
 * Trừ tiền. costs: { silver: 100, ... }. Trả về false và không trừ gì nếu thiếu.
 * Luật của game: phiếu (gift) và nguyên bảo (gold) có giá trị ngang nhau, giá bằng nguyên bảo thì trừ phiếu trước.
 */
export function pay(character, { gold = 0, ...costs }) {
  const coupons = Math.min(character.gift, gold);
  const total = { ...costs, gift: (costs.gift ?? 0) + coupons, gold: gold - coupons };
  if (Object.entries(total).some(([key, amount]) => character[key] < amount)) return false;
  for (const [key, amount] of Object.entries(total)) character[key] -= amount;
  character.watch?.spent(total);
  Character.saveProgress(character);
  return true;
}
