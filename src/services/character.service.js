import { MAX_LEVEL, expToNext } from '../game/formulas.js';
import { Character } from '../models/character.model.js';
import { HttpError } from '../utils/http-error.js';

/** Mã nhân vật chính trong bảng dữ liệu: 1-2 thể thuật, 3-4 nhẫn thuật, 5-6 ảo thuật (nam, nữ). */
export const heroIdFor = (school, sex) => school * 2 + sex + 1;

export const findByOwner = (owner) => Character.findOne({ owner });

/** Nhân vật tạm, không lưu, dùng khi người chơi chưa đặt tên. */
export const draft = (heroId, sex) => new Character({ name: '', heroId, sex });

export async function createCharacter(owner, { name, school, sex }) {
  try {
    return await Character.create({ owner, name, sex, heroId: heroIdFor(school, sex) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'NAME_TAKEN', 'Tên nhân vật đã có người dùng');
    throw err;
  }
}

export async function deleteCharacter(owner, id) {
  // Luôn kèm owner, để người này không xóa được nhân vật của người khác.
  const { deletedCount } = await Character.deleteOne({ _id: id, owner });
  if (!deletedCount) throw new HttpError(404, 'CHARACTER_NOT_FOUND', 'Không tìm thấy nhân vật');
}

export const savePosition = (character, position) => Character.updateOne({ _id: character._id }, { position });

/** Cộng thưởng và lên cấp (có thể nhiều cấp một lúc). */
export async function addReward(character, { exp, silver }) {
  character.silver += silver;
  character.exp += exp;
  while (character.level < MAX_LEVEL && character.exp >= expToNext(character.level)) {
    character.exp -= expToNext(character.level);
    character.level += 1;
  }
  await character.save();
}
