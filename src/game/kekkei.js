import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { MAIN_FIGHTER_ID, levelExp } from './messages.js';

const FEATURE = 'kekkei';
const LIFE = 0; // kỹ năng chính, cộng máu; 1 đến 8 là kỹ năng phụ
const RESET_PRICE = 50; // client ghi sẵn giá này trong hộp xác nhận
const INT_MAX = 2 ** 31 - 1;

/*
 * Giá kinh nghiệm giữ đúng bảng của game. Giá bí kỹ thì tính cho mức thu nhập ở server gốc; client tự hiện giá theo bảng đó và tự so với số
 * đang có, nên ở đây đổi đơn vị: một bí kỹ của bản này bằng chừng này trong bảng Huyết kế. ƯỚC LƯỢNG.
 */
const ARCANA_UNIT = 100;

const RATE = 10_000;
/** Tác dụng của kỹ năng phụ. pvp: bảng ghi "chỉ trong PvP", ở bản này là các trận với bot. */
const EFFECTS = {
  1: { pvp: true, traits: ([v]) => ({ hpRate: v }) },
  2: { pvp: true, traits: ([v]) => ({ healRate: v }) },
  3: { pvp: true, traits: ([v]) => ({ passiveChance: v }) },
  4: { traits: ([v]) => ({ regenChakra: v }) },
  5: { traits: (chances, times) => ({ cooldownCut: { chances: chances.map((v) => v / 100), left: times } }) },
  6: { traits: ([v]) => ({ controlHit: v / RATE, resistControl: v / RATE }) },
  7: { traits: ([v]) => ({ silenceHit: v / RATE, resistSilence: v / RATE }) },
  8: { pvp: true, traits: ([v]) => ({ skillTaken: -v }) },
};
export const SKILL_COUNT = 1 + Object.keys(EFFECTS).length;
export const ALL_POINTS = 'all';

/**
 * Huyết kế giới hạn của từng nhẫn giả: trả kinh nghiệm và bí kỹ để lên cấp, mỗi cấp được một điểm để nâng kỹ năng.
 * Nhiều thiên phú chỉ bật khi huyết kế đủ cấp, xem talents.js. Mọi con số lấy từ bảng xuejijiexian của game.
 */
export class Kekkei {
  constructor(session) {
    Object.assign(this, { session, features: session.features, data: session.game.data.kekkei });
    this.state = this.features.get(FEATURE, {});
  }

  #save = () => this.features.set(FEATURE, this.state);
  /** Giữ theo gốc của nhẫn giả nên thăng cấp không mất. */
  #key = (id) => (id === MAIN_FIGHTER_ID ? id : this.session.game.recruitable.familyOf(id));
  #entry = (id) => this.state[this.#key(id)] ?? { level: 0, skills: Array(SKILL_COUNT).fill(0) };
  #has = (id) => id === MAIN_FIGHTER_ID || this.session.team.has(id);
  #pointsOf = ({ level, skills }) => level - skills.reduce((a, b) => a + b, 0);

  levelOf = (id) => this.#entry(id).level;
  /** Client ẩn nút ở cấp này, dù bảng còn một dòng nữa. */
  get maxLevel() {
    return this.data.levels.length - 2;
  }

  bonusOf(id) {
    const life = this.#entry(id).skills[LIFE];
    return life ? { hp: this.data.life[life - 1].hp } : {};
  }

