import { DID } from '../activity.js';

/*
 * Các hoạt động có biểu tượng ở hàng trên màn hình chính, cùng dùng một gói tin của client:
 *   dưới 100   Khai mở server: mười hai cuộc đua, tên và mô tả nằm trong newhuodong.xml. Mỗi nhân vật có bảy ngày của riêng mình.
 *   100        Quà nạp lần đầu
 *   102        Quà tiêu phí trong tuần
 *   104        Nạp mỗi ngày, nằm trong bảng Quà online
 *   111, 112   Quà nạp tích lũy trong tuần
 * Tên hoạt động, tiêu chí và cách nhận là của client; mốc, giải thưởng và đối thủ là phần tự đặt, chỉ có trên server gốc. Đó là các bảng viết hoa có
 * goals, ranks, boards: đây là số mặc định, trang quản lý sửa được, xem settings/events.js.
 */
const CHEST = { GOLD: 250_040, SILVER: 250_041, BRONZE: 250_042 };
const SCROLL = { B: 250_501, A: 250_502, S: 250_503, SS: 250_504, SSS: 250_506 };
const CARD = { B: 250_120, A: 250_121, S: 250_122 };
const [GEM_BOX, JADE, SEAL, FEATHER, ORDER_BLUE, ORDER_PURPLE, ORDER_GOLD, SAGE, BEAST, FRUIT] = [250_101, 110_001, 250_017, 250_013, 119_749, 119_750, 119_751, 250_701, 250_702, 250_200];

/**
 * Mười hai cuộc đua khai mở. value: số để so tài, lấy từ Metrics của kỳ khai mở, hoặc 'level', 'power'; unit: số đó là gì.
 */
export const RACES = [
  { id: 10, name: 'Đua cấp độ', value: 'level', unit: 'cấp nhân vật' },
  { id: 11, name: 'Lực chiến', value: 'power', unit: 'lực chiến' },
  { id: 14, name: 'Đua biến hình', value: 'transform', unit: 'điểm biến hình đã dùng' },
  { id: 2, name: 'Sức mạnh kỹ năng', value: 'arcana', unit: 'bí kỹ đã dùng' },
  { id: 5, name: 'Bát Môn Độn Giáp', value: 'gateChakra', unit: 'chakra bát môn đã dùng' },
  { id: 13, name: 'Thủ lĩnh huấn luyện', value: `did${DID.FOSTER}`, unit: 'lượt huấn luyện' },
  { id: 1, name: 'Trang bị tốt nhất', value: 'strengthenSilver', unit: 'bạc cường hóa' },
  { id: 4, name: 'Triệu hồi Mèo Chiêu Tài', value: `did${DID.CAT}`, unit: 'lượt gọi Mèo' },
  { id: 9, name: 'Đại hải trình', value: 'escortFame', unit: 'uy danh từ hộ tống' },
  { id: 7, name: 'Vượt ải chiến dịch', value: 'campaignScore', unit: 'điểm chiến dịch' },
  { id: 8, name: 'Diệt sát boss', value: 'bossDamage', unit: 'sát thương lên boss' },
  { id: 3, name: 'Thủ lĩnh nạp tiền', value: 'charged', unit: 'nguyên bảo đã nạp' },
];
/** Số đối thủ trong mỗi cuộc đua khai mở. */
export const RACE_RIVALS = 24;
const race = (peak, ...goals) => ({ peak, goals: goals.map(([value, id, count]) => ({ value, items: [[id, count]] })) });
/** races: theo đúng thứ tự của RACES; peak là số mà đối thủ dẫn đầu đạt được sau bảy ngày. ranks: giải theo hạng, dùng chung cho mọi cuộc đua. */
export const OPENING = {
  races: [
    race(62, [20, CHEST.SILVER, 5], [40, CHEST.GOLD, 3], [60, SCROLL.S, 10]),
    race(260_000, [10_000, SCROLL.B, 10], [50_000, SCROLL.A, 10], [200_000, SCROLL.S, 10]),
    race(45_000, [500, 269_950, 10], [5000, 269_950, 30], [20_000, 269_950, 80]),
    race(30_000, [1000, SEAL, 10], [5000, SEAL, 30], [20_000, SEAL, 60]),
    race(16_000, [500, GEM_BOX, 3], [3000, GEM_BOX, 6], [10_000, GEM_BOX, 12]),
    race(140, [5, JADE, 5], [30, JADE, 20], [100, JADE, 50]),
    race(18_000_000, [100_000, CHEST.BRONZE, 10], [1_000_000, CHEST.SILVER, 10], [10_000_000, CHEST.GOLD, 10]),
    race(70, [5, CHEST.BRONZE, 5], [20, CHEST.SILVER, 5], [50, CHEST.GOLD, 5]),
    race(2_000_000, [10_000, ORDER_BLUE, 3], [100_000, ORDER_PURPLE, 3], [1_000_000, ORDER_GOLD, 3]),
    race(22_000, [1000, SCROLL.A, 5], [5000, SCROLL.S, 5], [15_000, SCROLL.SS, 5]),
    race(200_000_000, [100_000, FRUIT, 20], [5_000_000, FRUIT, 60], [100_000_000, FRUIT, 200]),
    race(6000, [100, FEATHER, 2], [1000, CARD.A, 3], [5000, CARD.S, 2]),
  ],
  ranks: [
    { upTo: 1, items: [[CARD.S, 3], [CHEST.GOLD, 10]] }, { upTo: 2, items: [[CARD.S, 2], [CHEST.GOLD, 6]] }, { upTo: 3, items: [[CARD.S, 1], [CHEST.GOLD, 4]] },
    { upTo: 10, items: [[CARD.A, 2], [CHEST.GOLD, 2]] }, { upTo: 20, items: [[CARD.B, 2], [CHEST.SILVER, 3]] },
  ],
};

