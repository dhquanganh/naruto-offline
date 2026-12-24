import * as characterService from '../services/character.service.js';
import { idParamSchema, parse } from '../utils/validators.js';

// Nhân vật được tạo trong game, không tạo qua API.
export async function list(req, res) {
  const character = await characterService.findByOwner(req.user._id);
  res.json({ characters: character ? [character.toPublic()] : [] });
}

export async function remove(req, res) {
  const { id } = parse(idParamSchema, req.params);
  await characterService.deleteCharacter(req.user._id, id);
  res.status(204).end();
}