  /** Các kỹ năng phụ có tác dụng trong trận này, pvp: trận với bot. */
  #inBattle(id, pvp) {
    return this.#entry(id).skills.flatMap((level, type) => {
      const effect = EFFECTS[type];
      return !level || !effect || (effect.pvp && !pvp) ? [] : [{ effect, ...this.data.skills.get(type)[level - 1] }];
    });
  }

  /** Trả về một mảng túi thuộc tính. */
  traitsOf = (id, pvp = false) => this.#inBattle(id, pvp).map(({ effect, values, times }) => effect.traits(values, times));
  /** Mã các dòng buff để hiện icon trong trận. */
  rowsOf = (id, pvp = false) => this.#inBattle(id, pvp).map(({ row }) => row);

  // ---- Gửi cho client ----

  #writeInfo(w, id) {
    const entry = this.#entry(id);
    const { arcana, exp } = this.session.character;
    return w.ints(id, entry.level, this.#pointsOf(entry), Math.min(INT_MAX, arcana * ARCANA_UNIT)).str(exp);
  }

  #writeSkills = (w, id) => w.int(id).list([...this.#entry(id).skills.entries()], (_, [type, level]) => w.ints(type, level));
  get #everyone() {
    return [MAIN_FIGHTER_ID, ...this.session.team.owned];
  }

  /** Cấp huyết kế của cả đội. Client cần có ngay từ lúc vào game để ghi đúng thiên phú nào đang bật. */
  send() {
    const w = new BinaryWriter();
    this.session.send([S2C.KEKKEI_INFO, w.list(this.#everyone, (_, id) => this.#writeInfo(w, id)).end()]);
  }

  /** Kỹ năng phải tới trước, nếu không client vẽ sẵn một khung chú thích ở góc màn hình. */
  open() {
    this.#sendSkills(this.#everyone);
    this.send();
  }

  #sendSkills(ids) {
    const w = new BinaryWriter();
    this.session.send([S2C.KEKKEI_SKILLS, w.list(ids, (_, id) => this.#writeSkills(w, id)).end()]);
  }

  /** Bảng của client đọc số điểm trước rồi mới tới kỹ năng. Gói kỹ năng làm hiện khung chú thích nên chỉ gửi khi kỹ năng đổi. */
  #changed(id, entry) {
    const { skills } = this.#entry(id);
    this.state[this.#key(id)] = entry;
    this.#save();
    this.session.send([S2C.KEKKEI_LEVEL, this.#writeInfo(new BinaryWriter(), id).end()]);
    if (skills.some((level, type) => level !== entry.skills[type])) this.#sendSkills([id]);
    this.session.team.sendMember(id);
  }

  // ---- Nâng cấp ----

  levelUp({ id }) {
    const { session } = this;
    const { character } = session;
    const entry = this.#entry(id);
    const next = this.data.levels[entry.level + 1];
    if (!this.#has(id) || entry.level >= this.maxLevel || character.level < next.heroLevel) return;
    if (character.exp < next.exp || !session.team.pay({ arcana: Math.ceil(next.arcana / ARCANA_UNIT), exp: next.exp })) return;
    session.send(levelExp(character));
    this.#changed(id, { ...entry, level: entry.level + 1 });
    session.talents?.check();
  }

  /** Mức kế tiếp của một kỹ năng, undefined nếu đã tối đa hoặc chưa đủ điều kiện. */
  #nextSkill({ level, skills }, type) {
    const next = type === LIFE ? this.data.life[skills[LIFE]] : this.data.skills.get(type)?.[skills[type]];
    return next && next.need <= (type === LIFE ? level : skills[LIFE]) ? next : undefined;
  }

  skillUp({ fightid: id, type }) {
    const entry = this.#entry(id);
    if (!this.#has(id) || this.#pointsOf(entry) <= 0 || !this.#nextSkill(entry, type)) return;
    this.#changed(id, { ...entry, skills: entry.skills.with(type, entry.skills[type] + 1) });
  }

  reset({ fightid: id }) {
    const entry = this.#entry(id);
    if (!this.#has(id) || !entry.skills.some(Boolean) || !this.session.team.pay({ gold: RESET_PRICE })) return;
    this.#changed(id, { ...entry, skills: entry.skills.map(() => 0) });
  }

  /** Hai người đổi huyết kế cho nhau. */
  swap(a, b) {
    const [first, second] = [this.#entry(a), this.#entry(b)];
    if (!first.level && !second.level) return;
    this.#changed(a, second);
    this.#changed(b, first);
    this.session.talents?.check();
  }

  // ---- Dành cho trang quản lý ----

  describe = (id) => this.#entry(id);

  /** Chia điểm cho các kỹ năng tới mức mong muốn, kỹ năng chính trước. Vượt số điểm hay chưa đủ điều kiện thì dừng ở mức cao nhất được phép. */
  #spread(level, wanted) {
    const entry = { level, skills: Array(SKILL_COUNT).fill(0) };
    for (let left = level, moved = true; left > 0 && moved;) {
      moved = false;
      for (let type = LIFE; type < SKILL_COUNT && left > 0; type += 1) {
        if (entry.skills[type] >= wanted[type] || !this.#nextSkill(entry, type)) continue;
        entry.skills[type] += 1;
        left -= 1;
        moved = true;
      }
    }
    return entry;
  }

  /** skills: cấp từng kỹ năng; ALL_POINTS là dùng hết điểm; bỏ trống là giữ như cũ. */
  put(ids, { level, skills }) {
    for (const id of ids) {
      const old = this.#entry(id);
      const wanted = skills === ALL_POINTS ? Array(SKILL_COUNT).fill(Infinity) : skills ?? old.skills;
      this.state[this.#key(id)] = this.#spread(Math.min(this.maxLevel, level ?? old.level), wanted);
    }
    this.#save();
  }
}
