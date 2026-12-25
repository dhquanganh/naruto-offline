import * as characterModel from '../models/character.model.js';
import { seeded } from './arena-bots.js';
import { DO, EMPTY, FIELD_LEVELS, GROW_MS, HOUR, RIPE, WITHERED, refreshField, workField } from './farm-field.js';
import { sessionFor } from './roster.js';

/* Nông trại của bạn bè nhìn từ phía khách. Hai loại chủ ruộng có cùng các hàm: level, characterLevel, fields(), changed(pos), log(entry). */

const RIPE_MS = 1.5 * HOUR;
const CYCLE_MS = GROW_MS + RIPE_MS + HOUR / 2; // bot trồng, để chín, hái rồi bỏ đó một lúc
const SICK_CHANCE = 0.5;

/** Ruộng của bot tự quay vòng theo đồng hồ, nên không phải lưu gì. Ô nào khách đã đụng vào thì nằm trong visits của người khách tới hết vòng. */
export class BotHost {
  constructor({ name, level }, visits, { now, random }) {
    Object.assign(this, { name, characterLevel: level, visits, now, random });
    this.level = 1 + Math.floor(level / 10);
  }

  #key = (pos) => `${this.name}:${pos}`;

  fields() {
    const now = this.now();
    this.cycles = [];
    return FIELD_LEVELS.filter((need) => this.level >= need).map((_, pos) => {
      const shift = seeded([...this.#key(pos)].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) % 1_000_003, 7))() * CYCLE_MS;
      const cycle = Math.floor((now + shift) / CYCLE_MS);
      this.cycles[pos] = cycle;
      const touched = this.visits[this.#key(pos)];
      if (touched?.cycle === cycle) {
        refreshField(touched.field, now, this.random);
        return touched.field;
      }
      const random = seeded(cycle * 16 + pos);
      const field = { state: EMPTY };
      workField(field, DO.PLANT, cycle * CYCLE_MS - shift, random);
      if (now >= field.ripeAt + RIPE_MS) field.state = WITHERED;
      else if (now >= field.ripeAt) field.state = RIPE;
      else if (random() < SICK_CHANCE && now >= field.nurseAt) field.nurse = DO.WATER + Math.floor(random() * 3);
      else field.nurseAt = field.ripeAt;
      return field;
    });
  }

  changed(pos, field) {
    for (const [key, { cycle }] of Object.entries(this.visits)) if (cycle < this.cycles[pos] - 1) delete this.visits[key];
    this.visits[this.#key(pos)] = { cycle: this.cycles[pos], field };
  }

  log() {}
}

/** Người chơi thật: Farm của phiên đang chơi, hoặc dựng tạm từ database nếu họ không ở trong game. */
export function playerFarm(game, name, open) {
  const character = characterModel.listActive().find((c) => c.name === name);
  if (!character) return null;
  const session = sessionFor(game, character);
  return session.farm ?? open(session);
}
