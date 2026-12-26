import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { HEAL_EFFECT } from '../battle/battle.js';

/**
 * Hoạt ảnh hiện trên người trong trận. Mã dương ở effects/buff: bám theo người và lặp lại tới khi buff hết. Mã âm ở effects/hit: diễn một lần rồi tự biến mất.
 * Client chỉ nạp những mã ghi trong gói mở trận, và thiếu file nào trong đó thì trận không mở được, nên chỉ gửi những mã có file.
 */
export class BattleEffects {
  constructor(resourceDir) {
    const idsIn = (name) => {
      const dir = path.join(resourceDir, 'effects', name);
      return existsSync(dir) ? readdirSync(dir).filter((id) => existsSync(path.join(dir, id, `${id}.swf`))).map(Number) : [];
    };
    this.files = new Set([...idsIn('buff').filter((id) => id > 0), ...idsIn('hit').filter((id) => id < 0)]);
  }

  /** Những mã có thể hiện ra trong trận này. */
  of({ teams, controls, data }) {
    const wanted = new Set([HEAL_EFFECT]);
    const add = ({ effects = [], hurtEffect }) => {
      wanted.add(hurtEffect);
      for (const e of effects) for (const id of [e.effectId, data.buffs.get(e.buff)?.effectId]) wanted.add(id);
    };
    for (const { spec, slots } of [...teams.red, ...teams.blue]) {
      wanted.add(spec.hitEffect);
      for (const slot of slots) add(slot.skill ?? slot.passive);
    }
    for (const side of Object.values(controls)) for (const { art } of side?.arts ?? []) add(art);
    return [...wanted].filter((id) => this.files.has(id));
  }
}
