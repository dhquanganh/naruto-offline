/*
 * Shinobi số 1 thế giới (giải đấu liên server). Luật lấy từ chữ trong bảng ghi danh của client: cấp 50 trở lên được ghi danh, cấp 40 trở lên được đặt cược,
 * vòng loại đấu tự động nghỉ năm phút giữa các trận, thua ba trận thì bị loại, lấy 32 người vào vòng chung kết đánh ba thắng hai; đoán đúng được gấp đôi bằng phiếu.
 * Lịch trong tuần, tên các server khác, mức cược và giải thưởng là phần tự đặt. Đối thủ là các bot của đấu trường, coi như người của server khác.
 */
const HOUR = 3_600_000;
const MINUTE = 60_000;
export const OPEN = { join: 50, watch: 40 };
/** Tính từ 0 giờ thứ Hai. Ghi danh tới 20 giờ thứ Bảy rồi đánh luôn vòng loại. */
const SATURDAY = 5 * 24 * HOUR;
export const TIMES = {
  signUpEnds: SATURDAY + 20 * HOUR,
  round: 5 * MINUTE,
  stages: [0, 1, 2, 3, 4].map((i) => SATURDAY + 21 * HOUR + i * 10 * MINUTE), // 1/16, 1/8, tứ kết, bán kết, chung kết
};
export const QUALIFIER = { field: 64, rounds: 12, losses: 3, places: 32 };
export const WINS_NEEDED = 2; // ba trận thắng hai
export const ZONES = ['S1 Làng Lá', 'S2 Làng Cát', 'S3 Làng Mây', 'S4 Làng Sương Mù', 'S5 Làng Đá', 'S6 Làng Mưa', 'S7 Làng Âm Thanh', 'S8 Làng Cỏ'];
/** Mức cược theo giai đoạn: vòng loại, 1/16 ... chung kết. */
export const BETS = [[10, 50, 100], [20, 100, 200], [20, 100, 200], [50, 200, 500], [50, 200, 500], [100, 500, 1000]];

/** Giải theo thành tích: số vòng chung kết đã thắng, từ dưới lên; -1 là chỉ dự vòng loại. */
export const PRIZES = {
  '-1': { reward: { gift: 50, fame: 20_000 }, items: [[250_040, 1], [250_120, 2]] },
  0: { reward: { gift: 150, fame: 60_000 }, items: [[250_040, 3], [250_121, 3]] },
  1: { reward: { gift: 250, fame: 100_000 }, items: [[250_040, 4], [250_122, 1]] },
  2: { reward: { gift: 400, fame: 200_000 }, items: [[250_122, 3], [250_504, 5]] },
  3: { reward: { gift: 700, fame: 400_000 }, items: [[250_122, 5], [250_504, 10]] },
  4: { reward: { gift: 1200, fame: 800_000 }, items: [[250_122, 8], [250_506, 8], [119_751, 5]] },
  5: { reward: { gift: 2500, fame: 2_000_000 }, items: [[250_122, 15], [250_506, 20], [250_702, 300], [119_751, 10]] },
};
