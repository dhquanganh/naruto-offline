import { isUniqueViolation } from '../config/db.js';
import { MAX_LEVEL, expToNext } from '../game/formulas.js';
import * as Character from '../models/character.model.js';
import { HttpError } from '../utils/http-error.js';

/** Mã nhân vật chính trong bảng dữ liệu: 1-2 thể thuật, 3-4 nhẫn thuật, 5-6 ảo thuật (nam, nữ). */
export const heroIdFor = (school, sex) => school * 2 + sex + 1;

export const { findByOwner } = Character;

/** Nhân vật tạm, không lưu, dùng khi người chơi chưa đặt tên. */
export const draft = (heroId, sex) => ({ id: '', name: '', heroId, sex, level: 1, exp: 0, gold: 0, silver: 0 });

export function createCharacter(ownerId, { name, school, sex }) {
  try {
    return Character.create({ ownerId, name, sex, heroId: heroIdFor(school, sex) });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'NAME_TAKEN', 'Tên nhân vật đã có người dùng');
    throw err;
  }
}

export function deleteCharacter(ownerId, id) {
  if (!Character.remove(ownerId, id)) throw new HttpError(404, 'CHARACTER_NOT_FOUND', 'Không tìm thấy nhân vật');
}

export const savePosition = (character, position) => Character.savePosition(character.id, position);

/** Cộng thưởng và lên cấp (có thể nhiều cấp một lúc). */
export function addReward(character, { exp, silver }) {
  character.silver += silver;
  character.exp += exp;
  while (character.level < MAX_LEVEL && character.exp >= expToNext(character.level)) {
    character.exp -= expToNext(character.level);
    character.level += 1;
  }
  Character.saveProgress(character);
}
