/*
 * Thiên phú. Bảng dữ liệu chỉ có câu mô tả, không có số liệu tách riêng, nên:
 *  - những câu dạng "Né tránh +150 mỗi khi kỹ năng kích hoạt", "Máu +5%", "Cho toàn đội: Chính xác +2000" được đọc tự động;
 *  - những thiên phú có luật riêng nằm trong bảng SPECIAL.
 * Thiên phú ghi "chỉ trong PvP" không có tác dụng ở bản chơi một mình.
 *
 * Kết quả: { self, team }, mỗi bên là một túi thuộc tính mà Battle hiểu được.
 */
const STAT_WORDS = [
  [/^(tỷ lệ |tỉ lệ )?bạo kích/i, 'crit'],
  [/^(tỷ lệ )?(chống đỡ|chặn)/i, 'block'],
  [/^chính xác/i, 'hit'],
  [/^né tránh/i, 'dodge'],
  [/^kháng/i, 'toughness'],
  [/^(xuyên phá|xuyên thấu|phá kích)/i, 'pierce'],
  [/^tất sát/i, 'lethal'],
  [/^thể( thuật|\.)/i, 'body'],
  [/^nhẫn( thuật|\.)/i, 'ninjutsu'],
  [/^ảo( thuật|\.)/i, 'genjutsu'],
  [/^(thiên phú|tài năng|sát thương đặc biệt)/i, 'special'],
  [/^(máu|hp|sinh lực)/i, 'hp'],
  [/^chakra/i, 'chakra'],
];
const statOf = (text) => STAT_WORDS.find(([pattern]) => pattern.test(text))?.[1];

const PVP = /pvp/i;
const TEAM = /^cho (toàn đội|tất cả)|^tất cả thành viên/i;
const ON_SKILL = /^(.+?) \+(\d+) mỗi khi kỹ năng kích hoạt, tối đa (\d+)/i;
const PLAIN = /^([^+\d]+?)\s*\+\s*(\d+)(%?)/;

const plainText = (tips) => tips.replace(/<br ?\/?>/gi, '\n').replace(/<[^>]*>/g, '');

