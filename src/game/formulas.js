import { BOSS_TUNING } from './data/boss.js';

/*
 * ƯỚC LƯỢNG: công thức gốc chỉ có trên server của nhà phát hành. Các số ở đây được chọn để
 * nhân vật cấp 1 ngang sức với quái đầu game trong bảng dữ liệu. Muốn chỉnh độ khó thì sửa ở đây.
 */
export const MAX_LEVEL = 120;
/**
 * Kinh nghiệm để lên cấp kế tiếp. Cấp 30 cần 2,3 triệu, cấp 60 cần 53 triệu, cấp 100 cần 1,2 tỷ, cấp 119 cần 4,2 tỷ.
 * Mốc lấy từ các món ăn kinh nghiệm của game (Đu đủ cấp 40 cho 2 triệu, Bánh gạo cấp 60 cho 8 triệu, ... Cuộn cấp 110 cho 200 triệu, xem usables.js):
 * mỗi món bằng chừng một phần mười tới một phần tư cấp.
 */
export const expToNext = (level) => Math.round(90 * level ** 2.6 * 1.045 ** level + 150);
/**
 * Một suất kinh nghiệm, thước đo chung cho mọi nguồn: một trận bằng 1/7 suất, qua ải lần đầu bằng 1/10 suất... Lúc đầu một suất gần bằng một
 * cấp, rồi teo dần: cấp 10 phải 5 suất mới lên cấp, cấp 60 là 22 suất, cấp 100 là 37 suất.
 */
export const expUnit = (level) => (expToNext(level) * 7) / (7 + 2.5 * level);

const growth = (level) => 1 + 0.12 * (level - 1);
const HERO_HP = 17_500; // hệ số máu của nhân vật chính hệ thể thuật, dùng làm mốc

/**
 * Chỉ số cuối của một nhẫn giả. bonus: chỉ số cộng thêm từ điểm kỹ năng và trang bị (skill-book.js, equipment.js);
 * traits: thiên phú của chính người đó (xem battle/traits.js).
 */
export function ninjaStats(ninja, level, bonus = {}, traits = {}) {
  const grow = growth(level);
  const add = (key) => bonus[key] ?? 0;
  const rate = (key) => 1 + (traits[`${key}Rate`] ?? 0);
  // Dưới mốc thì máu giảm chậm hơn hệ số, để đồng đội hạng thấp vẫn trụ được vài đòn.
  const vitality = ninja.hp / HERO_HP;
  const hp = 3325 * grow * (vitality < 1 ? vitality ** 0.55 : vitality);
  const rating = (key) => (ninja.rates[key] + add(key)) * rate(key);
  const schools = ['body', 'ninjutsu', 'genjutsu'].map(rating);
  const talent = rating('special');
  return {
    hp: Math.round((hp + add('hp')) * rate('hp')),
    attack: schools.map((v, i) => Math.round(((v / 265) * 1050 * grow + add(`attack${i}`)) * rate('attack'))),
    defense: schools.map((v, i) => Math.round(((v / 265) * 620 * grow + add(`defense${i}`)) * rate('defense') * rate(`defense${i}`))),
    specialAttack: Math.round(((talent / 269) * 380 * grow + add('specialAttack')) * rate('specialAttack')),
    specialDefense: Math.round(((talent / 269) * 240 * grow + add('specialDefense')) * rate('specialDefense')),
    speed: Math.round((ninja.speed + add('speed')) * rate('speed')),
    chakra: Math.round((ninja.chakra + add('chakra')) * rate('chakra')) + (traits.startChakra ?? 0),
    ...Object.fromEntries(
      ['crit', 'toughness', 'hit', 'dodge', 'block', 'pierce', 'lethal'].map((key) => [
        key,
        Math.round((ninja[key] + add(key) + (traits[key] ?? 0)) * rate(key)),
      ]),
    ),
  };
}

export const battleScore = (stats) =>
  Math.round(stats.hp / 5 + Math.max(...stats.attack) + Math.max(...stats.defense) + stats.specialAttack + stats.specialDefense);

/**
 * Đối thủ ở bãi luyện tập: giữ hình và kỹ năng của nhẫn giả, còn sức theo cấp người chơi.
 * strength: người mạnh nhất đội gấp mấy lần nhân vật chính tay không. Đối thủ mạnh lên chậm hơn đội,
 * nên nâng cấp vẫn luôn có lợi.
 */
export function sparringStats(monster, level, strength = 1) {
  const grow = growth(level) * Math.max(1, strength) ** 0.6;
  const each = (value) => [0, 1, 2].map(() => Math.round(value * grow));
  return {
    ...monster,
    level,
    hp: Math.round(2300 * grow),
    attack: each(930),
    defense: each(470),
    specialAttack: Math.round(330 * grow),
    specialDefense: Math.round(260 * grow),
  };
}

/** Đội đi theo cốt truyện, nâng cấp đều tay, thì mạnh gấp mấy lần nhân vật chính tay không cùng cấp. */
export const expectedStrength = (level) => 1 + level / 40;
const FULL_TEAM_LEVEL = 40; // tới cấp này thì thường đã đủ ba người

