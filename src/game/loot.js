import { ITEM } from './data/tables.js';
import { boostWorks } from './boosts.js';
import { CAMP_SCROLL, THING } from './data/fun.js';
import { ordinaryGem } from './equipment.js';
import { expUnit, lateBonus } from './formulas.js';
import { giftContents } from './gift-text.js';
import { USABLES } from './usables.js';

/*
 * Đồ rơi và những thứ nằm trong hộp quà. ƯỚC LƯỢNG: tỉ lệ gốc chỉ có trên server của nhà phát hành.
 */
const pickOne = (list, random) => list[Math.floor(random() * list.length)];
/** Chọn theo trọng số: { giá trị: trọng số }. */
function weighted(weights, random) {
  let left = random() * Object.values(weights).reduce((a, b) => a + b, 0);
  return Number(Object.entries(weights).find(([, w]) => (left -= w) < 0)[0]);
}

const TIERED = 100_000; // mã trang bị xanh lá trở lên; trang bị trắng đi cùng bộ nào thì cùng cấp bộ đó
/** Trang bị bậc tier (1 trắng ... 5 vàng, 0 là các bộ đời cũ), hợp với cấp nhất. */
function pickEquip(items, tier, level, random) {
  const pool = [...items.values()].filter((i) => i.type === ITEM.EQUIP && i.tier === tier && i.useLevel <= level && (tier < 2 || i.id > TIERED));
  if (!pool.length) return null;
  const best = Math.max(...pool.map((i) => i.useLevel));
  return pickOne(pool.filter((i) => i.useLevel === best), random);
}

const gemsOf = (items, level) => [...items.values()].filter((i) => i.type === ITEM.GEM && i.level === level && ordinaryGem(i.prop.type));
const one = (item, count = 1) => (item ? [{ item, count }] : []);

// ---- Bãi luyện tập ----

// Cuộn thăng cấp nhẫn giả theo hạng: SSS, SS, S, A, B.
export const SCROLLS = [
  { from: 95, id: 250_506 },
  { from: 70, id: 250_504 },
  { from: 55, id: 250_503 },
  { from: 40, id: 250_502 },
  { from: 1, id: 250_501 },
];
const CHESTS = { GOLD: 250_040, SILVER: 250_041, BRONZE: 250_042, IRON: 250_043 };
const CARD_CHANCE = 0.75;
const SCROLL_CHANCE = 0.4;
const EQUIP_CHANCE = 0.25;
const EQUIP_TIERS = { 0: 20, 1: 25, 2: 30, 3: 18, 4: 6, 5: 1 };
const CHEST_CHANCE = 0.3;
const CHEST_WEIGHTS = { [CHESTS.IRON]: 55, [CHESTS.BRONZE]: 28, [CHESTS.SILVER]: 14, [CHESTS.GOLD]: 3 };
const GEM_CHANCE = 0.12;
const SHARD_FROM = 60;
const SHARD_CHANCE = 0.3;
const SHARD_MAX = 60; // vài mảnh trong bảng dữ liệu đòi 999, coi như không ghép được

const GIFT_CHANCE = 0.08;
const gifts = new WeakMap();
/** Hộp quà, bùa và bản đồ kho báu của các sự kiện cũ, chỉ lấy những thứ dùng được. */
function giftsOf(data) {
  if (!gifts.has(data)) {
    const works = (i) => i.type === ITEM.TREASURE || (i.type === ITEM.BOOST ? boostWorks(data.boosts.get(i.boost)) : i.gift && giftContents(i, data.items));
    gifts.set(data, [...data.items.values()].filter(works));
  }
  return gifts.get(data);
}

/**
 * Nguyên liệu để chiêu mộ, thăng cấp và rèn ở cấp cao, thắng trận nào cũng có. Số lượng tính theo nhu cầu trong bảng của game.
 * from: cấp bắt đầu rơi; base: số lượng lúc đó; grow: thêm mỗi cấp.
 */
const SUPPLIES = [
  { id: 250_200, from: 50, base: 10, grow: 1 }, // Tsu, đổi thẻ Akatsuki và SSS
  { id: 119_050, from: 60, base: 3, grow: 0.1 }, // Thiên địa ngọc bài
  { id: 250_701, from: 65, base: 20, grow: 2 }, // Tinh túy lục đạo
  { id: 250_702, from: 85, base: 30, grow: 3 }, // Tinh túy vĩ thú
];

