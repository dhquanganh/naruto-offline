/*
 * Shinobi số 1 thế giới (giải đấu liên server). Luật lấy từ chữ trong bảng ghi danh của client: cấp 50 trở lên được ghi danh, cấp 40 trở lên được đặt cược,
 * vòng loại đấu tự động nghỉ năm phút giữa các trận, thua ba trận thì bị loại, lấy 32 người vào vòng chung kết đánh ba thắng hai; đoán đúng được gấp đôi bằng phiếu.
 * Lịch trong tuần, tên các server khác, mức cược và giải thưởng là phần tự đặt. Đối thủ là các bot riêng của giải (cup-bots.js), coi như người của server khác.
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
/**
 * Tượng nhà vô địch giữa Làng Lá: hình nam và hình nữ có sẵn trong bộ file game, bệ khắc chữ "World's first". behind: vùng ô bị tượng che, từ góc trên trái tới góc
 * dưới phải; vào làng mà rơi trúng đó thì dời ra trước tượng, kẻo không thấy nhân vật của mình.
 */
export const STATUE = { apprs: [29_998, 29_999], at: [37, 28], behind: [[34, 23], [40, 30]] };
/** Bùa "Chúa tể Hokage" cho nhà vô địch, tám ngày. File hình của nó thường không có trong cache, khi đó mượn hình danh hiệu khác. */
export const LORD = { boost: 22_000, looks: [9110, 9914, 9913] };
export const WINS_NEEDED = 2; // ba trận thắng hai
export const ZONES = ['S1 Làng Lá', 'S2 Làng Cát', 'S3 Làng Mây', 'S4 Làng Sương Mù', 'S5 Làng Đá', 'S6 Làng Mưa', 'S7 Làng Âm Thanh', 'S8 Làng Cỏ'];
/** Các giai đoạn đặt cược, và thành tích để xếp giải: số vòng chung kết đã thắng, thêm mức đầu là chỉ dự vòng loại. */
export const BET_STAGES = ['Vòng loại', 'Vòng 1/16', 'Vòng 1/8', 'Tứ kết', 'Bán kết', 'Chung kết'];
export const FINISHES = ['Bị loại ở vòng loại', 'Vào vòng 32 người', 'Vào vòng 16 người', 'Vào tứ kết', 'Vào bán kết', 'Á quân', 'Vô địch'];

const prize = (reward, ...items) => ({ prize: { reward, items } });
/** Số mặc định, trang quản lý sửa được. weakest, strongest: mức nâng cấp của bot yếu nhất và mạnh nhất, xem cup-bots.js; betRate: đoán đúng được trả gấp mấy lần; bets: ba mức cược của từng giai đoạn; prizes: giải theo FINISHES. */
export const TOURNAMENT = {
  weakest: 0.5,
  strongest: 1,
  betRate: 2,
  bets: [[10, 50, 100], [20, 100, 200], [20, 100, 200], [50, 200, 500], [50, 200, 500], [100, 500, 1000]].map(([low, middle, high]) => ({ low, middle, high })),
  prizes: [
    prize({ gift: 50, fame: 20_000 }, [250_040, 1], [250_120, 2]),
    prize({ gift: 150, fame: 60_000 }, [250_040, 3], [250_121, 3]),
    prize({ gift: 250, fame: 100_000 }, [250_040, 4], [250_122, 1]),
    prize({ gift: 400, fame: 200_000 }, [250_122, 3], [250_504, 5]),
    prize({ gift: 700, fame: 400_000 }, [250_122, 5], [250_504, 10]),
    prize({ gift: 1200, fame: 800_000 }, [250_122, 8], [250_506, 8], [119_751, 5]),
    prize({ gift: 2500, fame: 2_000_000 }, [250_122, 15], [250_506, 20], [250_702, 300], [119_751, 10], [119_053, 1]), // món cuối là quà lưu niệm, lời mô tả của nó kể về tượng, danh hiệu và loa báo
  ],
};
