import * as characterModel from '../models/character.model.js';
import * as featureModel from '../models/feature.model.js';
import { ENEMY_BATTLE_ID } from './battle/battle.js';
import { Features } from './features.js';
import { sessionFor } from './roster.js';

/*
 * Người chơi thật làm đối thủ của nhau trong đấu trường, Đại chiến Làng Lá và Đại hải trình. Đội của người bị đánh do máy điều khiển,
 * nên thách đấu được cả khi họ không ở trong game.
 */

export const characterOf = (id) => characterModel.listActive().find((c) => c.id === id) ?? null;
export const characterNamed = (name) => characterModel.listActive().find((c) => c.name === name) ?? null;
/** Phiên đang chơi của nhân vật này, null nếu họ không ở trong game. */
export const playing = (game, id) => game.players().find((s) => s.character.id === id) ?? null;

/** Phiên thật hoặc phiên tạm của một nhân vật, null nếu nhân vật không còn. */
export function rivalOf(game, id) {
  const character = characterOf(id);
  return character && sessionFor(game, character);
}

/** Đội hình ra trận của một phiên, để đứng bên xanh. */
export const teamOf = ({ team }) => team.battleSpecs({ pvp: true }).map((spec) => ({ data: { ...spec, battleId: ENEMY_BATTLE_ID + spec.battleId }, ready: true }));

/** Sửa trạng thái một hệ thống của người không ở trong game. */
export function editAway(id, feature, change) {
  const state = featureModel.list(id).get(feature);
  if (state) new Features(id).set(feature, change(state) ?? state);
}