const REVIVE_BONUS = { reviveBonus: 0.5 };
const SPECIAL = {
  904: { team: { onSkill: [{ stat: 'specialDefense', per: 0.04, max: 0.4 }] } },
  1105: { team: { onSkill: [{ stat: 'crit', per: 650, max: 1950 }] } },
  1106: { self: { markDamage: 0.05, markMax: 3 } },
  1107: { team: { onSkill: [{ stat: 'hit', per: 300, max: 3000 }, { stat: 'dodge', per: 300, max: 3000 }] } },
  1108: { self: { regenHp: 0.05 } },
  1109: { self: { takeChakraOnKill: true, drainOnHit: 0.05 } },
  1110: { self: { surviveNormal: true, normalTaken: 0.5 } },
  1111: { self: { resetCooldown: 1 } },
  1112: { self: { randomStance: 0.15 } },
  1201: { self: { vsSchool: 1, vsSchoolBonus: 0.2 }, team: { toughness: 1000 } },
  1202: { self: { vsSchool: 0, vsSchoolBonus: 0.2 }, team: { block: 1000 } },
  1203: { self: { doubleStrike: 0.2 }, team: { pierce: 1000 } },
  1204: { self: { vsSchool: 0, vsSchoolBonus: 0.2 }, team: { lethal: 1000 } },
  1205: { self: { vsSchool: 2, vsSchoolBonus: 0.2 }, team: { hit: 1000 } },
  1206: { self: { regenHp: 0.08, regenHpCap: 30_000 } },
  1207: { self: { resetCooldown: Infinity, startChakra: 100 }, team: { regenChakra: 20 } },
  1212: { self: { damageTaken: -0.15 } },
  2001: { self: { defense1Rate: 0.3 } },
  2002: { self: { hpRate: 0.2, regenChakra: 15 } },
  2003: { self: { secondStrike: true } },
  2004: { self: { bleedHeals: true } },
  2006: { self: { reviveBonus: 0.3 } },
  2007: { self: { reflectControl: true } },
  2008: { self: { dodgePerLostTenth: 200 } },
  2009: { self: { ignoreDodge: 5 } },
  2010: { self: { sealPassives: 5 } },
  2011: { self: { ignoreDodge: 5, ignoreBlock: 5, sealPassives: 5 } },
  2012: { self: { damageTaken: -0.15, reflect: 0.15 } },
  2013: { self: { vsStunned: 1 } },
  2014: { self: { enemyNoHeal: 5 } },
  2015: { self: { bodyAtHighChakra: 85 } },
  2016: { self: { enemyNoChakra: 3, enemyWeak: 0.25, enemyWeakRounds: 3 } },
  2022: { self: { chakraShield: 0.2, chakraShieldMax: 0.25 } },
  2023: { self: { avoidNormal: true } },
  2024: { self: { sealArts: 4 } },
  2025: { self: { evadeAtChakra: 85, evadeChance: 0.15 } },
  2026: { self: { hpRate: 0.1, reviveBonus: 0.25 } },
  2027: { self: { firstCrit: true } },
  2028: { self: { bleedHeals: true } },
  2029: { self: { skillBurn: 0.01, skillBurnChakra: 30 } },
  2030: { self: { auraHp: 0.03, auraChakra: 5 } },
  2031: { self: { weakenChance: 0.3 } },
  2032: { self: { attackRate: 0.15, defenseRate: 0.15, chakraRate: 0.15 } },
  2033: { self: { hpRate: 0.25, regenLost: 0.25 } },
  2043: { self: { stealChakra: 0.25, chakraWard: 0.15 } },
  2057: { self: { chakraShield: 0.05, chakraShieldMax: 0.3 } },
  2061: { team: { defenseRate: 0.5, specialDefenseRate: 0.6 } },
  2063: { self: { auraHp: 0.03, reflect: 0.2 }, team: { attackRate: 0.2 } },
  2065: { self: { specialAttackRate: 0.5, hit: 3000 }, team: { regenChakra: 25 } },
  2067: { self: { toxicSkin: 0.06 } },
  2069: { self: { hpRate: 0.2, defenseRate: 0.2, cleanse: 0.3 }, team: { enemyNoHealRate: 0.5 } },
  2070: { self: { startChakra: 300 }, team: { hpRate: 0.2 } },
  2071: { self: { defenseRate: 0.5, blockRate: 0.5, reflect: 0.25, enemyNoChakra: 5, resistControl: 0.5 } },
  2072: { self: { regenPerChakra: 100 } },
  2073: { team: { attackRate: 0.1, defenseRate: 0.1, hpRate: 0.1 } },
  2074: { self: { regenHp: 0.07, sealArts: 3 } },
  2075: { self: { hpRate: 0.2, chakraRate: 0.2, reflectControl: true } },
  2076: { self: { lifesteal: 0.2 } },
  2077: { team: { startChakra: 200 } },
  2078: { self: { evadeForChakra: 20, evadeChance: 0.15 } },
  2079: { self: { avoidNormal: true } },
  ...Object.fromEntries([2034, 2035, 2036, 2037, 2038, 2039, 2040, 2041, 2042, 2045, 2046, 2047, 2048].map((id) => [id, { self: REVIVE_BONUS }])),
};

/** Cộng hai túi thuộc tính. */
function merge(into, extra) {
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (typeof value === 'number' && typeof into[key] === 'number') into[key] += value;
    else if (Array.isArray(value)) into[key] = [...(into[key] ?? []), ...value];
    else into[key] = value;
  }
  return into;
}

function parseText(tips) {
  const result = { self: {}, team: {} };
  let scope = result.self;
  for (let line of plainText(tips).split('\n').map((l) => l.trim())) {
    if (!line || PVP.test(line)) continue;
    if (TEAM.test(line)) {
      scope = result.team;
      line = line.slice(line.indexOf(':') + 1).trim();
    }
    const stacking = ON_SKILL.exec(line);
    if (stacking) {
      const stat = statOf(stacking[1]);
      // Câu tiếp theo trong mô tả luôn ghi là có hiệu lực cho cả đội.
      if (stat) merge(result.team, { onSkill: [{ stat, per: +stacking[2], max: +stacking[3] }] });
      continue;
    }
    for (const part of line.split(',')) {
      const [, word, amount, percent] = PLAIN.exec(part.trim()) ?? [];
      const stat = word && statOf(word);
      if (!stat) continue;
      if (percent) merge(scope, { [`${stat}Rate`]: amount / 100 });
      else merge(scope, { [stat === 'chakra' ? 'startChakra' : stat]: +amount });
    }
  }
  return result;
}

const cache = new WeakMap();
function traitOf(talent) {
  if (!cache.has(talent)) {
    const special = SPECIAL[talent.id];
    cache.set(talent, special ? { self: special.self ?? {}, team: special.team ?? {} } : parseText(talent.tips));
  }
  return cache.get(talent);
}