const goal = (value, reward, items = []) => ({ value, prize: { reward, items } });
export const FIRST_CHARGE = { goals: [goal(100, { gift: 88, silver: 1_000_000, vigour: 200 }, [[291_011, 1], [CHEST.GOLD, 3], [CARD.A, 2], [SCROLL.B, 20]])] };
export const DAILY_CHARGE = { goals: [goal(50, { gift: 20, silver: 100_000 }, [[CHEST.GOLD, 1], [ORDER_BLUE, 2], [SEAL, 5]])] };
export const SPENDING = {
  goals: [
    goal(100, { silver: 100_000 }, [[CHEST.SILVER, 3], [SCROLL.B, 5]]), goal(500, { silver: 500_000 }, [[CHEST.GOLD, 2], [SCROLL.A, 5]]),
    goal(1000, { silver: 1_000_000 }, [[CHEST.GOLD, 4], [CARD.A, 2], [JADE, 10]]), goal(3000, { silver: 3_000_000 }, [[CHEST.GOLD, 8], [CARD.S, 1], [SCROLL.S, 10]]),
    goal(8000, { silver: 8_000_000 }, [[CARD.S, 3], [SCROLL.SS, 10], [SAGE, 30]]), goal(20_000, { silver: 20_000_000 }, [[CARD.S, 6], [SCROLL.SSS, 5], [BEAST, 100]]),
    goal(50_000, { silver: 50_000_000 }, [[CARD.S, 12], [SCROLL.SSS, 15], [BEAST, 300]]),
  ],
};
/** goals: trang Nạp tích lũy; special: trang Tích lũy đặc biệt, cùng tính trên số nguyên bảo nạp trong tuần. */
export const WEEKLY_CHARGE = {
  goals: [
    goal(100, {}, [[CHEST.GOLD, 2], [SCROLL.A, 5], [ORDER_BLUE, 2]]), goal(500, {}, [[CHEST.GOLD, 5], [SCROLL.S, 5], [ORDER_PURPLE, 2]]),
    goal(2000, {}, [[CARD.S, 2], [SCROLL.S, 15], [ORDER_GOLD, 2]]), goal(5000, {}, [[CARD.S, 5], [SCROLL.SS, 15], [ORDER_GOLD, 5]]),
    goal(20_000, {}, [[CARD.S, 10], [SCROLL.SSS, 10], [BEAST, 200]]),
  ],
  special: [
    goal(1000, {}, [[SAGE, 20], [FRUIT, 50]]), goal(10_000, {}, [[SAGE, 60], [BEAST, 80], [FRUIT, 200]]), goal(50_000, {}, [[SAGE, 150], [BEAST, 400], [FRUIT, 600]]),
  ],
};
/**
 * Quà theo mốc. event, part: nằm ở phần nào của bảng quà. period: kỳ tính trong Metrics;
 * metric: 'charged' là nguyên bảo đã nạp, 'spent' là nguyên bảo đã tiêu, không tính phiếu.
 */
