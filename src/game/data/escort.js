/*
 * Đại hải trình (tầm bảo, hộ tống, tìm kho báu). Từ client: năm màu lệnh thuyền, năm tuyến với số lượt săn và thời gian, tỉ lệ kho báu ở từng đảo,
 * mỗi thuyền bị cướp tối đa hai lần, mỗi lần mất 20%. Tên đảo, mức thưởng và khả năng gặp cướp là phần tự đặt.
 */
export const OPEN_LEVEL = 41;
export const ROBBERIES = 8; // lượt đi cướp mỗi ngày, vừa bằng trần điểm hoạt động
export const MAX_ROBBED = 2;
export const ROB_SHARE = 0.2;
export const FAST_PRICE_MAX = 10;

/** Lệnh thuyền theo thứ tự màu. rate: hệ số thưởng, lệnh vàng được nhiều nhất. */
export const SHIPS = [
  { item: 119_747, name: 'Lệnh Trắng', rate: 1 },
  { item: 119_748, name: 'Lệnh Xanh lá', rate: 2 },
  { item: 119_749, name: 'Lệnh Xanh dương', rate: 4 },
  { item: 119_750, name: 'Lệnh Tím', rate: 8 },
  { item: 119_751, name: 'Lệnh Vàng', rate: 16 },
];
/** Hệ số của kho báu: chưa có gì, trắng, xanh lá, xanh dương, tím, vàng. */
export const TREASURE_RATES = [0.8, 1, 1.3, 1.7, 2.3, 3.5];
/**
 * Phần thưởng gốc của lệnh trắng, tính bằng số trận thường cùng cấp. Ở cấp 120, một lệnh vàng trung bình được 250 triệu bạc và 25 triệu
 * uy danh; khi có sự kiện nhân 8 là 2 tỷ bạc và 200 triệu uy danh.
 */
export const BASE_REWARD = { silver: 8, fame: 2.3 };
/** Sự kiện tầm bảo: mọi dịp lễ và hai ngày cuối tuần (0 là Chủ nhật, 6 là thứ Bảy). */
export const EVENT_RATE = 8;
export const EVENT_WEEKDAYS = [6, 0];

/** odds: phần trăm nhặt được kho báu từng màu khi ghé đảo. */
export const LANDS = [
  { id: 1, name: 'Bến cảng' },
  { id: 2, name: 'Đảo Rùa', odds: [30, 45, 15, 8, 2] },
  { id: 3, name: 'Đảo Sương Mù', odds: [15, 25, 45, 10, 5] },
  { id: 4, name: 'Đảo Tiếp Tế', odds: [35, 25, 20, 15, 5] },
  { id: 5, name: 'Đảo Xoáy Nước', odds: [30, 40, 20, 2, 8] },
  { id: 6, name: 'Đảo Ngọc Bích', odds: [15, 35, 35, 10, 5] },
  { id: 7, name: 'Đất liền' },
];

const MINUTE = 60;
/** Mỗi chặng: [đảo, số giây đi tới đó]. */
export const PATHS = [
  { id: 1, legs: [[1, 0], [4, 2.5 * MINUTE], [7, 2.5 * MINUTE]] },
  { id: 2, legs: [[1, 0], [2, 2.5 * MINUTE], [4, 2.5 * MINUTE], [5, 2.5 * MINUTE], [7, 2.5 * MINUTE]] },
  { id: 3, legs: [[1, 0], [3, 2.5 * MINUTE], [4, 2.5 * MINUTE], [6, 2.5 * MINUTE], [7, 2.5 * MINUTE]] },
  { id: 4, legs: [[1, 0], [3, 3 * MINUTE], [4, 3.5 * MINUTE], [5, 3.5 * MINUTE], [7, 3 * MINUTE]] },
  { id: 5, legs: [[1, 0], [2, 3 * MINUTE], [4, 3.5 * MINUTE], [6, 3.5 * MINUTE], [7, 3 * MINUTE]] },
];

/** Khả năng gặp cướp ở mỗi nửa chặng đường. */
/** Bạn bè hộ tống: mỗi người mỗi ngày giúp được ba lần, thắng kẻ cướp thì hàng còn nguyên, và người giúp được uy danh. */
export const GUARD_TIMES = 3;
export const RAID_CHANCE = 0.35;
