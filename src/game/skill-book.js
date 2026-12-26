/*
 * Kỹ năng và cấm thuật của người chơi. Theo đúng game gốc, nâng "kỹ năng số N" là nâng cho mọi đồng đội.
 * Mỗi cấp có 7 điểm thuộc tính, mở đủ rồi mới lên cấp. Trả bằng bí kỹ (arcana).
 * Bảng dữ liệu không có giá và lượng thuộc tính (chỉ server gốc có), nên các con số ở đây do bản offline tự đặt.
 */
const NODES = 7;
const FULL = 8; // client hiểu 8 là đã đạt cấp cao nhất

// [mã thuộc tính theo client, chỉ số được cộng, lượng mỗi cấp]
const HP = [3, ['hp'], 45];
const ATTACK = [45, ['attack0', 'attack1', 'attack2'], 11];
const DEFENSE = [47, ['defense0', 'defense1', 'defense2'], 8];
const SPECIAL_ATTACK = [13, ['specialAttack'], 7];
const SPECIAL_DEFENSE = [21, ['specialDefense'], 6];
const nodes = (id, stat) => [HP, ATTACK, DEFENSE, [id, [stat], 12], SPECIAL_ATTACK, SPECIAL_DEFENSE, HP];

const KINDS = {
  skill: {
    maxLevel: 10,
    openLevels: [1, 1, 5, 10], // cấp nhân vật để mở ô
    startLevels: [1, 1, 0, 0], // hai kỹ năng đầu dùng được ngay
    nodes: [nodes(31, 'hit'), nodes(23, 'crit'), nodes(33, 'block'), nodes(29, 'dodge')],
    price: 1,
    pictures: [1, 2, 3, 4], // hình của các điểm đã mở, trong ui/dialog/skill
  },
  art: {
    maxLevel: 9,
    openLevels: [15, 20, 25, 30, 35, 40],
    startLevels: [0, 0, 0, 0, 0, 0],
    nodes: [nodes(25, 'toughness'), nodes(35, 'pierce'), nodes(27, 'lethal'), nodes(25, 'toughness'), nodes(35, 'pierce'), nodes(27, 'lethal')],
    price: 3,
    pictures: [7, 8, 9, 7, 8, 9],
  },
};
/** Cấp thấp nhất và cao nhất của từng kỹ năng và cấm thuật. */
export const SKILL_LIMITS = Object.fromEntries(Object.entries(KINDS).map(([kind, k]) => [kind, k.startLevels.map((min) => ({ min, max: k.maxLevel }))]));
const ART_FAMILIES = [200_001, 200_101, 200_201, 200_301, 200_401, 200_501];
export const ART_SLOT_LEVELS = [15, 25]; // cấp nhân vật để mở hai ô đầu mang cấm thuật vào trận
const LOCKED_SLOT = ART_SLOT_LEVELS.length; // ô thứ ba mở bằng Cuộn Phong ấn Kinjutsu
export const UNLOCKED = 'artSlot';
export const ART_SCROLL = 250_019;

export class SkillBook {
  /** features: nơi nhớ ô cấm thuật thứ ba đã mở chưa. */
  constructor(character, store, features = null) {
    Object.assign(this, { character, store, features });
    this.entries = {};
    for (const [kind, { startLevels }] of Object.entries(KINDS)) {
      this.entries[kind] = startLevels.map((level, slot) => ({ kind, slot, level, nodes: 0, equipped: -1 }));
    }
    for (const { kind, slot, ...saved } of store.listSkills(character.id)) Object.assign(this.entries[kind][slot], saved);
  }

  #opened = ({ kind, slot }) => this.character.level >= KINDS[kind].openLevels[slot];
  #isFull = ({ kind, level }) => level >= KINDS[kind].maxLevel;

  nodeCost = ({ kind, slot, level }) => Math.round(4 * (level + 1) ** 1.4 * (1 + slot * 0.25) * KINDS[kind].price);
  upgradeCost = (entry) => this.nodeCost(entry) * 5;
  /** Cấp nhân vật cần có để lên cấp kỹ năng kế tiếp. */
  requiredLevel = ({ kind, slot, level }) => Math.max(KINDS[kind].openLevels[slot], level * 5);