/** Gộp mọi thiên phú của một nhẫn giả. talents: Map mã -> bản ghi trong bảng dữ liệu. */
export function traitsOf(ids, talents) {
  const result = { self: {}, team: {} };
  for (const id of ids ?? []) {
    const talent = talents.get(id);
    if (!talent) continue;
    const { self, team } = traitOf(talent);
    merge(result.self, self);
    merge(result.team, team);
  }
  return result;
}

// ---- Bộ trang bị ----

/**
 * Đồ đỏ: mỗi món một luật riêng, theo mô tả của món đồ, của thiên phú và của dòng buff cùng mã. Mặc một món là có tác dụng.
 *   steals    hút máu, tính trên từng nhịp đánh: { chance, rate, cap }
 *   mends     đánh trúng thì có thể hồi một phần máu tối đa: { chance, rate }
 *   venoms    đánh trúng bằng kỹ năng thì lượt sau đối thủ mất một phần máu: { row: dòng buff để hiện icon, value }
 */
const WEAPONS = {
  // Bảy thanh đao của Làng Sương Mù
  9001: { steals: [{ chance: 0.25, rate: 0.2, cap: 100_000 }], regenNow: 0.05, regenNowCap: 40_000 }, // Kubikiribocho
  9002: { regenChakra: 10, siphon: true }, // Samehada: 25% hút 10% chakra, tối đa 75
  9003: { pierceAll: 0.35 }, // Nuibari: bỏ qua phòng thủ, không bỏ qua chống đỡ và né tránh
  9004: { ignoreGuard: true }, // Kabutowari: bỏ qua kỹ năng chặn và giảm sát thương
  9005: { dodgeOpening: true, lastStand: 0.05 }, // Shibuki: né đòn mở màn nếu chậm hơn; 5% sống sót với 1 máu
  9006: { extraStrike: 0.15 }, // Kiba: đánh thêm một lần
  9007: { surgeChance: 0.4, surgeRate: 0.25 }, // Hiramekarei: tăng công tuyệt kỹ, tính trên từng nhịp
  // Năm bảo cụ của Lục Đạo Tiên Nhân
  9011: { controlHit: 0.15 }, // Thất Tinh Kiếm
  9012: { attackRate: 0.15, specialAttackRate: 0.15 }, // Quạt Ba Tiêu
  9013: { steals: [{ rate: 0.1, cap: 10_000 }] }, // Hồ Lô Son
  9014: { cleanse: 0.25, venoms: [{ row: 9014, value: 0.05 }] }, // Sợi Chỉ Vàng
  9016: { reflect: 0.2, igniteChance: 0.25 }, // Bình Hổ Phách. Tỉ lệ đốt không ghi ở đâu cả: ƯỚC LƯỢNG
  // Đồ của ba linh thú
  9034: { venoms: [{ row: 9034, value: 0.02 }] }, // Manda
  9040: { skillDamage: 0.15 }, // Cóc
  9046: { critDamage: 0.15 }, // Katsuyu
  // Kiếm của Kage và bản sao
  10001: { steals: [{ rate: 0.25, cap: 25_000 }] },
  10002: { mends: [{ chance: 0.1, rate: 0.2 }] },
  10003: { chakraOnNormal: 30 },
  10004: { steals: [{ rate: 0.05 }] },
};
const SUIT_LINE = /^(\d+)[^:]*:\s*([^+\d]+?)\s*\+\s*([\d., ]+)/;
const SUIT_STATS = [
  [/^(máu|hp|sinh lực)/i, ['hp']],
  [/^chakra/i, ['chakra']],
  [/^tốc độ/i, ['speed']],
  [/kỹ năng/i, ['attack0', 'attack1', 'attack2']], // "tấn công kỹ năng" của bộ là công theo hệ phái
  [/^(tấn công|công)/i, ['specialAttack']],
];

/** Hiệu ứng của bộ, viết dạng "4 món: Chakra +20". Trả về số món cần mặc và túi thuộc tính. */
export function suitTrait({ id, tips }) {
  if (WEAPONS[id]) return { pieces: 1, traits: WEAPONS[id] };
  const [, pieces, word, amount] = SUIT_LINE.exec(plainText(tips).trim()) ?? [];
  const stats = SUIT_STATS.find(([pattern]) => pattern.test(word))?.[1] ?? [];
  const value = Number((amount ?? '').replace(/\D/g, ''));
  return { pieces: Number(pieces ?? 1), traits: Object.fromEntries(stats.map((s) => [s, value])) };
}

export const combine = (...bags) => bags.reduce(merge, {});
