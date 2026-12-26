/*
 * Thiên phú. Bảng dữ liệu chỉ có câu mô tả, không có số liệu tách riêng, nên:
 *  - những câu dạng "Né tránh +150 mỗi khi kỹ năng kích hoạt", "Máu +5%", "Cho toàn đội: Chính xác +2000" được đọc tự động;
 *  - những thiên phú có luật riêng nằm trong bảng SPECIAL.
 * Phần ghi "chỉ trong PvP" có tác dụng ở các trận với bot và người chơi khác (đấu trường, cướp mỏ, hộ tống...), không có ở ải và boss.
 * Bản dịch hay lẫn tên chỉ số. Chỗ nào mô tả khác với mã chức năng của dòng buff cùng icon thì theo mã đó, xem buffs.js.
 *
 * Kết quả: { self, team }, mỗi bên là một túi thuộc tính mà Battle hiểu được.
 */
const STAT_WORDS = [
  [/^kháng khống chế/i, 'resistControl'],
  [/^(tỷ lệ |tỉ lệ )khống chế/i, 'controlHit'],
  [/^tấn công kỹ năng/i, 'specialAttack'],
  [/^phòng thủ (kỹ năng|đặc biệt)/i, 'specialDefense'],
  [/^(tỷ lệ |tỉ lệ )?bạo kích/i, 'crit'],
  [/^(tỷ lệ )?(chống đỡ|chặn)/i, 'block'],
  [/^chính xác/i, 'hit'],
  [/^né tránh/i, 'dodge'],
  [/^(kháng|dẻo dai)/i, 'toughness'],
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
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const ON_SKILL = new RegExp(`^(.+?)\\s*\\+\\s*${NUMBER}(%?) mỗi khi kỹ năng (?:được )?kích hoạt[,;] tối đa \\+?${NUMBER}`, 'i');
const numberOf = (text) => Number(text.replace(',', '.'));
const PLAIN = /^([^+\d]+?)\s*\+\s*(\d+)(%?)/;

const plainText = (tips) => tips.replace(/<br ?\/?>/gi, '\n').replace(/<[^>]*>/g, '');

const REVIVE_BONUS = { reviveBonus: 0.5 };
// attackPerRound: mỗi hiệp trôi qua thì người đang đứng trên sân tăng chừng này công, không giới hạn. Gục thì mất hết, người vào sau tính lại từ đầu.
/** "Tất cả chỉ số trong chiến đấu +10%, không ảnh hưởng tốc độ". */
const ALL_STATS = Object.fromEntries(['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'crit', 'toughness', 'hit', 'dodge', 'block', 'pierce', 'lethal'].map((key) => [`${key}Rate`, 0.1]));
const SPECIAL = {
  1105: { team: { onSkill: [{ stat: 'crit', per: 650, max: 1950 }] } },
  1106: { self: { markDamage: 0.05, markMax: 3 } },
  1107: { team: { onSkill: [{ stat: 'hit', per: 300, max: 3000 }, { stat: 'dodge', per: 300, max: 3000 }] } },
  1108: { self: { regenHp: 0.05 } },
  1109: { self: { takeChakraOnKill: true, drainOnHit: 0.05 } },
  1110: { self: { surviveNormal: true, normalTaken: 0.5 } },
  1111: { self: { resetCooldown: 1 } },
  1112: { self: { randomStance: 0.15, stanceRounds: 3 } },
  1201: { self: { vsSchool: 1, vsSchoolBonus: 0.2 }, team: { toughness: 1000 } },
  1202: { self: { vsSchool: 0, vsSchoolBonus: 0.2 }, team: { block: 1000 } },
  1203: { self: { doubleStrike: 0.2 }, team: { pierce: 1000 } },
  1204: { self: { vsSchool: 0, vsSchoolBonus: 0.2 }, team: { lethal: 1000 } },
  1205: { self: { vsSchool: 2, vsSchoolBonus: 0.2 }, team: { hit: 1000 } },
  1206: { self: { regenHp: 0.08, regenHpCap: 30_000 }, team: { izanagiChance: 0.1, rebirthChance: 0.1 } },
  1207: { self: { resetCooldown: Infinity, startChakra: 100 }, team: { regenChakra: 20 } },
  1211: { pvp: { self: { auraHp: 0.05, lethal: 5000 } } }, // bạo kích gốc gấp rưỡi, thêm 50% tất sát là gấp đôi
  1212: { self: { damageTaken: -0.15 } },
  1213: { pvp: { self: { enemyNoHealRate: 0.5, witherAttack: 0.05, witherMax: 3 } } },
  2001: { self: { defense1Rate: 0.3, izanagiChance: 0.25 } },
  2002: { self: { hpRate: 0.2, regenChakra: 15 } },
  2003: { self: { secondStrike: true } },
  2004: { self: { bleedHeals: true } },
  2005: { self: { fatalShields: 2, fatalShieldChakra: 50 } }, // câu dịch tối nghĩa: "tiêu hết chakra để đỡ một đòn chí mạng, đòn đó không mất máu; dưới 50 chakra thì thôi; tối đa hai lần mỗi trận"
  2006: { self: { reviveBonus: 0.3, reviveReset: true } },
  2007: { self: { reflectControl: true } },
  2008: { self: { dodgePerLostTenth: 200 } },
  2009: { self: { ignoreDodge: 5 } },
  2010: { self: { sealPassives: 5 } },
  2011: { self: { ignoreDodge: 5, ignoreBlock: 5, sealPassives: 5 } },
  2012: { self: { damageTaken: -0.15, reflect: 0.15 / 0.85 } }, // phản lại đúng phần sát thương đã giảm
  2013: { self: { vsStunned: 1 } },
  2014: { self: { enemyNoHeal: 5 } },
  2015: { self: { bodyAtHighChakra: 85 } },
  2016: { self: { enemyNoChakra: 3, enemyWeak: 0.25, enemyWeakRounds: 3 } },
  2017: { pvp: { self: { evadeAll: 3 } } },
  2018: { pvp: { self: { critEvery: 2 } } },
  2019: { pvp: { self: { dodgeEvery: 2 } } },
  2020: { pvp: { self: { blockEvery: 2 } } },
  2022: { self: { chakraShield: 0.2, chakraShieldMax: 0.25 } },
  2023: { self: { avoidNormal: true } },
  2024: { self: { sealArts: 4 } },
  2025: { self: { evadeAtChakra: 85, evadeChance: 0.15 } },
  2026: { self: { hpRate: 0.1, reviveBonus: 0.25, rebirthBonus: 0.25 } },
  2027: { self: { firstCrit: true } },
  2028: { self: { bleedHeals: true } },
  2029: { self: { skillBurn: 0.01, skillBurnChakra: 30 } }, // cứ 30 chakra đối thủ tiêu cho kỹ năng thì mất 1% máu
  2030: { self: { auraHp: 0.03, auraChakra: 5 } },
  2031: { self: { weakenChance: 0.3 } },
  2032: { self: { attackRate: 0.15, defenseRate: 0.15, chakraRate: 0.15 } },
  2033: { self: { hpRate: 0.25, regenLost: 0.25 } },
  2043: { self: { stealChakra: 0.25, chakraWard: 0.15 } },
  2044: { pvp: { self: { sealChance: 0.15 } } },
  2057: { self: { chakraShield: 0.05, chakraShieldMax: 0.3, chakraShieldFrom: 5, sureBlock: 4 } },
  2060: { self: { startChakra: 300 }, team: { toughness: 2000 } }, // mô tả ghi "Chống đỡ", dòng buff là dẻo dai
  2061: { team: { defenseRate: 0.5, specialDefenseRate: 0.6 } },
  2063: { self: { auraHp: 0.03, reflect: 0.2 }, team: { attackRate: 0.2 } },
  2065: { self: { specialAttackRate: 0.5, hit: 3000 }, team: { regenChakra: 25, toughness: 5000 } }, // "tỷ lệ nhận bạo kích -50%"
  2067: { self: { toxicSkin: 0.06, toxicCurse: 0.5 }, team: { bleedHeals: true } },
  2069: { self: { hpRate: 0.2, defenseRate: 0.2, cleanse: 0.3 }, team: { enemyNoHealRate: 0.5 }, pvp: { self: { lethal: 5000 } } },
  2070: { self: { startChakra: 300 }, team: { hpRate: 0.2 } },
  2071: { self: { defenseRate: 0.5, block: 5000, reflect: 0.25, enemyNoChakra: 5, resistControl: 0.5, resistSilence: 0.5, resistBleed: 0.5 } },
  2072: { self: { regenPerChakra: 100 }, pvp: { self: { thorns: 0.05 } } },
  2073: { team: { ...ALL_STATS, attackPerRound: 0.01 }, pvp: { self: { resetOdds: 0.5 } } },
  2074: { self: { regenHp: 0.07, sealArts: 3 } },
  2075: { self: { hpRate: 0.2, chakraRate: 0.2, reflectControl: true } },
  2076: { self: { lifesteal: 0.2 }, pvp: { self: { surviveNormal: true } } },
  2077: { team: { startChakra: 200 }, pvp: { self: { attackPerChakra: 0.002, attackPerChakraMax: 1 } } },
  2078: { self: { evadeForChakra: 20, evadeChance: 0.15 } },
  2079: { self: { avoidNormal: true, bodyDouble: true } },
  ...Object.fromEntries([2034, 2035, 2036, 2037, 2038, 2039, 2040, 2041, 2042, 2045, 2046, 2047, 2048].map((id) => [id, { self: REVIVE_BONUS }])),
};

/** Mỗi lớp giảm sát thương chỉ giảm phần còn lại sau lớp trước: sáu viên ngọc giảm 23% còn chịu 21%, chứ không cộng thành 138%. */
const LAYERED = new Set(['damageTaken', 'skillTaken']);

/** Cộng hai túi thuộc tính. */
function merge(into, extra) {
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (LAYERED.has(key)) into[key] = (1 + (into[key] ?? 0)) * (1 + value) - 1;
    else if (typeof value === 'number' && typeof into[key] === 'number') into[key] += value;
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
      const unit = stacking[3] ? 100 : 1;
      // Câu tiếp theo trong mô tả luôn ghi là có hiệu lực cho cả đội.
      if (stat) merge(result.team, { onSkill: [{ stat, per: numberOf(stacking[2]) / unit, max: numberOf(stacking[4]) / unit }] });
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
    cache.set(talent, special ? { self: special.self ?? {}, team: special.team ?? {}, pvp: special.pvp } : parseText(talent.tips));
  }
  return cache.get(talent);
}

/** Gộp mọi thiên phú của một nhẫn giả. talents: Map mã -> bản ghi trong bảng dữ liệu; pvp: trận với bot hay người chơi khác. */
export function traitsOf(ids, talents, pvp = false) {
  const result = { self: {}, team: {} };
  for (const id of ids ?? []) {
    const talent = talents.get(id);
    if (!talent) continue;
    const { self, team, pvp: only } = traitOf(talent);
    for (const bag of [{ self, team }, ...(pvp && only ? [only] : [])]) {
      merge(result.self, bag.self);
      merge(result.team, bag.team);
    }
  }
  return result;
}

// ---- Bộ trang bị ----

/**
 * Đồ đỏ: mỗi món một luật riêng, theo mô tả của món đồ, của thiên phú và của dòng buff cùng mã. Mặc một món là có tác dụng.
 *   steals    hút máu, tính trên từng nhịp đánh: { chance, rate, cap }
 *   mends     đánh trúng thì có thể hồi một phần máu tối đa: { chance, rate }
 *   venoms    đánh trúng bằng kỹ năng thì lượt sau đối thủ mất một phần máu: { row: dòng buff để hiện icon, value }. everywhere: có tác dụng ở mọi trận, không chỉ PvP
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
  9034: { venoms: [{ row: 9034, value: 0.03, everywhere: true }] }, // Manda: game gốc là 2%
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
