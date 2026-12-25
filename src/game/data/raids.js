/*
 * Phó bản ẩn. Chương, màn, quái: bảng mystical.xml và config.xml của game. Cấp mở: thông báo mở khóa của client.
 * Phần thưởng gốc chỉ có trên server của nhà phát hành; client chỉ cho biết loại: kinh nghiệm, bạc, lệnh mỹ thực, từ độ khó Khó
 * có thêm thẻ ấn chú. Lệnh thuyền là phần tự thêm, để có thuyền đi Đại hải trình. Số lượng, tỉ lệ và những món còn lại là ƯỚC LƯỢNG.
 */
export const OPEN_LEVEL = 31;
export const DIFFICULTY_NAMES = ['Thường', 'Khó', 'Vực sâu', 'Hỏa ngục'];
export const DROP_CHANCE = 0.3; // mỗi món; lần đầu qua màn thì được hết

/** Theo độ khó. also: độ khó sau cũng rơi những món này. */
export const DROPS = [
  { ticket: [119_747, 1], also: [[250_090, 3]] },
  { ticket: [119_748, 1], also: [[250_017, 2]] },
  { ticket: [119_749, 1], also: [[250_200, 5]] },
  { ticket: [119_750, 1], also: [[250_702, 20]] },
];

/** Rương khi gom đủ sao của một độ khó. Bạc và sức mạnh biến hình nhân với cấp của màn cuối. */
export const FULL_STAR = [
  { gift: 50, silver: 5000, transform: 20, items: [[250_120, 2], [250_041, 2], [119_749, 1]] },
  { gift: 100, silver: 8000, transform: 30, items: [[250_121, 2], [250_040, 1], [119_750, 1]] },
  { gift: 150, silver: 12_000, transform: 40, items: [[250_122, 1], [250_040, 2], [119_751, 1]] },
  { gift: 200, silver: 16_000, transform: 60, items: [[250_122, 3], [250_040, 3], [119_751, 2]] },
];
