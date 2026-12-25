/*
 * Đại chiến Nhẫn giả. Chín làng, cấp mở và số ô mỏ lấy từ hình bản đồ của game; luật lấy từ các lời chú thích 820 tới 837 trong notice.xml;
 * khung giờ mỏ Thủ Lĩnh nhân 5 và nhân 8 nằm trong bảng dingshihuodong.xml.
 * Bản gốc giữ danh sách mỏ ở server nên phần tự đặt là: mỗi làng có những mỏ nào, ai trấn giữ, và lượng tài nguyên.
 */

/** hosts: mã nhẫn giả nổi tiếng giữ từng mỏ, theo thứ tự phải hạ. Cứ bốn mỏ thì mỏ cuối là mỏ Thủ Lĩnh. to: cấp của mỏ cuối. */
const VILLAGES = [
  { id: 1, name: 'Làng Cỏ', level: 60, to: 64, hosts: [1020, 1018, 1012, 18] },
  { id: 2, name: 'Làng Mưa', level: 65, to: 70, hosts: [20, 37, 103, 21] },
  { id: 3, name: 'Làng Âm Thanh', level: 71, to: 80, hosts: [5028, 1014, 908, 100] },
  { id: 4, name: 'Làng Thác Nước', level: 81, to: 84, hosts: [16, 17, 19, 48] },
  { id: 5, name: 'Làng Cát', level: 85, to: 89, hosts: [904, 903, 34, 15, 902, 11, 23, 42] },
  { id: 6, name: 'Làng Sương Mù', level: 90, to: 90, hosts: [901, 900, 13, 47, 12, 27, 22, 44] },
  { id: 7, name: 'Làng Mây', level: 91, to: 99, hosts: [907, 33, 30, 43, 38, 39, 24, 49] },
  { id: 8, name: 'Làng Đá', level: 100, to: 110, hosts: [14, 41, 40, 45, 25, 51, 28, 46] },
  { id: 9, name: 'Làng Lá', level: 100, to: 119, hosts: [905, 906, 102, 31, 36, 35, 53, 50] },
];
export const OPEN_LEVEL = VILLAGES[0].level;
const PER_PAGE = 4;

/** Mỏ thường luân phiên ba loại: bạc, bí kỹ, kinh nghiệm. */
export const KIND = { SILVER: 0, ARCANA: 1, EXP: 2 };

const pointsOf = (village) => village.hosts.map((host, i) => ({
  id: village.id * 100 + i + 1,
  village: village.id,
  before: i ? village.id * 100 + i : 0, // mỏ phải hạ trước
  host,
  level: Math.round(village.level + ((village.to - village.level) * i) / Math.max(1, village.hosts.length - 1)),
  boss: i % PER_PAGE === PER_PAGE - 1,
  kind: i % Object.keys(KIND).length,
}));

export const WAR_VILLAGES = VILLAGES.map((v) => ({ ...v, points: pointsOf(v) }));
export const WAR_POINTS = new Map(WAR_VILLAGES.flatMap((v) => v.points).map((p) => [p.id, p]));

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const HOLD_HOURS = 4; // mỗi mỏ giữ tối đa bốn giờ, mỗi giờ nhận tài nguyên một lần
export const PROTECT_MS = 15 * MINUTE; // vừa chiếm thì chưa ai cướp được
export const PEACE_MS = 15 * MINUTE; // mỗi lệnh Triệu hồi Hòa bình

export const TOKEN_MAX = 20;
export const TOKEN_HOURS = [11, 16, 20]; // hồi đầy lệnh tấn công
export const SLOT_PRICES = [0, 50, 100, 200, 400]; // nguyên bảo để mở từng ô mỏ
export const DAILY_USES = 10; // số bình phòng thủ và số lệnh tấn công được dùng thêm mỗi ngày
export const HEAL = 30; // phần trăm mỗi bình

/** Máu đi thách đấu mỗi ngày: 50% cộng thêm theo hạng của từng đồng đội. */
export const BASE_LIFE = 50;
export const LIFE_BY_RANK = { 3: 2, 4: 5, 5: 10, 6: 25, 7: 40, 8: 40 };

export const WAR_ITEMS = { LIFE: 259_201, TOKEN: 259_202, DEFENCE: 259_203, PEACE: 119_080, WAR: 119_081 };
/** Cuộn nâng cấp đồng hành ở mỏ Thủ Lĩnh, theo cấp mỏ. */
export const SCROLLS = [[100, 250_503], [80, 250_502], [0, 250_501]];
