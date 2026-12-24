import { ITEM } from './data/tables.js';
import { knownProp } from './equipment.js';
import { expToNext } from './formulas.js';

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
/** Trang bị bậc tier (1 trắng ... 5 vàng), hợp với cấp nhất. */
function pickEquip(items, tier, level, random) {
  const pool = [...items.values()].filter((i) => i.type === ITEM.EQUIP && i.tier === tier && i.useLevel <= level && (tier === 1 || i.id > TIERED));
  const best = Math.max(...pool.map((i) => i.useLevel));
  return pickOne(pool.filter((i) => i.useLevel === best), random);
}

const gemsOf = (items, level) => [...items.values()].filter((i) => i.type === ITEM.GEM && i.level === level && knownProp(i.prop.type));
const one = (item, count = 1) => (item ? [{ item, count }] : []);

// ---- Bãi luyện tập ----

// Cuộn thăng cấp nhẫn giả theo hạng: SS, S, A, B.
const SCROLLS = [
  { from: 70, id: 250_504 },
  { from: 55, id: 250_503 },
  { from: 40, id: 250_502 },
  { from: 1, id: 250_501 },
];
const CHESTS = { GOLD: 250_040, SILVER: 250_041, BRONZE: 250_042, IRON: 250_043 };
const CARD_CHANCE = 0.75;
const SCROLL_CHANCE = 0.4;
const EQUIP_CHANCE = 0.25;
const EQUIP_TIERS = { 1: 45, 2: 32, 3: 18, 4: 5 };
const CHEST_CHANCE = 0.3;
const CHEST_WEIGHTS = { [CHESTS.IRON]: 55, [CHESTS.BRONZE]: 28, [CHESTS.SILVER]: 14, [CHESTS.GOLD]: 3 };
const GEM_CHANCE = 0.12;
const SHARD_FROM = 60;
const SHARD_CHANCE = 0.3;
const SHARD_MAX = 60; // vài mảnh trong bảng dữ liệu đòi 999, coi như không ghép được

/** Vật phẩm rơi khi thắng ở bãi luyện tập: thẻ chiêu mộ của đối thủ, cuộn thăng cấp, trang bị, rương, ngọc, mảnh. */
export function sparringLoot({ card, level }, items, random = Math.random) {
  const loot = [];
  if (card && random() < CARD_CHANCE) loot.push(...one(card, 1 + Math.floor(random() * 2)));
  if (random() < SCROLL_CHANCE) loot.push(...one(items.get(SCROLLS.find((s) => level >= s.from).id)));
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
  return loot;
}

// ---- Vật phẩm dùng được ----

const GEM_BOX = { 250_101: 1, 250_106: 2, 250_107: 3 };
const EXP_ITEMS = [250_801, 250_802, 250_803, 250_804, 250_805];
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

const scaled = (base, level, random) => Math.round(base * (1 + level / 5) * (0.8 + random() * 0.7));

/** Mở một vật phẩm. Trả về { reward, items } hoặc null nếu vật phẩm này chưa dùng được. */
export function openItem({ id, useLevel }, level, items, random = Math.random) {
  const equip = (tier) => one(pickEquip(items, tier, level, random));
  const gems = (count, gemLevel = 1) => Array.from({ length: count }, () => one(pickOne(gemsOf(items, gemLevel), random))).flat();
  const pack = NINJA_PACKS[id - STARTER_PACK];
  if (pack) {
    const { gems: gemCount = 0, items: extra = {}, ...reward } = pack;
    const next = NINJA_PACKS[id - STARTER_PACK + 1] && items.get(id + 1);
    return { reward, items: [...Object.entries(extra).flatMap(([i, count]) => one(items.get(Number(i)), count)), ...gems(gemCount), ...one(next)] };
  }
  if (GEM_BOX[id]) return { reward: {}, items: gemsOf(items, GEM_BOX[id]).map((item) => ({ item, count: 1 })) };
  if (EXP_ITEMS.includes(id)) return { reward: { exp: Math.round(expToNext(useLevel) / 2) }, items: [] };
  switch (id) {
    case FAME_BOX: return { reward: { fame: scaled(200, level, random) }, items: [] };
    case CHESTS.IRON: return { reward: { silver: scaled(3000, level, random) }, items: [] };
    case CHESTS.BRONZE: return { reward: { silver: scaled(3000, level, random) }, items: random() < 0.5 ? equip(2) : gems(1) };
    case CHESTS.SILVER: return { reward: { silver: scaled(6000, level, random) }, items: equip(3) };
    case CHESTS.GOLD: return { reward: { silver: scaled(12_000, level, random) }, items: equip(random() < 0.3 ? 5 : 4) };
    default: return null;
  }
}
