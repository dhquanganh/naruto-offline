/*
 * Bảng quà của các sự kiện nhỏ có biểu tượng trên màn hình chính. Cách chơi, số ô, số bậc là của client;
 * giá, tỉ lệ và món quà là phần tự đặt vì bảng gốc chỉ có trên server của nhà phát hành.
 */
export const THING = {
  CHEST_GOLD: 250_040, CHEST_SILVER: 250_041, SCROLL_B: 250_501, SCROLL_A: 250_502, SCROLL_S: 250_503, SCROLL_SS: 250_504, SCROLL_SSS: 250_506,
  CARD_B: 250_120, CARD_A: 250_121, CARD_S: 250_122, GEM_BOX: 250_101, JADE: 110_001, SEAL: 250_017, FEATHER: 250_013, ORDER_BLUE: 119_749, ORDER_PURPLE: 119_750, ORDER_GOLD: 119_751,
  SAGE: 250_701, BEAST: 250_702, FRUIT: 250_200, MASK: 269_950, SOUL_BOND: 250_505, PET_EGG: 295_099, FOOD_ORDER: 250_090, BLACK_PEARL: 295_128, NATURE_PENDANT: 119_050, LUCKY: 301_231,
};
const T = THING;

// ---- Tìm mỹ vị (máy quay thưởng) ----

/** Hệ số của tám ô đặt cược, từ trái sang phải. */
export const BETS = [50, 30, 15, 10, 8, 5, 4, 2];
export const BLINK = 'blink'; // quay thêm ba ô
export const TRAIN = 'train'; // sáng năm ô liền nhau
/** Hai mươi tư ô trên bàn theo số thứ tự của client, lấy từ hình trong slot.swf. 0 là ô cấm. */
export const BOARD = [5, 10, 2, 4, 8, 30, 0, 15, BLINK, 5, 4, 2, 8, 10, 2, 5, 4, 50, 8, TRAIN, 5, 4, 15, 2];
export const CELL_WEIGHTS = { 0: 4, 2: 9, 4: 5, 5: 4, 8: 3.2, 10: 3.5, 15: 2.2, 30: 2, 50: 1.3, [BLINK]: 1, [TRAIN]: 1 };
export const POINTS_PER_ORDER = 10; // một lệnh trúng ô x2 được 20 điểm

// ---- Lục Đạo Bí Cảnh ----

/** Mười tám ô: [mã, số lượng, trọng số, có phải giải lớn không]; ô 5, 8, 14, 17 là bốn góc có khung riêng. Điểm chúc phúc làm tăng trọng số của giải lớn. */
export const REALM_CELLS = [
  [T.SCROLL_SS, 6, 5], [T.CHEST_GOLD, 3, 12], [T.SAGE, 60, 5], [T.SCROLL_S, 10, 9], [T.JADE, 30, 12], [T.CARD_S, 3, 2, true],
  [T.SEAL, 20, 10], [T.SOUL_BOND, 10, 5], [T.PET_EGG, 3, 4, true], [T.GEM_BOX, 5, 9], [T.FRUIT, 200, 8], [T.MASK, 80, 3, true],
  [T.FEATHER, 10, 10], [T.CARD_A, 3, 8], [T.BEAST, 100, 3, true], [T.ORDER_GOLD, 2, 2, true], [T.FOOD_ORDER, 20, 9], [T.SCROLL_SSS, 5, 1, true],
];
export const REALM = { level: 30, soulPrice: 50, blessPrice: 20, blessing: 20, blessMax: 999, goldTimes: 5, goldTimesPerVip: 3 };
export const PEARL_CHANCE = 0.2; // Ngọc trai đen rơi ở cốt truyện, bãi luyện tập

// ---- Tsunade cá cược ----

export const DICE = { level: 20, turns: 3, freeKeeps: 3, keepPrice: 10, keepPriceMax: 100, goal: 100 };
/** Quà theo chuỗi thắng 10, 20 ... 100. */
export const DICE_BOXES = [
  [[T.CHEST_SILVER, 3], [T.SEAL, 5]], [[T.CHEST_GOLD, 2], [T.SCROLL_A, 5]], [[T.CARD_A, 3], [T.FEATHER, 5]], [[T.CHEST_GOLD, 4], [T.SCROLL_S, 5]], [[T.CARD_S, 1], [T.JADE, 50]],
  [[T.CARD_S, 2], [T.SCROLL_S, 15]], [[T.SAGE, 80], [T.ORDER_GOLD, 2]], [[T.CARD_S, 4], [T.SCROLL_SS, 10]], [[T.BEAST, 150], [T.PET_EGG, 5]], [[T.CARD_S, 10], [T.SCROLL_SSS, 10]],
];

// ---- Tri ân VIP ----

export const THANKS_DAYS = 5;
const [LOW, MID, HIGH] = [
  [[T.CHEST_SILVER, 2], [T.SCROLL_B, 8], [T.CARD_B, 2], [T.JADE, 10], [T.CARD_A, 1]],
  [[T.CHEST_GOLD, 1], [T.SCROLL_A, 4], [T.CARD_A, 1], [T.SCROLL_S, 3], [T.CARD_S, 1]],
  [[T.CHEST_GOLD, 2], [T.SCROLL_S, 4], [T.SAGE, 20], [T.CARD_S, 1], [T.SCROLL_SSS, 1]],
];
/** Gói của từng cấp VIP: giá và quà của năm ngày. Cấp càng cao thì càng nhiều. */
export const THANKS_PACKS = [30, 60, 100, 160, 240, 340, 480, 660, 880, 1200, 1600, 2200].map((price, i) => {
  const [kind, from] = i < 4 ? [LOW, 0] : i < 8 ? [MID, 4] : [HIGH, 8];
  return { price, days: kind.map(([id, count]) => [id, count * (i - from + 1)]) };
});

// ---- Quà đăng nhập bảy ngày của dịp lễ, và quà lưu trang ----

export const HOLIDAY_LOGIN = [
  { reward: { gift: 50, silver: 300_000 }, items: [[T.LUCKY, 2]] }, { reward: { gift: 60 }, items: [[T.CHEST_GOLD, 2], [T.SCROLL_A, 5]] }, { reward: { gift: 80 }, items: [[T.CARD_A, 3], [T.JADE, 20]] },
  { reward: { gift: 100 }, items: [[T.FOOD_ORDER, 20], [T.BLACK_PEARL, 3]] }, { reward: { gift: 120 }, items: [[T.SCROLL_S, 10], [T.MASK, 30]] }, { reward: { gift: 150 }, items: [[T.ORDER_GOLD, 2], [T.FRUIT, 100]] },
  { reward: { gift: 300, silver: 3_000_000 }, items: [[T.CARD_S, 3], [T.SCROLL_SS, 5]] },
];
export const BOOKMARK_GIFT = { reward: { gift: 50, silver: 100_000 }, items: [[T.CHEST_SILVER, 3], [T.FOOD_ORDER, 10]] };
