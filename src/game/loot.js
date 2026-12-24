// Cuộn thăng cấp nhẫn giả theo hạng: SS, S, A, B.
const SCROLLS = [
  { from: 70, id: 250_504 },
  { from: 55, id: 250_503 },
  { from: 40, id: 250_502 },
  { from: 1, id: 250_501 },
];
const CARD_CHANCE = 0.75;
const SCROLL_CHANCE = 0.4;

/** Vật phẩm rơi khi thắng ở bãi luyện tập: thẻ chiêu mộ của đối thủ và cuộn thăng cấp. */
export function sparringLoot({ card, level }, items, random = Math.random) {
  const loot = [];
  if (card && random() < CARD_CHANCE) loot.push({ item: card, count: 1 + Math.floor(random() * 2) });
  const scroll = items.get(SCROLLS.find((s) => level >= s.from).id);
  if (scroll && random() < SCROLL_CHANCE) loot.push({ item: scroll, count: 1 });
  return loot;
}
