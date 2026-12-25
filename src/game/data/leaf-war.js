/*
 * Đại chiến Làng Lá: hai phe đánh liên tục trong nửa giờ. Giờ mở lấy từ bảng sự kiện theo giờ của game; luật (máu mất không hồi giữa các trận,
 * cổ vũ bằng 25 bí kỹ hoặc 10 nguyên bảo từ VIP 4, mỗi bậc +500 công kỹ năng đặc biệt và +300 công thường) lấy từ lời hướng dẫn trong client.
 * Các mức cấp, mức thưởng và số bot tham gia là phần tự đặt.
 */
import { UI } from './quests.js';

export const LEAF_WAR = {
  name: /làng lá/i, level: 30, ui: UI.LEAF_WAR,
  bands: [[30, 49], [50, 69], [70, 89], [90, 109], [110, 120]], // client chỉ có nhãn cho mức 30-49 và các mức từ 50 trở lên
  bots: 36, // chia đều hai phe
  botRanks: [30, 480], // lấy bot trong khoảng hạng này
  streakShown: 2, botFightMs: 7000,
};
export const POWER_UP = { most: 10, arcana: 25, chance: 0.5, gold: 10, attack: 300, specialAttack: 500 };
/** Thưởng mỗi trận: bạc và uy danh nhân với cấp; mỗi trận trong chuỗi thắng thêm một phần. */
export const FIGHT_PRIZE = { silver: 400, fame: 40, perStreak: 0.1, streakMost: 10, lost: 0.3 };
/** Đứng trong ba người thắng nhiều nhất lúc hết giờ thì có thêm quà, trao thẳng vào túi. */
export const TOP_PRIZES = [[[250_122, 2], [250_040, 3]], [[250_122, 1], [250_040, 2]], [[250_121, 2], [250_040, 1]]];
