/*
 * Ý nghĩa cột "chức năng" của bảng Buff. Giá trị của buff từ 1 trở xuống là phần trăm, trên 1 là số cộng thẳng.
 */
const ATTACKS = ['attack0', 'attack1', 'attack2']; // thể thuật, nhẫn thuật, ảo thuật
const DEFENSES = ['defense0', 'defense1', 'defense2'];

const pair = (func, stats) => [
  [func, { stats, sign: 1 }],
  [func + 1, { stats, sign: -1 }],
];

/** Các buff chỉ thay đổi chỉ số. Mã lẻ là tăng, mã chẵn kế tiếp là giảm. */
export const STAT_FUNCS = new Map([
  ...pair(1, ['speed']),
  ...pair(7, ['attack0']),
  ...pair(9, ['attack1']),
  ...pair(11, ['attack2']),
  ...pair(13, ['specialAttack']),
  ...pair(15, ['defense0']),
  ...pair(17, ['defense1']),
  ...pair(19, ['defense2']),
  ...pair(21, ['specialDefense']),
  ...pair(23, ['crit']),
  ...pair(25, ['toughness']),
  ...pair(27, ['lethal']),
  ...pair(29, ['dodge']),
  ...pair(31, ['hit']),
  ...pair(33, ['block']),
  ...pair(35, ['pierce']),
  ...pair(45, ATTACKS),
  ...pair(47, DEFENSES),
]);

export const FUNC = {
  CHAKRA_REGEN: 5,
  CHAKRA_DRAIN: 6,
  LESS_HEALING: 1002,
  MORE_DAMAGE_TAKEN: 1003,
  RESIST_CONTROL: 1103,
  RESIST_SILENCE: 1107,
  RESIST_BLEED: 1123,
  STUN: 10001,
  HEAL_OVER_TIME: 10002,
  DAMAGE_OVER_TIME: 10003,
  SILENCE: 10100,
  REFLECT: 10101,
  LESS_DAMAGE_TAKEN: 10102,
  REVIVE: 10103,
  ABSORB: 10104, // có tỉ lệ biến sát thương nhận vào thành máu
};

/** Hai buff không có mã chức năng, nhận ra bằng mã buff. */
export const SAMEHADA = 3;
export const SEAL_ARTS = 104;

/** Kháng nào chống loại buff nào. */
export const RESISTED_BY = new Map([
  [FUNC.STUN, FUNC.RESIST_CONTROL],
  [FUNC.SILENCE, FUNC.RESIST_SILENCE],
  [FUNC.DAMAGE_OVER_TIME, FUNC.RESIST_BLEED],
]);

/** Kỹ năng "bỏ qua né tránh, chặn, phòng thủ..." ghi mã chức năng của chỉ số bị bỏ qua. */
export const ignoredStats = (func) => STAT_FUNCS.get(func)?.stats ?? [];

export const applyRate = (amount, value) => (Math.abs(value) <= 1 ? amount * value : value);
