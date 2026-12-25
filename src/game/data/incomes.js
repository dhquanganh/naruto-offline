import { DID } from '../activity.js';

/*
 * Các hoạt động có biểu tượng ở hàng trên màn hình chính, cùng dùng một gói tin của client:
 *   dưới 100   Khai mở server: mười hai cuộc đua, tên và mô tả nằm trong newhuodong.xml. Mỗi nhân vật có bảy ngày của riêng mình.
 *   100        Quà nạp lần đầu
 *   102        Quà tiêu phí trong tuần
 *   104        Nạp mỗi ngày, nằm trong bảng Quà online
 *   111, 112   Quà nạp tích lũy trong tuần
 * Tên hoạt động, tiêu chí và cách nhận là của client; mốc, giải thưởng và đối thủ là phần tự đặt, chỉ có trên server gốc.
 */
const CHEST = { GOLD: 250_040, SILVER: 250_041, BRONZE: 250_042 };
const SCROLL = { B: 250_501, A: 250_502, S: 250_503, SS: 250_504, SSS: 250_506 };
const CARD = { B: 250_120, A: 250_121, S: 250_122 };
const [GEM_BOX, JADE, SEAL, FEATHER, ORDER_BLUE, ORDER_PURPLE, ORDER_GOLD, SAGE, BEAST, FRUIT] = [250_101, 110_001, 250_017, 250_013, 119_749, 119_750, 119_751, 250_701, 250_702, 250_200];

/** Giải theo hạng của các cuộc đua khai mở: ba giải đầu lớn, tới hạng 20 vẫn có quà. */
export const RACE_PRIZES = [
  { upTo: 1, items: [[CARD.S, 3], [CHEST.GOLD, 10]] }, { upTo: 2, items: [[CARD.S, 2], [CHEST.GOLD, 6]] }, { upTo: 3, items: [[CARD.S, 1], [CHEST.GOLD, 4]] },
  { upTo: 10, items: [[CARD.A, 2], [CHEST.GOLD, 2]] }, { upTo: 20, items: [[CARD.B, 2], [CHEST.SILVER, 3]] },
];

/**
 * value: số để so tài, lấy từ Metrics của kỳ khai mở, hoặc 'level', 'power'. goals: [mốc, mã vật phẩm, số lượng].
 * peak: người dẫn đầu trong các đối thủ đạt chừng này sau bảy ngày.
 */
export const RACES = [
  { id: 10, value: 'level', goals: [[20, CHEST.SILVER, 5], [40, CHEST.GOLD, 3], [60, SCROLL.S, 10]], peak: 62 },
  { id: 11, value: 'power', goals: [[10_000, SCROLL.B, 10], [50_000, SCROLL.A, 10], [200_000, SCROLL.S, 10]], peak: 260_000 },
  { id: 14, value: 'transform', goals: [[500, 269_950, 10], [5000, 269_950, 30], [20_000, 269_950, 80]], peak: 45_000 },
  { id: 2, value: 'arcana', goals: [[1000, SEAL, 10], [5000, SEAL, 30], [20_000, SEAL, 60]], peak: 30_000 },
  { id: 5, value: 'gateChakra', goals: [[500, GEM_BOX, 3], [3000, GEM_BOX, 6], [10_000, GEM_BOX, 12]], peak: 16_000 },
  { id: 13, value: `did${DID.FOSTER}`, goals: [[5, JADE, 5], [30, JADE, 20], [100, JADE, 50]], peak: 140 },
  { id: 1, value: 'strengthenSilver', goals: [[100_000, CHEST.BRONZE, 10], [1_000_000, CHEST.SILVER, 10], [10_000_000, CHEST.GOLD, 10]], peak: 18_000_000 },
  { id: 4, value: `did${DID.CAT}`, goals: [[5, CHEST.BRONZE, 5], [20, CHEST.SILVER, 5], [50, CHEST.GOLD, 5]], peak: 70 },
  { id: 9, value: 'escortFame', goals: [[10_000, ORDER_BLUE, 3], [100_000, ORDER_PURPLE, 3], [1_000_000, ORDER_GOLD, 3]], peak: 2_000_000 },
  { id: 7, value: 'campaignScore', goals: [[1000, SCROLL.A, 5], [5000, SCROLL.S, 5], [15_000, SCROLL.SS, 5]], peak: 22_000 },
  { id: 8, value: 'bossDamage', goals: [[100_000, FRUIT, 20], [5_000_000, FRUIT, 60], [100_000_000, FRUIT, 200]], peak: 200_000_000 },
  { id: 3, value: 'charged', goals: [[100, FEATHER, 2], [1000, CARD.A, 3], [5000, CARD.S, 2]], peak: 6000 },
];
/** Số đối thủ trong mỗi cuộc đua khai mở. */
export const RACE_RIVALS = 24;

