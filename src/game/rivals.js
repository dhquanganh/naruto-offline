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

/** Chủ của một đội, để client hiện bùa và cấm thuật của họ trong trận. */
export const playerOf = ({ character: { id, name, level, heroId }, game, team, transform }) => ({ guid: id, name, level, appr: transform?.form?.appr ?? game.data.ninjas.get(heroId).appr, boosts: team.boosts.list() });

/** Một đội do máy cầm, đứng bên xanh, đưa thẳng vào PlayerSession.fight. session: phiên thật, phiên tạm, hoặc phiên của bot; ids: chỉ những người này ra trận. */
export const sideOf = (session, ids) => ({
  foes: session.team.battleSpecs({ pvp: true, ids }).map((spec) => ({ data: { ...spec, battleId: ENEMY_BATTLE_ID + spec.battleId }, ready: true })),
  rival: playerOf(session), foeArts: session.team.battleArts(),
});

/** Sửa trạng thái một hệ thống của người không ở trong game. */
export function editAway(id, feature, change) {
  const state = featureModel.list(id).get(feature);
  if (state) new Features(id).set(feature, change(state) ?? state);
}
