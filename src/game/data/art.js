import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildBattleArt } from '../art/battle-art.js';

export const ACTION_ATTACK = 13;

const BATTLE_FILES = ['fight.swf', 'd04.swf'];
const MAP_FILES = ['01.swf', '02.swf'];
// Khuôn để dựng hình. Naruto luôn có, vì client tải sẵn trước mọi trận.
const TEMPLATES = [5006, 1028];

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên phải biết nhân vật nào đủ hình để ra trận.
 * Thiếu hai file chiến đấu cơ bản mà còn hình trên bản đồ thì dựng lại được, xem art/battle-art.js.
 */
export class ArtLibrary {
  #known = new Map();
  #built = new Map();

  constructor(resourceDir) {
    this.dir = path.join(resourceDir, 'creature');
  }

  #has(appr, file) {
    const key = `${appr}/${file}`;
    if (!this.#known.has(key)) this.#known.set(key, existsSync(path.join(this.dir, key)));
    return this.#known.get(key);
  }

  #hasAll = (appr, files) => files.every((file) => this.#has(appr, file));

  canFight = (appr) => this.#hasAll(appr, BATTLE_FILES) || Boolean(this.battleFile(appr, BATTLE_FILES[0]));

  /** Nội dung file chiến đấu dựng từ hình trên bản đồ, null nếu không dựng được. */
  battleFile(appr, file) {
    const key = `${appr}/${file}`;
    if (!this.#built.has(key)) this.#built.set(key, this.#build(appr, file));
    return this.#built.get(key);
  }

  #build(appr, file) {
    const template = TEMPLATES.find((t) => this.#hasAll(t, BATTLE_FILES));
    if (!template || !BATTLE_FILES.includes(file) || !this.#hasAll(appr, MAP_FILES)) return null;
    const read = (id, name) => readFileSync(path.join(this.dir, String(id), name));
    try {
      return buildBattleArt(read(template, file), MAP_FILES.map((name) => read(appr, name)));
    } catch {
      return null; // file hỏng hoặc khác định dạng thì coi như không có hình
    }
  }

  /** Thiếu hoạt ảnh của kỹ năng thì dùng hoạt ảnh đánh thường, để trận đấu không bị treo. */
  withAction = (appr, skill) => (this.#has(appr, `d${String(skill.action).padStart(2, '0')}.swf`) ? skill : { ...skill, action: ACTION_ATTACK });
}
