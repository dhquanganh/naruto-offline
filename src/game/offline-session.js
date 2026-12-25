import { Arena } from './arena.js';
import { Bonds } from './bonds.js';
import { Features } from './features.js';
import { Foster } from './foster.js';
import { Gates } from './gates.js';
import { Kekkei } from './kekkei.js';
import { Pets } from './pets.js';
import { Talents } from './talents.js';
import { Team } from './team.js';
import { Transform } from './transform.js';
import { Wallet } from './wallet.js';

/** Phiên tạm của một nhân vật không ở trong game: đủ các hệ thống tạo nên sức mạnh, nhưng không nối với client nào. */
export function offlineSession(game, character) {
  const session = { character, game, send() {}, notify() {}, notifyLater() {}, sendProgress() {}, appearanceMayChange() {}, lookChanged() {}, boostsChanged() {}, story: null, elites: null };
  session.features = new Features(session.character.id);
  session.wallet = new Wallet(session);
  session.gates = new Gates(session);
  session.kekkei = new Kekkei(session);
  session.team = new Team(session);
  session.transform = new Transform(session);
  session.foster = new Foster(session);
  session.pets = new Pets(session);
  session.bonds = new Bonds(session);
  session.arena = new Arena(session);
  session.talents = new Talents(session);
  return session;
}
