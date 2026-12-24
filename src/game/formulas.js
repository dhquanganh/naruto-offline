/*
 * ƯỚC LƯỢNG: công thức gốc chỉ có trên server của nhà phát hành. Các số ở đây được chọn để
 * nhân vật cấp 1 ngang sức với quái đầu game trong bảng dữ liệu. Muốn chỉnh độ khó thì sửa ở đây.
 */
export const MAX_LEVEL = 100;
export const expToNext = (level) => Math.round(80 * level ** 1.6 + 120);

export function heroStats(hero, level) {
  const grow = 1 + 0.12 * (level - 1);
  const attack = (rate) => Math.round((rate / 265) * 1050 * grow);
  const defense = (rate) => Math.round((rate / 265) * 620 * grow);
  const { body, ninjutsu, genjutsu, special } = hero.rates;
  return {
    hp: Math.round((hero.hp / 10_000) * 1900 * grow),
    attack: [body, ninjutsu, genjutsu].map(attack),
    defense: [body, ninjutsu, genjutsu].map(defense),
    specialAttack: Math.round((special / 269) * 380 * grow),
    specialDefense: Math.round((special / 269) * 240 * grow),
  };
}

export const battleScore = (stats) =>
  Math.round(stats.hp / 5 + Math.max(...stats.attack) + Math.max(...stats.defense) + stats.specialAttack + stats.specialDefense);

export const monsterReward = (monster) => ({ exp: 40 + monster.level * 25, silver: 100 + monster.level * 60 });

/** Tăng sức một quái: máu theo power, công tăng ít hơn vì sát thương tính theo hiệu công - thủ. */
export function strengthen(monster, power) {
  const attack = 1 + (power - 1) / 4;
  return {
    ...monster,
    hp: Math.round(monster.hp * power),
    attack: monster.attack.map((v) => Math.round(v * attack)),
    specialAttack: Math.round(monster.specialAttack * attack),
  };
}

export const CHAKRA_MAX = 100;
export const CHAKRA_PER_TURN = 15;

/** Tỉ lệ trong bảng dữ liệu tính trên 10.000. */
const chance = (value, random) => random() * 10_000 < value;

export function rollHit(attacker, defender, random) {
  if (!chance(attacker.hit - defender.dodge, random)) return { missed: true };
  const crit = chance(attacker.crit - defender.toughness, random);
  const blocked = !crit && chance(defender.block - attacker.pierce, random);
  return { missed: false, crit, blocked };
}

export function damage(attacker, defender, { power = 1, special = false, crit = false, blocked = false }, random) {
  const { school } = attacker;
  let base = Math.max(attacker.attack[school] * 0.1, attacker.attack[school] - defender.defense[school]);
  if (special) base += Math.max(0, attacker.specialAttack - defender.specialDefense * 0.5);
  if (crit) base *= 1.5 + attacker.lethal / 10_000;
  if (blocked) base *= 0.5;
  return Math.max(1, Math.round(base * power * (0.95 + random() * 0.1)));
}
