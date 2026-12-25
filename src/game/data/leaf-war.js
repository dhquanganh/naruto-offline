/*
 * Đại chiến Làng Lá: hai phe đánh liên tục trong nửa giờ. Giờ mở lấy từ bảng sự kiện theo giờ của game; luật (máu mất không hồi giữa các trận,
 * cổ vũ bằng 25 bí kỹ hoặc 10 nguyên bảo từ VIP 4, mỗi bậc +500 công kỹ năng đặc biệt và +300 công thường) lấy từ lời hướng dẫn trong client.
 * Các mức cấp, mức thưởng và số bot tham gia là phần tự đặt.
 */
import { UI } from './quests.js';

export const LEAF_WAR = {
  name: /làng lá/i, ui: UI.LEAF_WAR,
  bands: [[30, 49], [50, 69], [70, 89], [90, 109], [110, 120]], // client chỉ có nhãn cho mức 30-49 và các mức từ 50 trở lên
  bots: 36, // chia đều hai phe
  botRanks: [30, 480], // lấy bot trong khoảng hạng này
  streakShown: 2, botFightMs: 7000,
};
export const POWER_UP = { most: 10, vip: 4, attack: 300, specialAttack: 500, streakMost: 10 };
/**
 * Số mặc định, trang quản lý sửa được. cheer...: giá và tỉ lệ cổ vũ. silver, fame: thưởng mỗi trận, nhân với cấp; mỗi trận trong chuỗi thắng thêm
 * một phần perStreak, thua được phần lost. top: quà cho ba người có chuỗi thắng dài nhất lúc hết giờ, trao thẳng vào túi.
 */
export const LEAF_WAR_PRIZES = {
  level: 30, cheerArcana: 25, cheerChance: 0.5, cheerGold: 10, silver: 400, fame: 40, perStreak: 0.1, lost: 0.3,
  top: [[[250_122, 2], [250_040, 3]], [[250_122, 1], [250_040, 2]], [[250_121, 2], [250_040, 1]]].map((items) => ({ items })),
};
