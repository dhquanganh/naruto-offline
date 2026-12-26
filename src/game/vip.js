/** Mã đặc quyền trong bảng vip.xml. Giá trị theo từng cấp VIP từ 0 tới 12. */
export const PERK = {
  EXP: 0, AUTO_QTE: 1, BATTLE_EXP: 2, QUEST_EXP: 3, SKIP_BATTLE: 4, FORTUNE_CAT: 5, BUY_VIGOUR: 6, GESTURE_FREE: 7, STRENGTHEN_RATE: 8,
  STRENGTHEN_CRIT: 9, WANTED: 10, CAMPAIGN_HP: 18, CAMPAIGN_CARD: 19, GESTURE_ROUNDS: 20, ESCORTS: 25, FAST_SWEEP: 26, PET_TRAIN: 27, FAST_GESTURE: 28,
  FAST_FORGE: 31, ELITE_RESETS: 32, AUTO_GUILD: 34, CHEER: 35, CAMPAIGN_RESETS: 36, SLOT: 37, ARENA_HP: 38, ARENA_FAME: 39, TOWER_HP: 40, TOWER_RESETS: 41,
  TOWER_AUTO: 42, PERFECT_INHERIT: 43, FAST_GEM: 44, FUSE_RATE: 45,
};
export const MAX_VIP = 12;

/** Cấp VIP từ kinh nghiệm VIP tích lũy. perks: Map mã đặc quyền -> giá trị theo cấp. */
export function vipOf(exp, perks) {
  const steps = perks.get(PERK.EXP) ?? [];
  let level = 0;
  let left = exp;
  while (level < MAX_VIP && steps[level] && left >= steps[level]) {
    left -= steps[level];
    level += 1;
  }
  return { level, exp: left, next: steps[level] ?? 0, perk: (type) => perks.get(type)?.[level] ?? 0 };
}
