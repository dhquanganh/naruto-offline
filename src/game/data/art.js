import { existsSync } from 'node:fs';
import path from 'node:path';

export const ACTION_ATTACK = 13;

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên phải biết nhân vật nào đủ hình để ra trận.
 */
export class ArtLibrary {
  #known = new Map();

  constructor(resourceDir) {
    this.dir = path.join(resourceDir, 'creature');
  }

  #has(appr, file) {
    const key = `${appr}/${file}`;
    if (!this.#known.has(key)) this.#known.set(key, existsSync(path.join(this.dir, key)));
    return this.#known.get(key);
  }

  canFight = (appr) => this.#has(appr, 'fight.swf') && this.#has(appr, 'd04.swf');

  /** Thiếu hoạt ảnh của kỹ năng thì dùng hoạt ảnh đánh thường, để trận đấu không bị treo. */
  withAction = (appr, skill) => (this.#has(appr, `d${String(skill.action).padStart(2, '0')}.swf`) ? skill : { ...skill, action: ACTION_ATTACK });
}
