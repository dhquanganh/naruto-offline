/*
 * Ngày lễ. Hộp quà là vật phẩm có sẵn của game (Quà Tết, Bánh ba tầng, Thuyền Rồng, Quà Quốc khánh...). Mức nhân thưởng lấy từ bảng
 * duobeijiangli.xml, client hiện đúng bảng đó khi bấm nút nhân thưởng. Lịch lễ là phần tự đặt, theo ngày lễ ở Việt Nam.
 *
 * from, to: [tháng, ngày] dương lịch; hoặc lunar: [tháng, ngày] âm lịch cùng số ngày trước và sau.
 * gifts: quà đăng nhập từng ngày [mã, số lượng], hết danh sách thì lặp lại món cuối.
 * boss: hộp rơi khi hạ boss thế giới; mô tả của Bao lì xì ghi rằng nó rơi từ Sa mạc Lục Đạo và Akatsuki.
 */
const LUCKY = 301_231; // Hộp May mắn, mở ra ngẫu nhiên
const RED_ENVELOPES = [295_137, 295_138, 295_139];

export const HOLIDAYS = [
  { key: 'newyear', name: 'Tết Dương lịch', from: [12, 30], to: [1, 2], gifts: [[295_184, 1], [295_185, 1], [295_186, 1], [295_191, 1]], boss: RED_ENVELOPES },
  { key: 'tet', name: 'Tết Nguyên Đán', lunar: [1, 1], before: 3, after: 4, gifts: [[295_247, 1], [295_248, 1], [295_189, 1], [295_190, 1], [295_249, 1], [295_250, 1], [295_251, 1], [295_191, 2]], boss: RED_ENVELOPES },
  { key: 'valentine', name: 'Lễ Tình nhân', from: [2, 13], to: [2, 15], gifts: [[LUCKY, 3]], boss: [LUCKY] },
  { key: 'women', name: 'Quốc tế Phụ nữ', from: [3, 7], to: [3, 8], gifts: [[LUCKY, 3]], boss: [LUCKY] },
  { key: 'may', name: 'Lễ 30/4 và 1/5', from: [4, 30], to: [5, 2], gifts: [[LUCKY, 3]], boss: [LUCKY] },
  { key: 'dragonboat', name: 'Tết Đoan Ngọ', lunar: [5, 5], before: 1, after: 1, gifts: [[301_071, 1], [301_072, 1], [301_073, 1]], boss: [LUCKY] },
  { key: 'national', name: 'Quốc khánh', from: [9, 1], to: [9, 3], gifts: [[295_173, 1], [295_174, 1], [295_175, 1]], boss: [LUCKY] },
  { key: 'moon', name: 'Tết Trung thu', lunar: [8, 15], before: 1, after: 1, gifts: [[295_168, 1], [295_169, 1], [295_170, 1]], boss: [LUCKY] },
  { key: 'naruto', name: 'Sinh nhật Naruto', from: [10, 9], to: [10, 11], gifts: [[295_180, 1], [295_181, 1], [295_182, 1]], boss: [LUCKY] },
  { key: 'halloween', name: 'Halloween', from: [10, 30], to: [11, 1], gifts: [[295_209, 3]], boss: [295_209] },
  { key: 'christmas', name: 'Giáng sinh', from: [12, 23], to: [12, 26], gifts: [[295_115, 1], [295_116, 1], [295_117, 1]], boss: [295_209] },
];

/** Dòng của bảng duobeijiangli -> chỗ áp dụng. Các dòng còn lại là việc cần người chơi khác. */
export const RATE_ROWS = { 1: 'gesture', 2: 'cat', 3: 'arenaPoints', 4: 'arenaRank', 5: 'arenaStreak', 6: 'escort', 9: 'akatsuki', 10: 'desert' };
export const ARENA_POINTS_LIMIT = 1000; // chỉ người có từ chừng này điểm trở xuống được nhân điểm đấu trường
