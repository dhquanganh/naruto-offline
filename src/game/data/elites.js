/*
 * 11 phó bản tinh anh của game gốc, 84 cửa.
 *
 * Lấy từ file của người chơi: chỉ số từng cửa ở bảng 精英副本 trong config.xml, đối thủ là các quái 10000-10161 của bảng
 * 怪物属性 (xếp liền nhau theo phó bản, cuối mỗi nhóm là boss), tên và cấp mở trong hyzl.xml và huoyuedu.xml,
 * hạn thưởng gấp ba trong item.xml (vật phẩm 116001-116011), ai được mở khóa chiêu mộ ở cột dup1 của zhaomu.xml.
 * Phần tự đặt: mỗi cửa mấy đối thủ, độ khó, và cảnh nền của phó bản 7 tới 11.
 *
 * power: độ khó, chọn theo kết quả mô phỏng để đội nâng cấp đều tay qua được, càng về sau càng gắt.
 * background: số hình trong ui/dialog/elitedup/beijing, cũng là hình nền trận đấu.
 */
const FIRST_FOE = 10_000;
const FIRST_BONUS_ITEM = 116_001;
const RUIN = 'Hủy Diệt Làng Lá';

const rows = [
  { name: 'Kabuto', level: 25, bonusUntil: 40, foes: 8, background: 7, power: 0.8 },
  { name: 'Konohamaru', level: 35, bonusUntil: 40, foes: 10, background: 18, power: 0.65 },
  { name: 'Iruka', level: 45, bonusUntil: 50, foes: 16, background: 29, power: 0.65 },
  { name: 'Haku', level: 55, bonusUntil: 60, foes: 11, background: 34, power: 1.6 },
  { name: 'Zabuza', level: 65, bonusUntil: 70, foes: 20, background: 39, power: 1.85 },
  { name: 'Temari', level: 75, bonusUntil: 80, foes: 16, background: 44, power: 2.6 },
  { name: 'Kankuro', level: 80, bonusUntil: 82, foes: 18, background: 18, power: 3.3 },
  { name: `${RUIN} I`, level: 85, bonusUntil: 87, foes: 13, background: 29, power: 4 },
  { name: `${RUIN} II`, level: 90, bonusUntil: 92, foes: 17, background: 39, power: 4.1 },
  { name: `${RUIN} III`, level: 95, bonusUntil: 97, foes: 13, background: 29, power: 4.1 },
  { name: `${RUIN} IV`, level: 100, bonusUntil: 102, foes: 20, background: 44, power: 4.2 },
];

let next = FIRST_FOE;
/** foes: mã quái, người cuối là boss. bonusItem: vật phẩm báo còn được thưởng gấp ba, chỉ để hiện trong bảng. */
export const ELITES = rows.map((row, i) => {
  const foes = Array.from({ length: row.foes }, (_, n) => next + n);
  next += row.foes;
  return { ...row, id: i + 1, foes, bonusItem: FIRST_BONUS_ITEM + i };
});
