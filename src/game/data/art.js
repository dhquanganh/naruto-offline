import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { buildBattleArt, buildMapArt } from '../art/battle-art.js';
import { TAG, parseSwf, symbolsOf, timelineOf } from '../art/swf.js';

export const ACTION_ATTACK = 13;

const BATTLE_FILES = ['fight.swf', 'd04.swf'];
const MAP_FILES = ['01.swf', '02.swf'];
const STANCE = 'd04.swf';
const HIT_LABEL = 'A'; // khung hình mà đòn đánh chạm vào đối thủ
/** Hướng đứng trên bản đồ. */
export const FACING = { RIGHT: 2, FRONT: 4, LEFT: 6 };
// Khuôn để dựng hình. Naruto luôn có, vì client tải sẵn trước mọi trận.
const TEMPLATES = [5006, 1028];

/** Vĩ thú lớn và bản nhỏ của nó, theo số đuôi: thiếu hình con này thì mượn hình con kia. */
export const TWINS = new Map([[50_000, 11_012], ...Array.from({ length: 8 }, (_, i) => [10_013 + i, 11_013 + i])].flatMap(([big, small]) => [[big, small], [small, big]]));

/**
 * Người chơi chỉ có những hình mà launcher từng tải về, nên phải biết nhân vật nào đủ hình để ra trận.
 * Thiếu file chiến đấu cơ bản mà còn hình trên bản đồ, hoặc còn dáng đứng, thì dựng lại được, xem art/battle-art.js.
 */
export class ArtLibrary {
  #known = new Map();
  #built = new Map();

  /** pets: mã hình của các loài linh thú. */
  constructor(resourceDir, pets = []) {
    this.dir = path.join(resourceDir, 'creature');
    this.pets = new Set(pets);
  }

  #has(appr, file) {
    const key = `${appr}/${file}`;
    if (!this.#known.has(key)) this.#known.set(key, existsSync(path.join(this.dir, key)));
    return this.#known.get(key);
  }

  #hasAll = (appr, files) => files.every((file) => this.#has(appr, file));

  canFight = (appr) => this.#hasAll(appr, BATTLE_FILES) || Boolean(this.battleFile(appr, BATTLE_FILES[0]));

  /**
   * Nhiều quái không có hình riêng trên bản đồ: client lấy dáng đứng trong trận, mà dáng đó chỉ nhìn ngang.
   * Cho đứng hướng khác thì client vẽ ra quả trứng.
   */
  facing(appr, toLeft = false) {
    if (this.#has(appr, MAP_FILES[0]) || !this.#has(appr, STANCE)) return FACING.FRONT;
    return toLeft ? FACING.LEFT : FACING.RIGHT;
  }

  /** Nội dung file chiến đấu dựng từ hình trên bản đồ, null nếu không dựng được. */
  battleFile(appr, file) {
    const key = `${appr}/${file}`;
    if (!this.#built.has(key)) this.#built.set(key, this.#build(appr, file));
    return this.#built.get(key);
  }

  #build(appr, file) {
    const template = TEMPLATES.find((t) => this.#hasAll(t, BATTLE_FILES));
    const sheets = [MAP_FILES, [STANCE]].find((files) => this.#hasAll(appr, files));
    if (!template || !BATTLE_FILES.includes(file) || !sheets) return null;
    const read = (id, name) => readFileSync(path.join(this.dir, String(id), name));
    try {
      return buildBattleArt(read(template, file), sheets.map((name) => read(appr, name)));
    } catch {
      return null; // file hỏng hoặc khác định dạng thì coi như không có hình
    }
  }

  // ---- Linh thú: chỉ cần dáng đứng trong trận và hình trên bản đồ ----

  isPet = (appr) => this.pets.has(appr);
  /** Linh thú này có hình để đứng cạnh chủ trong trận không. */
  canShowPet = (appr) => this.#has(appr, STANCE) || Boolean(this.petFile(appr, STANCE));

  /** File hình thay cho file mà linh thú này thiếu: dựng từ hình khác của chính nó, không thì mượn của con cùng số đuôi. null nếu không có gì dùng được. */
  petFile(appr, file) {
    const key = `pet ${appr}/${file}`;
    if (!this.#built.has(key)) this.#built.set(key, this.#ownPetFile(appr, file) ?? (TWINS.has(appr) ? this.#twinFile(TWINS.get(appr), file) : null));
    return this.#built.get(key);
  }

  #twinFile = (twin, file) => (this.#has(twin, file) ? readFileSync(path.join(this.dir, String(twin), file)) : this.#ownPetFile(twin, file));

  #ownPetFile(appr, file) {
    if (file === STANCE) return this.battleFile(appr, file);
    const template = TEMPLATES.find((t) => this.#hasAll(t, MAP_FILES));
    if (!template || !MAP_FILES.includes(file) || !this.#has(appr, STANCE)) return null;
    const read = (id, name) => readFileSync(path.join(this.dir, String(id), name));
    try {
      return buildMapArt(read(template, file), read(appr, STANCE));
    } catch {
      return null;
    }
  }

  /**
   * Hoạt ảnh của chiêu này có khung trúng đòn không. Client đợi tới khung đó mới diễn đối thủ bị thương, nên chiêu có sát thương mà hoạt ảnh không
   * có thì trận đứng luôn. File không đọc được thì cứ coi là có, vì client tự có đoạn thay thế.
   */
  #lands(appr, file, action) {
    const key = `hit ${appr}/${file}`;
    if (!this.#known.has(key)) {
      let lands = true;
      try {
        const { tags } = parseSwf(readFileSync(path.join(this.dir, String(appr), file)));
        const id = symbolsOf(tags).get(`d${action}`);
        const clip = tags.find((t) => t.code === TAG.SPRITE && t.body.readUInt16LE(0) === id);
        lands = !clip || timelineOf(clip).labels.some((l) => l.name === HIT_LABEL);
      } catch { /* xem trên */ }
      this.#known.set(key, lands);
    }
    return this.#known.get(key);
  }

  /** Thiếu hoạt ảnh của kỹ năng, hoặc hoạt ảnh không có khung trúng đòn, thì dùng hoạt ảnh đánh thường, để trận đấu không bị treo. */
  withAction = (appr, skill) => {
    const action = String(skill.action).padStart(2, '0');
    const file = `d${action}.swf`;
    return this.#has(appr, file) && (!(skill.power > 0) || this.#lands(appr, file, action)) ? skill : { ...skill, action: ACTION_ATTACK };
  };
}