/**
 * Quái trong ải: hình, kỹ năng và cấp theo bảng dữ liệu, sức thì tính lại theo cấp ải. Bảng gốc cho quái cấp 100
 * máu gấp 34 lần nhân vật, vì tính cho người chơi có đủ linh thú, bát môn, biến hình... mà bản này chưa có.
 * tough: quái này trâu hơn hay yếu hơn những quái cùng cấp trong bảng, không tính cho Thủ Lĩnh. Đội yếu hơn mức dự kiến thì quái cũng yếu theo, để không bị kẹt.
 */
export function stageStats(monster, { level, tough = 1, power = 1, boss = false }, strength) {
  const stats = sparringStats(monster, level, Math.min(strength, expectedStrength(level)));
  // Người chơi ra trận ngày càng đông mà quái chỉ có một mình.
  const crowd = Math.min(1, level / FULL_TEAM_LEVEL);
  const rage = boss ? Math.min(1, level / 90) : 0;
  const hp = power * (boss ? 1 : tough) * (1 + 1.4 * crowd) * (1 + 0.6 * rage);
  const attack = power * (1 + 0.25 * crowd) * (1 + 0.15 * rage);
  return {
    ...stats,
    hp: Math.round(stats.hp * hp),
    attack: stats.attack.map((v) => Math.round(v * attack)),
    specialAttack: Math.round(stats.specialAttack * attack),
  };
}

/** Đội mạnh hơn mức dự kiến x lần thì máu, công, thủ của boss thế giới tăng thêm x mũ chừng này lần. Máu tăng nhanh hơn vì đội mạnh còn có thêm đủ loại hiệu ứng. */
const BOSS_GROWTH = { hp: 1.3, attack: 1, defense: 0.8 };
const BOSS_SURPLUS_MAX = 50;
/** Đòn trừ theo phần trăm máu tối đa chỉ tính trên chừng này của mức máu theo sức đội, nếu không thì máu dày bao nhiêu cũng vô nghĩa. */
const BOSS_RATE_HP = 0.05;
/** Riêng độc của bộ Manda tính trên máu thật của boss thế giới, mỗi lần trừ nhiều nhất chừng này. */
export const BOSS_POISON_MAX = 50_000_000;
/** Từ lượt 30 boss nổi giận: mỗi lượt đòn mạnh thêm 5% và khó né thêm 5%. */
const BOSS_RAGE = { from: 30, each: 0.05 };

/**
 * Boss thế giới: công và thủ theo người mạnh nhất server và không có trần như quái thường. tuning: xem BOSS_TUNING trong data/boss.js. Máu thật
 * của boss là số cố định trong đó, hp trả về ở đây chỉ là mức máu hợp với sức đội, để tính các đòn trừ theo phần trăm.
 */
export function bossStats(boss, strength, tuning = BOSS_TUNING) {
  const { level } = boss;
  const stats = stageStats(boss, { level, boss: true }, strength);
  const rage = 0.65 + level / 300;
  const surplus = Math.min(BOSS_SURPLUS_MAX, Math.max(1, strength / expectedStrength(level)));
  const [hp, attack, defense] = [surplus ** BOSS_GROWTH.hp, surplus ** BOSS_GROWTH.attack * tuning.attack, surplus ** BOSS_GROWTH.defense * tuning.defense];
  const more = Math.round(tuning.rate * 10_000);
  return {
    ...stats,
    hp: Math.round(stats.hp * (7 + level * 0.23) * hp),
    attack: stats.attack.map((v) => Math.round(v * rage * attack)),
    specialAttack: Math.round(stats.specialAttack * rage * attack),
    defense: stats.defense.map((v) => Math.round(v * defense)),
    specialDefense: Math.round(stats.specialDefense * defense),
    hit: stats.hit + more,
    toughness: stats.toughness + more,
    pierce: stats.pierce + more,
    crit: Math.round(stats.crit / 2) + more, // số trong bảng giảm nửa vì người chơi chưa có đủ nguồn chống bạo kích như bản gốc
    lethal: Math.round(stats.lethal / 2),
    rage: BOSS_RAGE,
  };
}

/** Quái nhỏ ở hoang mạc: như quái trong ải, nhưng đội mạnh hơn mức dự kiến thì quái cũng mạnh theo để không chết trong một đòn. Đội vừa nâng đều tay thì không khác gì trong ải. */
export function desertMobStats(monster, strength) {
  const { level } = monster;
  const stats = stageStats(monster, { level }, strength);
  const surplus = Math.min(BOSS_SURPLUS_MAX, Math.max(1, strength / expectedStrength(level)));
  const attack = surplus ** 1.15;
  return { ...stats, hp: Math.round(stats.hp * surplus ** 1.7), attack: stats.attack.map((v) => Math.round(v * attack)), specialAttack: Math.round(stats.specialAttack * attack) };
}

