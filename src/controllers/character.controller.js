import * as characterService from '../services/character.service.js';
import { createCharacterSchema, idParamSchema, parse } from '../utils/validators.js';

export async function list(req, res) {
  const characters = await characterService.listCharacters(req.user._id);
  res.json({ characters: characters.map((c) => c.toPublic()) });
}

export async function create(req, res) {
  const character = await characterService.createCharacter(req.user._id, parse(createCharacterSchema, req.body));
  res.status(201).json({ character: character.toPublic() });
}

export async function get(req, res) {
  const { id } = parse(idParamSchema, req.params);
  const character = await characterService.getCharacter(req.user._id, id);
  res.json({ character: character.toPublic() });
}

export async function remove(req, res) {
  const { id } = parse(idParamSchema, req.params);
  await characterService.deleteCharacter(req.user._id, id);
  res.status(204).end();
}
