import { UI } from './quests.js';

/*
 * Thành tựu. Mã, điều kiện, mốc, điểm và thưởng lấy từ bảng chengjiu.xml của game; bảng đó chỉ có tiếng Trung nên tên và mô tả dịch lại.
 * Khác bản gốc:
 *   - bỏ những mục cần người chơi khác (bạn bè, bang hội, ăn trộm rau) hoặc hệ thống không còn trong client (ba trò chơi nhỏ, mở rộng túi);
 *   - vài chuỗi xui gần như không thể xảy ra với tỉ lệ của bản offline thì đổi thành tổng số lần (1633, 1634, 1692, 1693);
 *   - bản offline có 167 nhiệm vụ chính nên mốc 200 giảm còn 160 (1010); phó bản tinh anh chia khác nên năm mục 1020-1060 chọn lại.
 *
 * by: lấy tiến độ từ đâu. Chuỗi là tên một bộ đếm; mảng [tên, tham số] là một hàm trong SOURCES của achievements.js.
 * panel: bảng mở ra khi bấm vào dòng theo dõi.
 */
export const OPEN_LEVEL = 10; // mới chơi thì để dành chỗ cho nhiệm vụ cốt truyện

const row = (panel) => ([id, name, desc, goal, points, exp, silver, by]) => ({ id, name, desc, goal, points, exp, silver, by, panel });
const M = 1_000_000;
const K = 1000;