/** Đối thủ trong trận cuối khu cấm địa của bang: như boss thế giới nhưng theo sức của đội đang đánh, và máu vừa sức một đội. rates: máu, công, thủ nhân với bao nhiêu. */
export function zoneLordStats(boss, { hp, attack, defense }, strength) {
  const stats = bossStats(boss, strength, { attack, defense, rate: 0 });
  return { ...stats, hp: Math.round(stats.hp * hp) };
}

/** Phần máu của boss mà các đòn trừ theo phần trăm tính trên đó. */
export const bossRateHp = (maxHp) => Math.round(maxHp * BOSS_RATE_HP);

/**
 * Quái trong Tháp Lãng Quên. Khác các nơi khác, sức quái chỉ theo tầng chứ không theo người chơi, nên ai mạnh hơn thì leo cao hơn.
 * count: số quái của tầng, máu chia ra vì chúng đánh nối nhau.
 */
export function towerStats(monster, { floor, count }) {
  const level = 50 + floor * 0.7;
  const stats = sparringStats(monster, level, 1 + floor / 10);
  return { ...stats, level: monster.level, hp: Math.round((stats.hp * (1.6 + floor / 14)) / count ** 0.85) };
}

/**
 * Đối thủ trong một toán quái của chiến dịch: chỉ số theo cấp như trong ải, nhưng máu chia ra vì cả toán đánh nối nhau.
 * power: độ khó riêng của mức khó.
 */
export function squadStats(monster, { level, count, power, boss }, strength) {
  const stats = stageStats(monster, { level }, strength);
  return { ...stats, hp: Math.round((stats.hp * power * (boss ? 1.4 : 1)) / count ** 0.85) };
}

/**
 * Đối thủ trong phó bản tinh anh. round: chỉ số của cửa trong bảng gốc, dùng các tỉ lệ (chí mạng, né tránh...) và
 * tốc độ của nó; máu và công tính lại theo cấp như trong ải. growth: cửa này mạnh hơn cửa đầu bao nhiêu lần; count: số đối thủ cùng ra trận;
 * power: độ khó riêng của phó bản.
 */
export function eliteStats(monster, { level, round, growth: harder, power, count, boss }, strength) {
  const stats = stageStats(monster, { level }, strength);
  const share = (power * harder * (boss ? 1.2 : 1)) / count ** 0.9;
  const { speed, toughness, hit, dodge, block, pierce, lethal } = round;
  const crit = round.crit / 2; // bảng gốc tính cho người chơi có nhiều chống bạo kích từ những hệ thống chưa làm
  return { ...stats, speed, crit, toughness, hit, dodge, block, pierce, lethal, hp: Math.round(stats.hp * share) };
}

/** Phần thưởng thêm, tăng nhanh dần từ cấp from. */
export const lateBonus = (level, from, power, scale) => Math.round(scale * Math.max(0, level - from) ** power);

/**
 * Thưởng mỗi trận thắng: kinh nghiệm, vàng (mua ngọc), bạc, bí kỹ (nâng kỹ năng), số thẻ và uy danh (chiêu mộ, thăng cấp nhẫn giả).
 * Điều kiện chiêu mộ là của game gốc, tính cho nhiều năm chơi online: riêng Naruto Cửu Vĩ và những người phải có trước
 * cần 158 triệu uy danh. Vì vậy phần thưởng cấp cao tăng mạnh, để một người chơi vẫn gom đủ.
 */
export const monsterReward = ({ level }) => ({
  exp: Math.round(expUnit(level) / 7 + 20),
  gift: 2 + Math.floor(level / 10) + lateBonus(level, 50, 1.2, 0.5),
  silver: 500 + level * 400 + lateBonus(level, 40, 2.2, 60),
  arcana: 6 + level,
  cards: 2 + Math.floor(level / 10) + lateBonus(level, 35, 1.1, 1),
  fame: 40 + level * 25 + lateBonus(level, 45, 2.2, 25),
});

export const CHAKRA_PER_TURN = 15;

/** Tỉ lệ trong bảng dữ liệu tính trên 10.000. */
export const chance = (value, random) => random() * 10_000 < value;

/** attacker, defender: hàm trả về chỉ số hiện tại theo tên. */
export function rollHit(attacker, defender, random, { sure = false, crit: sureCrit = false, blocked: sureBlock = false } = {}) {
  if (!sure && !chance(attacker('hit') - defender('dodge'), random)) return { missed: true };
  if (sureBlock) return { missed: false, crit: false, blocked: true };
  const crit = sureCrit || chance(attacker('crit') - defender('toughness'), random);
  const blocked = !crit && chance(defender('block') - attacker('pierce'), random);
  return { missed: false, crit, blocked };
}

export function damage(attacker, defender, school, { power = 1, special = false, crit = false, blocked = false }, random) {
  const attack = attacker(`attack${school}`);
  let base = Math.max(attack * 0.1, attack - defender(`defense${school}`));
  if (special) base += Math.max(0, attacker('specialAttack') - defender('specialDefense') * 0.5);
  if (crit) base *= 1.5 + attacker('lethal') / 10_000;
  if (blocked) base *= 0.5;
  return Math.max(1, Math.round(base * power * (0.95 + random() * 0.1)));
}