/** Vật phẩm rơi khi thắng ở bãi luyện tập: thẻ chiêu mộ của đối thủ, cuộn thăng cấp, trang bị, rương, ngọc, mảnh, nguyên liệu. game: GameServer, lấy bảng dữ liệu và tỉ lệ rơi của sự kiện. */
export function sparringLoot({ card, level }, game, random = Math.random) {
  const { data } = game;
  const { items } = data;
  const loot = [];
  if (card && random() < CARD_CHANCE) loot.push(...one(card, 1 + Math.floor(random() * 2)));
  if (random() < SCROLL_CHANCE) loot.push(...one(items.get(SCROLLS.find((s) => level >= s.from).id), 1 + lateBonus(level, 60, 1, 0.1)));
  if (random() < EQUIP_CHANCE) loot.push(...one(pickEquip(items, weighted(EQUIP_TIERS, random), level, random)));
  if (random() < CHEST_CHANCE) loot.push(...one(items.get(weighted(CHEST_WEIGHTS, random))));
  if (random() < GEM_CHANCE) loot.push(...one(pickOne(gemsOf(items, 1), random)));
  if (level >= SHARD_FROM && random() < SHARD_CHANCE) {
    const shards = [...items.values()].filter((i) => {
      const product = i.type === ITEM.SHARD && items.get(i.makes);
      return product && product.type === ITEM.EQUIP && i.maxStack <= SHARD_MAX && product.tier !== 1 && product.useLevel <= level + 10;
    });
    loot.push(...one(pickOne(shards, random), 1 + Math.floor(random() * 3)));
  }
  if (random() < GIFT_CHANCE) loot.push(...one(pickOne(giftsOf(data).filter((i) => i.useLevel <= level), random)));
  const [realm, camp] = ['realm', 'camp'].map((key) => game.settings.get(key));
  if (level >= realm.level && random() < realm.pearlChance) loot.push(...one(items.get(THING.BLACK_PEARL)));
  if (level >= camp.level && random() < camp.dropChance) loot.push(...one(items.get(CAMP_SCROLL), 1 + Math.floor(random() * 3)));
  for (const s of SUPPLIES) if (level >= s.from) loot.push(...one(items.get(s.id), Math.floor(s.base + s.grow * (level - s.from))));
  return loot;
}

// ---- Các ải cốt truyện ----

const DROP_CHANCE = 0.3;
const BOSS_CHESTS = { [CHESTS.SILVER]: 70, [CHESTS.GOLD]: 30 };

/** Rương cuối ải. drops: những món rơi riêng ở ải này; lần đầu qua ải thì chắc chắn có đủ. */
export function stageLoot({ foes, drops, boss, first }, game, random = Math.random) {
  const level = Math.max(...foes.map((f) => f.level));
  const loot = drops.filter(() => first || random() < DROP_CHANCE).flatMap((item) => one(item));
  if (boss) loot.push(...one(game.data.items.get(weighted(BOSS_CHESTS, random))));
  return [...loot, ...sparringLoot({ level }, game, random)];
}

/** Vật phẩm thưởng khi gom đủ sao của một chương, theo mốc 0, 1, 2. */
export function starItems(level, step, { items }) {
  const scroll = SCROLLS.find((s) => level >= s.from).id;
  return [...one(items.get(scroll), step + 1), ...one(items.get([CHESTS.BRONZE, CHESTS.SILVER, CHESTS.GOLD][step]))];
}

/** Vật phẩm thưởng khi qua trọn một chương. card: thẻ của Thủ Lĩnh, nếu chiêu mộ được. */
export function rankItems(level, card, { items }) {
  const scroll = SCROLLS.find((s) => level >= s.from).id;
  return [...one(items.get(CHESTS.GOLD)), ...one(items.get(scroll), 2), ...one(card, 5)];
}

const OROCHIMARU_CARD = 90_015;
/**
 * Vật phẩm thưởng của phó bản tinh anh: các cửa lần lượt cho cuộn thăng cấp và rương, qua trọn (round null) thì nhiều hơn.
 * bonus: đang được thưởng gấp ba, bớt một rương để chừa ô cho dấu X3. Client chỉ dọn đúng số ô của phần thưởng mới, nên số món
 * phải luôn bằng nhau, nếu không thì ô thừa còn hình cũ.
 * Thẻ Orochimaru chỉ có ở những phó bản do ông ta làm boss, đúng như mô tả của thẻ.
 */
