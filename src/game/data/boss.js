/*
 * Boss thế giới của Hoang mạc Lục Đạo. Chỉ số từng cấp của 11 boss nằm ở bảng 世界boss trong config.xml; giờ mở, giá thuốc,
 * giá hồi sinh, giá dịch chuyển và phần thưởng hạ boss lấy từ lời thoại của game (notice.xml, huoyuedu.xml).
 * Phần tự đặt: boss nào ra ngày nào, một lần tự triệu hồi mỗi ngày ngoài giờ, lượng máu (bản gốc chia cho cả server cùng đánh).
 */
export const WINDOWS = [{ from: 12 * 60 + 30, to: 13 * 60 }, { from: 19 * 60 + 30, to: 20 * 60 }]; // phút trong ngày
export const SUMMON_MINUTES = 30;
export const BOSS_LEVELS = [30, 120];
export const OPEN_LEVEL = 30;

/** Boss bỏ chạy bằng nhẫn thuật không gian khi máu xuống dưới từng mốc này (phần trăm). */
export const FLEE_AT = [50, 30, 20, 10];
export const PRICE = { POTION: 5, REVIVE: 5, JUMP: 1 };
export const KILL_REWARD = { silver: 5_000_000, transform: 5000 };

const DESERT_UI = 5;
export const DESERT = 'desert';
export const BOSS_PLACES = { [DESERT]: { no: 7001, name: 'Hoang mạc Lục Đạo', res: 10010, ui: DESERT_UI, spawn: [12, 20], boss: true } };
/** Những chỗ boss có thể đứng, tính bằng ô. */
export const SPOTS = [[30, 22], [70, 26], [50, 60], [76, 70], [24, 66]];
