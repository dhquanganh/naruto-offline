import * as characterService from '../services/character.service.js';
import { idParamSchema, parse } from '../utils/validators.js';

// Nhân vật được tạo trong game, không tạo qua API.
export function list(req, res) {
  const character = characterService.findByOwner(req.user.id);
  res.json({ characters: character ? [character] : [] });
}

export function remove(req, res) {
  const { id } = parse(idParamSchema, req.params);
  characterService.deleteCharacter(req.user.id, id);
  res.status(204).end();
}
