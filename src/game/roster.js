import * as characterModel from '../models/character.model.js';
import { offlineSession } from './offline-session.js';
import { Talents } from './talents.js';

/** Phiên của một nhân vật: phiên thật nếu đang chơi, không thì phiên tạm dựng từ database. */
export function sessionFor(game, character) {
  const session = game.players().find((s) => s.character.id === character.id) ?? offlineSession(game, character);
  session.talents ??= new Talents(session);
  return session;
}

/** Sức của mọi nhân vật trên server, kể cả người không ở trong game. Không có bot và tài khoản bị khóa. */
export const roster = (game) => characterModel.listActive().map((character) => {
  const { character: { id, name, level, heroId }, team, features } = sessionFor(game, character);
  const arena = features.get('arena', null);
  return { id, name, level, school: game.data.ninjas.get(heroId)?.school ?? 0, score: team.score, strength: team.strength, points: arena?.fights ? arena.points : 0 };
});
