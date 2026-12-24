import { Character } from '../models/character.model.js';
import { HttpError } from '../utils/http-error.js';

// Mọi truy vấn đều kèm owner, để người này không đụng được nhân vật của người khác.
const notFound = () => new HttpError(404, 'CHARACTER_NOT_FOUND', 'Không tìm thấy nhân vật');

export const listCharacters = (owner) => Character.find({ owner }).sort({ createdAt: 1 });

export const createCharacter = (owner, { name }) => Character.create({ owner, name });

export async function getCharacter(owner, id) {
  const character = await Character.findOne({ _id: id, owner });
  if (!character) throw notFound();
  return character;
}

export async function deleteCharacter(owner, id) {
  const { deletedCount } = await Character.deleteOne({ _id: id, owner });
  if (!deletedCount) throw notFound();
}