export function eliteLoot({ level, foes }, round, { items, ninjas, monsters }, { bonus = false } = {}) {
  const scroll = items.get(SCROLLS.find((s) => level >= s.from).id);
  const token = items.get(OROCHIMARU_CARD);
  const card = token && ninjas.get(token.ninja)?.appr === monsters.get(foes.at(-1)).appr ? token : null;
  const chest = one(items.get(CHESTS.SILVER));
  if (round === null) return [...one(scroll, 3), ...(card ? one(card, 2) : one(items.get(CHESTS.GOLD))), ...(bonus ? [] : chest)];
  return round % 2 ? chest : one(card ?? scroll);
}

// ---- Chiến dịch ----

const JADE = 110_001; // Ngọc xanh, dùng để bồi dưỡng đồng đội
/** Vật phẩm thưởng khi qua một chiến dịch. gift: mã gói quà qua lần đầu; jade: Ngọc xanh thưởng thêm vì qua trước hạn cấp. */
export const expeditionItems = ({ gift, jade, level }, { items }) => [
  ...one(gift ? items.get(gift) : null),
  ...one(items.get(JADE), jade + 5 + Math.floor(level / 10)),
];

/** Ba hàng thẻ, mỗi hàng bốn phần thưởng: miễn phí, VIP, và nguyên bảo. Client chỉ vẽ món đầu tiên của mỗi thẻ. */
export function cardPrizes({ level, expedition, difficulty }, { items }, random = Math.random) {
  const scale = 1 + difficulty * 0.5;
  const scroll = items.get(SCROLLS.find((s) => level >= s.from).id);
  const money = (reward) => ({ reward, items: [] });
  const thing = (item, count) => ({ reward: {}, items: one(item, Math.max(1, Math.round(count * scale))) });
  const rows = [
    [money({ silver: Math.round(20_000 * level * scale) }), money({ arcana: Math.round(30 * level * scale) }), thing(items.get(JADE), 5), money({ gateShards: Math.round(expedition * scale) })],
    [money({ silver: Math.round(40_000 * level * scale) }), thing(scroll, 2), thing(items.get(JADE), 12), thing(items.get(CHESTS.SILVER), 2)],
    [money({ gateShards: Math.round(4 * expedition * scale) }), thing(scroll, 4), thing(items.get(JADE), 25), thing(items.get(CHESTS.GOLD), 1)],
  ].map((row) => row.filter((p) => p.items.length || Object.keys(p.reward).length));
  return rows.map((row) => row.map((prize) => ({ prize, order: random() })).sort((a, b) => a.order - b.order).map((p) => p.prize));
}

// ---- Vật phẩm dùng được ----

const GEM_BOX = { 250_101: 1, 250_106: 2, 250_107: 3 };
/** Bình vũ khí: trang bị ngẫu nhiên của một mốc cấp. */
const WEAPON_JARS = { 269_001: 1, 269_002: 20, 269_003: 40, 269_004: 60, 269_005: 80, 269_006: 100, 269_007: 120 };
const OLD_JARS = { 269_101: 60, 269_102: 80 };
const JAR_TIERS = { 1: 40, 2: 30, 3: 20, 4: 8, 5: 2 };
/** Thẻ ngẫu nhiên: mã -> hạng nhẫn giả. */
const RANDOM_CARDS = { 269_901: 4, 269_902: 5, 269_903: 6 };
const NINJA_SCROLLS = [250_000, 250_001, 250_002];
const TREASURES = { FIRST: 230_000, REWARDS: ['exp', 'fame', 'arcana'], GEMS: 230_003, MAPS: [231_040, 231_050, 231_060] };
const FAME_BOX = 250_095;

/**
 * Gói Ninja: mở gói này ra gói kế tiếp, mỗi gói đòi một cấp. Bạc và bí kỹ đúng như mô tả trong game;
 * những món thuộc phần chưa làm thì bỏ qua.
 */
const NINJA_PACKS = [
  { silver: 8888 },
  { silver: 18_888, items: { [CHESTS.BRONZE]: 1 } },
  { silver: 28_888, arcana: 188 },
  { silver: 38_888, arcana: 188 },
  { silver: 58_888, arcana: 188, items: { [CHESTS.SILVER]: 1 } },
  { silver: 88_888 },
  { silver: 128_888, gems: 1 },
  { silver: 158_888, gems: 2 },
  { silver: 188_888, gems: 3 },
  { silver: 288_888, gems: 3 },
  { silver: 588_888, gems: 2, items: { 250_501: 3 } },
  { silver: 888_888, items: { 250_501: 3 } },
  { silver: 1_288_888, items: { 250_501: 5 } },
  { silver: 1_588_888, items: { 250_501: 5 } },
];
export const STARTER_PACK = 259_001;
export const INSTANT_CARD = 290_000; // thẻ chiêu mộ tức thời có mã 290000 + mã nhẫn giả