  /** Có kỹ năng nào đã lên cấp cao nhất chưa. */
  get hasTopSkill() {
    return this.entries.skill.some(this.#isFull);
  }

  /** Cấp của bốn ô kỹ năng, dùng chung cho cả đội. */
  get levels() {
    return this.entries.skill.map((e) => e.level);
  }

  /** Mở thêm một điểm. Trả về giá phải trả, hoặc null nếu không mở được. */
  nextNode(kind, slot, node) {
    const entry = this.entries[kind][slot];
    if (!entry || !this.#opened(entry) || this.#isFull(entry) || entry.nodes >= NODES || node !== entry.nodes + 1) return null;
    return { cost: this.nodeCost(entry), apply: () => this.#save(entry, { nodes: entry.nodes + 1 }) };
  }

  nextLevel(kind, slot) {
    const entry = this.entries[kind][slot];
    if (!entry || !this.#opened(entry) || this.#isFull(entry) || entry.nodes < NODES) return null;
    if (this.character.level < this.requiredLevel(entry)) return null;
    return { cost: this.upgradeCost(entry), apply: () => this.#save(entry, { level: entry.level + 1, nodes: 0 }) };
  }

  #save(entry, changes) {
    Object.assign(entry, changes);
    this.store.saveSkill(this.character.id, entry);
  }

  /** Đặt thẳng cấp của một kỹ năng, dùng cho trang quản lý. */
  setLevel(kind, slot, level) {
    const entry = this.entries[kind][slot];
    const { min, max } = SKILL_LIMITS[kind][slot];
    const wanted = Math.min(max, Math.max(min, level));
    if (wanted !== entry.level) this.#save(entry, { level: wanted, nodes: 0, ...(wanted === 0 && { equipped: -1 }) });
  }

  // ---- Cấm thuật ----

  artId = ({ slot, level }) => ART_FAMILIES[slot] + Math.max(0, level - 1);

  get #levelSlots() { return ART_SLOT_LEVELS.filter((level) => this.character.level >= level).length; }
  /** Ô này từng tự mở ở cấp 40, nên ai đang đặt cấm thuật ở đó thì coi như đã mở. */
  get hasExtraSlot() { return this.canOpenSlot && (this.features?.get(UNLOCKED, false) === true || this.entries.art.some((e) => e.equipped === LOCKED_SLOT)); }
  /** Phải mở hai ô đầu trước. */
  get canOpenSlot() { return this.#levelSlots === ART_SLOT_LEVELS.length; }
  /** Trả về false nếu ô thứ ba chưa tới lúc mở hoặc đã mở rồi. */
  openSlot() {
    if (!this.canOpenSlot || this.hasExtraSlot || !this.features) return false;
    this.features.set(UNLOCKED, true);
    return true;
  }

  /** Mã cấm thuật ở từng ô mang vào trận, 0 là trống. */
  get equippedArts() {
    return Array.from({ length: this.#levelSlots + Number(this.hasExtraSlot) }, (_, i) => {
      const entry = this.entries.art.find((e) => e.equipped === i && e.level > 0);
      return entry ? this.artId(entry) : 0;
    });
  }

  /** slot: ô mang vào trận; index: cấm thuật thứ mấy, đếm từ 1, 0 là bỏ trống ô. */
  equipArt(slot, index) {
    if (!(slot >= 0 && slot < this.equippedArts.length)) return false;
    const chosen = this.entries.art[index - 1];
    if (index !== 0 && !(chosen?.level > 0)) return false;
    for (const e of this.entries.art) if (e.equipped === slot && e !== chosen) this.#save(e, { equipped: -1 });
    if (chosen) this.#save(chosen, { equipped: slot });
    return true;
  }

  // ---- Chỉ số và dữ liệu cho bảng Kỹ năng ----

  #nodeAmount = ([, , perLevel], level) => perLevel * (level + 1);

  /** Tổng chỉ số cộng thêm từ mọi điểm đã mở, tính cho từng người trong đội. */
  get bonus() {
    const total = {};
    for (const entry of [...this.entries.skill, ...this.entries.art]) {
      const { nodes: list, startLevels } = KINDS[entry.kind];
      for (let level = startLevels[entry.slot]; level <= entry.level; level += 1) {
        const open = level < entry.level ? NODES : entry.nodes;
        for (const node of list[entry.slot].slice(0, open)) {
          for (const stat of node[1]) total[stat] = (total[stat] ?? 0) + this.#nodeAmount(node, level);
        }
      }
    }
    return total;
  }

  /** skillId(entry, level): mã kỹ năng để client hiện tên và mô tả. */
  describe(kind, skillId) {
    return this.entries[kind].map((entry) => {
      const { level } = entry;
      const { openLevels, nodes: list, maxLevel, pictures } = KINDS[kind];
      // Client chỉ đọc phần tử ứng với cấp hiện tại.
      const sp = Array(maxLevel + 1).fill(null);
      sp[level] = { level, icon: pictures[entry.slot], ep: list[entry.slot].map((node) => ({ type: node[0], count: this.#nodeAmount(node, level) })) };
      return {
        skillid: skillId(entry, Math.max(1, level)),
        nextSkillId: skillId(entry, Math.min(maxLevel, level + 1)),
        opened: this.#opened(entry),
        openLevel: openLevels[entry.slot],
        skill: {
          level,
          sl: this.#isFull(entry) ? FULL : entry.nodes,
          uepc: this.nodeCost(entry),
          usc: this.upgradeCost(entry),
          ul: this.requiredLevel(entry),
          sp,
        },
      };
    });
  }
}