export const GIFTS = [
  { id: 100, name: 'Nạp lần đầu', metric: 'charged', period: 'ever', event: 'firstCharge', part: 'goals' },
  { id: 102, name: 'Quà tiêu phí', metric: 'spent', period: 'week', event: 'spending', part: 'goals' },
  { id: 104, name: 'Nạp mỗi ngày', metric: 'charged', period: 'day', event: 'dailyCharge', part: 'goals' },
  { id: 111, name: 'Nạp tích lũy tuần', metric: 'charged', period: 'week', event: 'weeklyCharge', part: 'goals' },
  { id: 121, name: 'Tích lũy đặc biệt', metric: 'charged', period: 'week', event: 'weeklyCharge', part: 'special' },
];

/** Bảng đỉnh cao hằng tuần (dianfengbang.xml): đua từ thứ Hai 20:01 tới Chủ nhật 23:59, nhận thưởng thứ Hai trước 20:00. */
export const PEAKS = { GOLD: 10_010, ARENA: 10_011, POWER: 10_012, GUILD: 10_013, FARM: 10_014, MATE: 10_015, FLOWER: 10_016 };
export const PEAK_SHOWN = 10;
const PEAK_ITEM = { [PEAKS.GOLD]: CHEST.GOLD, [PEAKS.ARENA]: SCROLL.SS, [PEAKS.POWER]: CARD.S, [PEAKS.GUILD]: SAGE, [PEAKS.FARM]: FRUIT, [PEAKS.MATE]: SCROLL.SSS, [PEAKS.FLOWER]: FEATHER };
export const PEAK_NAMES = {
  [PEAKS.GOLD]: 'Nguyên bảo', [PEAKS.ARENA]: 'Đấu trường', [PEAKS.POWER]: 'Lực chiến', [PEAKS.GUILD]: 'Bang hội', [PEAKS.FARM]: 'Nông trại', [PEAKS.MATE]: 'Đồng đội mạnh nhất', [PEAKS.FLOWER]: 'Hoa nhận được',
};
export const PEAK_IDS = Object.values(PEAKS);
/**
 * boards: theo thứ tự của PEAK_IDS. top: quà riêng của hạng nhất; ranks: theo hạng; free: ai đủ cấp cũng có.
 * Bảng của client có đúng một ô cho hạng nhất, ba ô cho giải theo hạng và bốn ô cho quà tham gia, thiếu món nào thì ô đó hiện chữ mặc định.
 */
export const PEAK_PRIZES = {
  boards: PEAK_IDS.map((id) => ({
    top: [[PEAK_ITEM[id], 30]],
    ranks: [[1, 20, CARD.S, 5, 10], [3, 12, CARD.S, 3, 6], [10, 6, CARD.S, 1, 4], [50, 3, CARD.A, 2, 2], [1000, 1, CARD.B, 2, 1]]
      .map(([upTo, count, card, cards, chests]) => ({ upTo, items: [[PEAK_ITEM[id], count], [card, cards], [id === PEAKS.GOLD ? JADE : CHEST.GOLD, chests]] })),
    free: [[CHEST.SILVER, 3], [SCROLL.B, 5], [SEAL, 3], [GEM_BOX, 2]],
  })),
};