export const ACHIEVEMENTS = [
  {
    key: 'story', name: 'Cốt truyện',
    list: [
      [1, 'Rừng Thí Luyện', 'Qua hết các ải của chương Rừng Thí Luyện', 1, 10, 50 * K, 10 * K, ['chapter', 10]],
      [5, 'Sóng Quốc', 'Qua hết các ải của chương Sóng Quốc', 1, 10, 100 * K, 50 * K, ['chapter', 11]],
      [10, 'Kỳ thi Chunin', 'Qua hết các ải của chương Kỳ Thi Chunin', 1, 10, 200 * K, 100 * K, ['chapter', 13]],
      [11, 'Vụ ám sát lãnh chúa', 'Thắng ải Lối Vào Đấu Trường 3 lần', 3, 10, 150 * K, 150 * K, 'stage:164'],
      [15, 'Hủy diệt Làng Lá', 'Qua hết các ải của chương Hủy Diệt Làng Lá', 1, 10, 300 * K, 200 * K, ['chapter', 14]],
      [16, 'Đẩy lùi Nhất Vĩ', 'Hạ Shukaku ở Rừng Chết (6) 3 lần', 3, 10, 250 * K, 150 * K, 'stage:188'],
      [20, 'Tìm kiếm Tsunade', 'Qua hết các ải của chương Tìm Kiếm Tsunade', 1, 10, 500 * K, 300 * K, ['chapter', 19]],
      [21, 'Đẩy lùi Orochimaru', 'Hạ Orochimaru ở Tàn Tích Lâu Đài (6) 5 lần', 5, 10, 350 * K, 200 * K, 'stage:217'],
      [25, 'Sasuke bỏ đi', 'Qua hết các ải của chương Sasuke Bỏ Đi', 1, 10, 800 * K, 500 * K, ['chapter', 22]],
      [26, 'Đẩy lùi Kidomaru', 'Hạ Kidomaru ở Rừng Lạc Lối (4) 5 lần', 5, 10, 450 * K, 200 * K, 'stage:243'],
      [27, 'Đẩy lùi Tayuya', 'Hạ Tayuya ở Rừng Lạc Lối (8) 5 lần', 5, 10, 450 * K, 200 * K, 'stage:247'],
      [30, 'Ảo cảnh đồng thuật', 'Qua hết các ải của chương Ảo Cảnh Đồng Thuật', 1, 10, M, 200 * K, ['chapter', 23]],
      [31, 'Phá ảo cảnh I', 'Hạ Zabuza ở Rừng Rậm Konoha (8) 5 lần', 5, 10, 600 * K, 200 * K, 'stage:258'],
      [32, 'Phá ảo cảnh II', 'Hạ Baki ở Rừng Chết (8) 5 lần', 5, 10, 600 * K, 200 * K, 'stage:268'],
    ].map(row(UI.CHAPTER)),
  },
  {
    key: 'training', name: 'Tu luyện',
    list: [
      ...[
        [500, 'Cấp 40 rồi!', 'Nhân vật đạt cấp 40', 40, 10, 200 * K, 100 * K, ['level']],
        [510, 'Cấp 50 rồi!', 'Nhân vật đạt cấp 50', 50, 10, 300 * K, 200 * K, ['level']],
        [520, 'Cấp 60 rồi!', 'Nhân vật đạt cấp 60', 60, 10, 500 * K, 300 * K, ['level']],
        [530, 'Cấp 70 rồi!', 'Nhân vật đạt cấp 70', 70, 10, 800 * K, 500 * K, ['level']],
        [540, 'Cấp 80 rồi!', 'Nhân vật đạt cấp 80', 80, 10, 1.6 * M, M, ['level']],
        [550, 'Cấp 90 rồi!', 'Nhân vật đạt cấp 90', 90, 10, 3.2 * M, 2 * M, ['level']],
        [560, 'Cấp 100 rồi!', 'Nhân vật đạt cấp 100', 100, 10, 4.8 * M, 4 * M, ['level']],
        [1000, 'Người làm nhiệm vụ I', 'Hoàn thành 100 nhiệm vụ chính', 100, 10, 300 * K, 100 * K, ['mainQuests']],
        [1010, 'Người làm nhiệm vụ II', 'Hoàn thành 160 nhiệm vụ chính', 160, 20, 800 * K, 100 * K, ['mainQuests']],
      ].map(row(UI.ROLE)),
      ...[
        [1020, 'Nhẫn giả trưởng thành', 'Qua trọn phó bản tinh anh Kabuto', 1, 10, 100 * K, 50 * K, ['elite', 1]],
        [1030, 'Bài thi của Iruka', 'Qua trọn phó bản tinh anh Iruka', 1, 10, 200 * K, 100 * K, ['elite', 3]],
        [1040, 'Quỷ nhân làng Sương Mù', 'Qua trọn phó bản tinh anh Zabuza', 1, 10, 300 * K, 200 * K, ['elite', 5]],
        [1050, 'Con rối làng Cát', 'Qua trọn phó bản tinh anh Kankuro', 1, 10, 500 * K, 300 * K, ['elite', 7]],
        [1060, 'Giữ vững Làng Lá', 'Qua trọn phó bản tinh anh Hủy Diệt Làng Lá IV', 1, 10, 800 * K, 500 * K, ['elite', 11]],
      ].map(row(UI.ELITE)),
      ...[
        [1500, 'Bảo vệ Konoha I', 'Qua Trận chiến Konoha, độ khó đầu', 1, 10, 100 * K, 50 * K, ['expedition', '1-0']],
        [1501, 'Bảo vệ Konoha II', 'Qua Trận chiến Konoha, độ khó thứ hai', 1, 15, 200 * K, 100 * K, ['expedition', '1-1']],
        [1502, 'Bảo vệ Konoha III', 'Qua Trận chiến Konoha, độ khó cao nhất', 1, 20, 300 * K, 150 * K, ['expedition', '1-2']],
        [1503, 'Sa mạc cháy bỏng I', 'Qua Sa mạc bóng tối, độ khó đầu', 1, 10, 200 * K, 100 * K, ['expedition', '2-0']],
        [1504, 'Sa mạc cháy bỏng II', 'Qua Sa mạc bóng tối, độ khó thứ hai', 1, 15, 400 * K, 150 * K, ['expedition', '2-1']],
        [1505, 'Sa mạc cháy bỏng III', 'Qua Sa mạc bóng tối, độ khó cao nhất', 1, 20, 600 * K, 200 * K, ['expedition', '2-2']],
        [1506, 'Chiến dịch số một', 'Qua chiến dịch với ít nhất 80 điểm, 5 lần', 5, 30, M, 500 * K, 'greatExpedition'],
      ].map(row(UI.EXPEDITION)),
      ...[
        [1600, 'Đồng đội hạng C', 'Có vĩnh viễn một đồng đội từ hạng C', 1, 10, 100 * K, 50 * K, ['mates', 0]],
        [1601, 'Đồng đội hạng B', 'Có vĩnh viễn một đồng đội từ hạng B', 1, 10, 200 * K, 200 * K, ['mates', 1]],
        [1602, 'Đồng đội hạng A', 'Có vĩnh viễn một đồng đội từ hạng A', 1, 20, 300 * K, 300 * K, ['mates', 2]],
        [1603, 'Đồng đội hạng S', 'Có vĩnh viễn một đồng đội từ hạng S', 1, 30, M, M, ['mates', 3]],
        [1620, 'Đội hai người', 'Ra trận cùng một đồng đội', 1, 10, 10 * K, 10 * K, 'squad:2'],
        [1621, 'Đội ba người', 'Ra trận cùng hai đồng đội', 1, 10, 10 * K, 10 * K, 'squad:3'],
      ].map(row(UI.RECRUIT)),
    ],
  },
  {
    key: 'growth', name: 'Bồi dưỡng',
    list: [
      ...[
        [1630, 'Kết ấn sơ thành', 'Hoàn thành một lần kết ấn ba sao', 1, 10, 20 * K, 20 * K, 'gesture:3'],
        [1631, 'Kết ấn đại thành', 'Hoàn thành một lần kết ấn năm sao', 1, 20, 100 * K, 100 * K, 'gesture:5'],
        [1632, 'Thuần thục', 'Kết trúng ấn 3 lượt liên tiếp', 3, 10, 50 * K, 50 * K, 'gestureHits'],
        [1633, 'Đội sổ', 'Kết trượt ấn tổng cộng 50 lượt', 50, 10, 50 * K, 50 * K, 'gestureMiss'],
        [1634, 'Siêu đội sổ', 'Kết trượt ấn tổng cộng 200 lượt', 200, 20, 50 * K, 50 * K, 'gestureMiss'],
      ].map(row(UI.GESTURE)),
      ...[
        [1650, 'Ồ, hai kỹ năng', 'Có 2 kỹ năng', 2, 10, 200 * K, 100 * K, ['skills']],
        [1651, 'Ồ, ba kỹ năng', 'Có 3 kỹ năng', 3, 10, M, 200 * K, ['skills']],
        [1652, 'Ồ, bốn kỹ năng', 'Có 4 kỹ năng', 4, 10, 2 * M, 400 * K, ['skills']],
        [1653, 'Cấm thuật', 'Học được một cấm thuật', 1, 20, 3 * M, 600 * K, ['arts']],
        [1654, 'Tinh hoa nhẫn pháp', 'Có một kỹ năng đạt cấp cao nhất', 1, 30, 500 * K, 100 * K, ['topSkill']],
      ].map(row(UI.SKILL)),
      ...[
        [1670, 'Ngọc cấp ba', 'Khảm một viên ngọc từ cấp 3', 1, 10, 50 * K, 10 * K, ['gem', 3]],
        [1671, 'Ngọc cấp năm', 'Khảm một viên ngọc từ cấp 5', 1, 10, 200 * K, 50 * K, ['gem', 5]],
        [1672, 'Ngọc cấp bảy', 'Khảm một viên ngọc từ cấp 7', 1, 10, 500 * K, 100 * K, ['gem', 7]],
        [1673, 'Cả đội ngọc cấp ba', 'Ba người ra trận đều mang ngọc từ cấp 3', 3, 10, 150 * K, 100 * K, ['gemTeam', 3]],
        [1674, 'Cả đội ngọc cấp năm', 'Ba người ra trận đều mang ngọc từ cấp 5', 3, 10, 600 * K, 200 * K, ['gemTeam', 5]],
        [1675, 'Cả đội ngọc cấp bảy', 'Ba người ra trận đều mang ngọc từ cấp 7', 3, 10, 1.5 * M, 500 * K, ['gemTeam', 7]],
      ].map(row(UI.GEM)),
      ...[
        [1690, 'Số đỏ', 'Luyện được 5 tinh thể hạng S trong một ngày', 5, 20, 200 * K, 50 * K, 'crystalS'],
        [1691, 'Luyện đủ bộ', 'Luyện ra đủ 6 loại tinh thể', 6, 20, 200 * K, 50 * K, 'crystalKinds'],
        [1692, 'Vận đen', 'Luyện hỏng tổng cộng 50 tinh thể', 50, 10, 100 * K, 50 * K, 'crystalBroken'],
        [1693, 'Không muốn sống nữa', 'Luyện hỏng tổng cộng 200 tinh thể', 200, 10, 100 * K, 50 * K, 'crystalBroken'],
        [1694, 'Cổng bậc ba', 'Có một cổng bát môn đạt bậc 3', 3, 10, 50 * K, 50 * K, ['gate']],
        [1695, 'Cổng bậc sáu', 'Có một cổng bát môn đạt bậc 6', 6, 10, 200 * K, 200 * K, ['gate']],
        [1696, 'Cổng bậc cao nhất', 'Có một cổng bát môn đạt bậc cao nhất', 1, 20, M, M, ['gateTop']],
      ].map(row(UI.GATES)),
    ],
  },
  {
    key: 'events', name: 'Hoạt động',
    list: [
      ...[
        [1730, 'Chiêu tài thử vận', 'Chiêu tài 1 lần', 1, 10, 10 * K, 10 * K, 'cat'],
        [1731, 'Ồ, bạc!', 'Chiêu tài 10 lần', 10, 10, 100 * K, 100 * K, 'cat'],
        [1732, 'Ồ, Thần Tài!', 'Chiêu tài 100 lần', 100, 20, 500 * K, 500 * K, 'cat'],
      ].map(row(UI.FORTUNE_CAT)),
      ...[
        [1740, 'Say mê tìm kho báu', 'Đưa thuyền về bến 200 lần', 200, 20, 500 * K, 500 * K, 'escort'],
        [1741, 'Ác mộng của thợ săn kho báu', 'Cướp thuyền thành công 200 lần', 200, 20, 500 * K, 500 * K, 'rob'],
        [1743, 'Tên cướp xui xẻo', 'Cướp thuyền thất bại 10 lần liên tiếp', 10, 10, 100 * K, 100 * K, 'robLoss'],
        [1744, 'Chuyến đi hoàn hảo', 'Ba chuyến liên tiếp không bị cướp', 3, 10, 100 * K, 100 * K, 'cleanEscort'],
      ].map(row(UI.ESCORT)),
      ...[
        [1750, 'Kết liễu Shukaku', 'Đánh đòn cuối hạ Shukaku ở Hoang mạc Lục Đạo', 1, 30, 500 * K, 500 * K, 'shukakuKill'],
        [1751, 'Đối đầu Shukaku', 'Gây tổng sát thương bằng 3% máu Shukaku trong một lượt', 3, 10, 100 * K, 100 * K, 'shukakuDamage'],
        [1752, 'Hồi sinh tại chỗ', 'Dùng hồi sinh ngay một lần khi đánh boss', 1, 10, 50 * K, 50 * K, 'revive'],
        [1753, 'Khắc tinh của Shukaku', 'Tham gia Hoang mạc Lục Đạo 50 lần', 50, 20, 500 * K, 500 * K, 'desert'],
        [1754, 'Binh lương hoàn', 'Dùng binh lương hoàn một lần khi đánh boss', 1, 10, 50 * K, 50 * K, 'bossPotion'],
      ].map(row(UI.CLOCK)),
      ...[
        [1760, 'Càng thua càng đánh', 'Thua 10 trận đấu trường liên tiếp', 10, 10, 50 * K, 50 * K, 'arenaLosses'],
        [1761, 'Một trận thắng', 'Thắng một trận đấu trường', 1, 10, 50 * K, 50 * K, 'arenaWins'],
        [1762, 'Vô địch thiên hạ', 'Thắng 10 trận đấu trường liên tiếp', 10, 10, 50 * K, 50 * K, 'arenaStreak'],
        [1763, 'Tinh anh nhẫn giả', 'Nhận thưởng hạng 100 trở lên của đấu trường', 1, 10, 50 * K, 50 * K, 'arenaTop100'],
        [1764, 'Truy nã hạng S', 'Hạ một người đang bị truy nã ở đấu trường', 1, 10, 50 * K, 50 * K, 'arenaWanted'],
      ].map(row(UI.ARENA)),
    ],
  },
  {
    key: 'farm', name: 'Nông trại',
    list: [
      [1790, 'Chăm chỉ trồng rau', 'Gieo hạt 100 lần', 100, 10, 100 * K, 100 * K, 'farm:2'],
      [1792, 'Bậc thầy nhổ cỏ', 'Nhổ cỏ 50 lần', 50, 10, 100 * K, 100 * K, 'farm:5'],
      [1793, 'Bậc thầy tưới nước', 'Tưới nước 50 lần', 50, 10, 100 * K, 100 * K, 'farm:3'],
      [1794, 'Bậc thầy bắt sâu', 'Bắt sâu 50 lần', 50, 10, 100 * K, 100 * K, 'farm:4'],
      [1795, 'Thu hoạch thần tốc', 'Cho cây chín ngay một lần', 1, 10, 100 * K, 100 * K, 'farmHurry'],
      [1796, 'Tiểu địa chủ', 'Có 3 ô đất', 3, 10, 100 * K, 100 * K, ['fields']],
      [1797, 'Đại địa chủ', 'Có 6 ô đất', 6, 20, 300 * K, 300 * K, ['fields']],
      [1798, 'Vua đất đai', 'Có 9 ô đất', 9, 30, 900 * K, 900 * K, ['fields']],
    ].map(row(UI.FARM)),
  },
  {
    key: 'special', name: 'Đặc biệt',
    list: [
      [2030, 'Tích tiểu thành đại', 'Kiếm được tổng cộng 100 triệu bạc', 100 * M, 20, 500 * K, 500 * K, 'earned:silver'],
      [2031, 'Của trời cho', 'Nhận được tổng cộng 1.000 phiếu', 1000, 20, 500 * K, 500 * K, 'earned:gift'],
      [2050, 'Đức cao vọng trọng', 'Nhận được tổng cộng 100.000 uy danh', 100 * K, 20, 500 * K, 500 * K, 'earned:fame'],
      [2051, 'Đại chiến bốn phương', 'Đạt danh hiệu Jonin ở đấu trường', 1, 20, 100 * K, 100 * K, ['arenaTitle', 3004]],
      [2053, 'Đồng đội hùng mạnh', 'Có vĩnh viễn 10 đồng đội', 10, 20, 500 * K, 500 * K, ['allMates']],
      [2080, 'Bảy mươi hai phép biến hóa', 'Biến hình thành 10 người khác nhau', 10, 20, 500 * K, 500 * K, 'forms'],
      [2081, 'Bậc thầy biến hình', 'Tiến hóa 10 hình biến hình', 10, 20, 500 * K, 500 * K, ['evolved']],
    ].map(row(UI.ROLE)),
  },
];
