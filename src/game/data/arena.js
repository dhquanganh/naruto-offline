/*
 * Đấu trường. Danh hiệu và chỉ số của danh hiệu nằm ở bảng 非战斗buff (mã 3001 trở đi); luật chung (ghép theo điểm, thắng được điểm
 * thua mất điểm, giá đổi đối thủ, trần uy danh, hồi máu 30%, thưởng lúc 0 giờ) lấy từ lời thoại của game.
 * Phần tự đặt: danh sách bot, mốc điểm từng danh hiệu, mức thưởng.
 */
export const OPEN_LEVEL = 20;
export const BOT_COUNT = 500;
export const ELITE_BOTS = 10; // những người đứng đầu, mạnh vượt hẳn phần còn lại
export const START_POINTS = 1000;
export const OPPONENTS = 5;
export const RANKING_SIZE = 50;

/** Điểm tối thiểu của từng danh hiệu, từ Học viên tới Mắt Nguyệt. */
export const TITLE_POINTS = [0, 1100, 1250, 1450, 1700, 2000, 2400, 2900, 3500, 4200, 4900, 5600, 6500];
export const FIRST_TITLE = 3001;

/** Thưởng chuỗi thắng, mốc theo thông báo của game. money: kinh nghiệm hay bạc, nhân với cấp. */
export const STREAKS = [
  { wins: 5, exp: 0.1 }, { wins: 10, exp: 0.2 }, { wins: 15, exp: 0.3 },
  { wins: 20, silver: 5000 }, { wins: 30, silver: 10_000 }, { wins: 50, silver: 20_000 }, { wins: 99, silver: 50_000, items: [[250_122, 3]] },
];

/** Thưởng thứ hạng mỗi ngày. to: hạng thấp nhất của mốc; uy danh và bạc nhân với cấp người chơi. */
export const RANK_PRIZES = [
  { to: 1, fame: 200, silver: 30_000, gift: 500, items: [[250_122, 3]] },
  { to: 2, fame: 170, silver: 25_000, gift: 400, items: [[250_122, 2]] },
  { to: 3, fame: 150, silver: 22_000, gift: 300, items: [[250_122, 1]] },
  { to: 10, fame: 120, silver: 18_000, gift: 200, items: [[250_121, 3]] },
  { to: 50, fame: 90, silver: 12_000, gift: 100, items: [[250_121, 1]] },
  { to: 100, fame: 70, silver: 9000, gift: 60, items: [[250_095, 5]] },
  { to: 200, fame: 50, silver: 6000, gift: 40, items: [[250_095, 3]] },
  { to: 300, fame: 35, silver: 4000, gift: 20, items: [[250_095, 2]] },
  { to: 400, fame: 25, silver: 3000, gift: 10, items: [[250_095, 1]] },
  { to: Infinity, fame: 15, silver: 2000, gift: 5, items: [] },
];

/**
 * Đội hình của mười người đứng đầu, mỗi đội hai đồng đội (mã nhẫn giả) đứng sau nhân vật chính. Xếp theo thứ tự dựng, còn hạng thì theo lực chiến.
 * Chọn bằng cách cho các đội mạnh nhất đấu thử với nhau nhiều nghìn trận, sao cho ai lực chiến cao hơn cũng thắng nhiều hơn mà vẫn đủ mặt các tướng mạnh.
 */
const M = {
  ITACHI: 12, HIDAN: 17, PAIN: 21, OBITO: 27, TEN_TAILS_OBITO: 28, CHAKRA_NARUTO: 29, SASUKE: 30, MINATO: 31, HASHIRAMA: 35, YUGITO: 43, UTAKATA: 47, HAN: 46, FUU: 48,
  KILLER_BEE: 49, NINE_TAILS_NARUTO: 50, SAGE_KABUTO: 51, MADARA: 52, SIX_PATHS_MADARA: 53,
};
export const META_TEAMS = [
  [M.NINE_TAILS_NARUTO, M.SIX_PATHS_MADARA], [M.MINATO, M.HASHIRAMA], [M.TEN_TAILS_OBITO, M.SAGE_KABUTO], [M.SIX_PATHS_MADARA, M.HASHIRAMA], [M.SAGE_KABUTO, M.MADARA],
  [M.HIDAN, M.KILLER_BEE], [M.OBITO, M.KILLER_BEE], [M.NINE_TAILS_NARUTO, M.UTAKATA], [M.SASUKE, M.ITACHI], [M.HIDAN, M.MADARA],
];
/** Nhóm bám sát mười người đầu: mỗi đội có ít nhất một người trong danh sách này. */
export const META_BOTS = 50;
export const META_NINJAS = Object.values(M);

/** Mười người đứng đầu có tên riêng, từ hạng 1. */
export const ELITE_NAMES = ['Thiên Đế', 'Huyết Nguyệt', 'Vô Ảnh', 'Lôi Thần', 'Tử Thần', 'Băng Vương', 'Hỏa Long', 'Kiếm Thánh', 'Ma Tôn', 'Phong Ảnh'];
/** Tên bot còn lại ghép từ hai phần. */
export const NAME_HEADS = ['Hắc', 'Bạch', 'Xích', 'Thanh', 'Kim', 'Ngân', 'Lam', 'Tử', 'Thiên', 'Địa', 'Phong', 'Lôi', 'Hỏa', 'Thủy', 'Băng', 'Ảnh', 'Dạ', 'Huyền', 'Cuồng', 'Tiểu', 'Đại', 'Cô', 'Lãnh', 'Mộng', 'Vô'];
export const NAME_TAILS = ['Long', 'Hổ', 'Sói', 'Ưng', 'Xà', 'Phượng', 'Kiếm', 'Đao', 'Ma', 'Quỷ', 'Tiên', 'Vương', 'Khách', 'Sát', 'Nguyệt', 'Vân', 'Tinh', 'Hồn', 'Tâm', 'Vũ', 'Lâm', 'Sơn', 'Hải', 'Diệp', 'Hoa'];