const goal = (value, reward, items = []) => ({ value, reward, items });
/** Quà theo mốc. period: kỳ tính trong Metrics; metric: 'charged' là nguyên bảo đã nạp, 'spent' là nguyên bảo đã tiêu, không tính phiếu. */
export const GIFTS = [
  { id: 100, name: 'Nạp lần đầu', metric: 'charged', period: 'ever', goals: [goal(100, { gift: 88, silver: 1_000_000, vigour: 200 }, [[291_011, 1], [CHEST.GOLD, 3], [CARD.A, 2], [SCROLL.B, 20]])] }, // theo chữ trên bảng
  {
    id: 102, name: 'Quà tiêu phí', metric: 'spent', period: 'week', goals: [
      goal(100, { silver: 100_000 }, [[CHEST.SILVER, 3], [SCROLL.B, 5]]), goal(500, { silver: 500_000 }, [[CHEST.GOLD, 2], [SCROLL.A, 5]]),
      goal(1000, { silver: 1_000_000 }, [[CHEST.GOLD, 4], [CARD.A, 2], [JADE, 10]]), goal(3000, { silver: 3_000_000 }, [[CHEST.GOLD, 8], [CARD.S, 1], [SCROLL.S, 10]]),
      goal(8000, { silver: 8_000_000 }, [[CARD.S, 3], [SCROLL.SS, 10], [SAGE, 30]]), goal(20_000, { silver: 20_000_000 }, [[CARD.S, 6], [SCROLL.SSS, 5], [BEAST, 100]]),
      goal(50_000, { silver: 50_000_000 }, [[CARD.S, 12], [SCROLL.SSS, 15], [BEAST, 300]]),
    ],
  },
  { id: 104, name: 'Nạp mỗi ngày', metric: 'charged', period: 'day', goals: [goal(50, { gift: 20, silver: 100_000 }, [[CHEST.GOLD, 1], [ORDER_BLUE, 2], [SEAL, 5]])] },
  {
    id: 111, name: 'Nạp tích lũy tuần', metric: 'charged', period: 'week', goals: [
      goal(100, {}, [[CHEST.GOLD, 2], [SCROLL.A, 5], [ORDER_BLUE, 2]]), goal(500, {}, [[CHEST.GOLD, 5], [SCROLL.S, 5], [ORDER_PURPLE, 2]]),
      goal(2000, {}, [[CARD.S, 2], [SCROLL.S, 15], [ORDER_GOLD, 2]]), goal(5000, {}, [[CARD.S, 5], [SCROLL.SS, 15], [ORDER_GOLD, 5]]),
      goal(20_000, {}, [[CARD.S, 10], [SCROLL.SSS, 10], [BEAST, 200]]),
    ],
  },
  {
    id: 121, name: 'Tích lũy đặc biệt', metric: 'charged', period: 'week', goals: [
      goal(1000, {}, [[SAGE, 20], [FRUIT, 50]]), goal(10_000, {}, [[SAGE, 60], [BEAST, 80], [FRUIT, 200]]), goal(50_000, {}, [[SAGE, 150], [BEAST, 400], [FRUIT, 600]]),
    ],
  },
];

/** Bảng đỉnh cao hằng tuần (dianfengbang.xml): đua từ thứ Hai 20:01 tới Chủ nhật 23:59, nhận thưởng thứ Hai trước 20:00. */
export const PEAKS = { GOLD: 10_010, ARENA: 10_011, POWER: 10_012, GUILD: 10_013, FARM: 10_014, MATE: 10_015, FLOWER: 10_016 };
export const PEAK_SHOWN = 10;
const PEAK_ITEM = { [PEAKS.GOLD]: CHEST.GOLD, [PEAKS.ARENA]: SCROLL.SS, [PEAKS.POWER]: CARD.S, [PEAKS.GUILD]: SAGE, [PEAKS.FARM]: FRUIT, [PEAKS.MATE]: SCROLL.SSS, [PEAKS.FLOWER]: FEATHER };
/** top: quà riêng của hạng nhất; ranks: theo hạng; free: ai đủ cấp cũng có. */
export const peakPrizes = (id) => ({
  top: { items: [[PEAK_ITEM[id], 30]] },
  // Bảng của client có đúng ba ô cho giải theo hạng và bốn ô cho quà tham gia, thiếu món nào thì ô đó hiện chữ mặc định.
  ranks: [[1, 20, CARD.S, 5, 10], [3, 12, CARD.S, 3, 6], [10, 6, CARD.S, 1, 4], [50, 3, CARD.A, 2, 2], [1000, 1, CARD.B, 2, 1]]
    .map(([upTo, count, card, cards, chests]) => ({ upTo, items: [[PEAK_ITEM[id], count], [card, cards], [id === PEAKS.GOLD ? JADE : CHEST.GOLD, chests]] })),
  free: { items: [[CHEST.SILVER, 3], [SCROLL.B, 5], [SEAL, 3], [GEM_BOX, 2]] },
});