const scaled = (base, level, random) => Math.round(base * (1 + level / 5) * (0.8 + random() * 0.7));

/** Sách và bản đồ kho báu. Bậc 1 đến 5, mỗi bậc nhiều hơn một phần. */
function readTreasure(id, level, items, random) {
  if (id === TREASURES.GEMS) return { reward: {}, items: Array.from({ length: 3 }, () => one(pickOne(gemsOf(items, 1), random))).flat() };
  if (TREASURES.MAPS.includes(id)) return { reward: {}, items: one(items.get(weighted(CHEST_WEIGHTS, random))) };
  const grade = 1 + Math.floor((id - TREASURES.FIRST) / 10);
  const kind = TREASURES.REWARDS[(id - TREASURES.FIRST) % 10];
  const amount = { exp: expUnit(level) / 4, fame: scaled(200, level, random), arcana: scaled(40, level, random) }[kind];
  return { reward: { [kind]: Math.round((amount * (1 + grade)) / 2) }, items: [] };
}

/**
 * Mở một vật phẩm. Trả về { reward, items, uses } hoặc null nếu vật phẩm này chưa dùng được.
 * uses: những thứ khác cũng bị dùng hết theo; món trong usables.js còn có thể có cost, boost, heal, vip và daily.
 * has(id): người chơi có món đó không; hasPet(contract): đã nuôi linh thú của khế ước này chưa; coin: tiền sự kiện đang dùng.
 */
export function openItem(item, level, data, { random = Math.random, has = () => false, hasPet = () => true, coin = 0 } = {}) {
  const { items, ninjas } = data;
  const { id, useLevel } = item;
  const usable = USABLES[id]?.({ item, level, data, random, hasPet });
  if (usable?.opens) return openItem(items.get(usable.opens), level, data, { random, has, hasPet, coin });
  if (usable) return usable;
  const equip = (tier) => one(pickEquip(items, tier, level, random));
  const gems = (count, gemLevel = 1) => Array.from({ length: count }, () => one(pickOne(gemsOf(items, gemLevel), random))).flat();
  const pack = NINJA_PACKS[id - STARTER_PACK];
  if (pack) {
    const { gems: gemCount = 0, items: extra = {}, ...reward } = pack;
    const next = NINJA_PACKS[id - STARTER_PACK + 1] && items.get(id + 1);
    return { reward, items: [...Object.entries(extra).flatMap(([i, count]) => one(items.get(Number(i)), count)), ...gems(gemCount), ...one(next)] };
  }
  if (GEM_BOX[id]) return { reward: {}, items: gemsOf(items, GEM_BOX[id]).map((item) => ({ item, count: 1 })) };
  switch (id) {
    case FAME_BOX: return { reward: { fame: scaled(200, level, random) }, items: [] };
    case CHESTS.IRON: return { reward: { silver: scaled(3000, level, random) }, items: [] };
    case CHESTS.BRONZE: return { reward: { silver: scaled(3000, level, random) }, items: random() < 0.5 ? equip(2) : gems(1) };
    case CHESTS.SILVER: return { reward: { silver: scaled(6000, level, random) }, items: equip(3) };
    case CHESTS.GOLD: return { reward: { silver: scaled(12_000, level, random) }, items: equip(random() < 0.3 ? 5 : 4) };
    default:
  }
  if (WEAPON_JARS[id]) return { reward: {}, items: one(pickEquip(items, weighted(JAR_TIERS, random), WEAPON_JARS[id], random)) };
  if (OLD_JARS[id]) return { reward: {}, items: one(pickEquip(items, 0, OLD_JARS[id], random)) };
  if (RANDOM_CARDS[id]) {
    const cards = [...items.values()].filter((i) => ninjas.get(i.ninja)?.rank === RANDOM_CARDS[id]);
    return { reward: {}, items: one(pickOne(cards, random)) };
  }
  if (NINJA_SCROLLS.includes(id)) {
    const others = NINJA_SCROLLS.filter((s) => s !== id);
    if (!others.every(has)) return null;
    return { reward: {}, items: one(items.get(TREASURES.FIRST + Math.floor(random() * 3))), uses: others };
  }
  if (item.type === ITEM.TREASURE) return readTreasure(id, level, items, random);
  return item.gift ? giftContents(item, items, { random, coin }) : null;
}
