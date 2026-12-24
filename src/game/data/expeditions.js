/*
 * Bảy chiến dịch của game gốc, mỗi chiến dịch ba độ khó.
 *
 * Lấy từ file của người chơi: tên, cấp mở (hyzl.xml), máu tốn khi vào (vật phẩm 116401-116404), hạn cấp và số Ngọc xanh thưởng thêm
 * (116501-116515), quà qua lần đầu (251001-251033), quái của từng độ khó (bảng 怪物属性, các nhóm 100000-101130), và bản đồ của hai
 * chiến dịch đầu: Làng Lá (2001-2030) và sa mạc (2031-2055), ghép thành lưới 5 cột đúng như bản đồ nhỏ trong game.
 * Phần tự đặt: launcher chỉ có vài mảnh của hai lưới đó nên đường đi ngắn hơn bản gốc; năm chiến dịch sau dùng lại bản đồ của các ải
 * cùng câu chuyện; tên và cấp mở của chiến dịch 6 và 7 (bảng chỉ có hình và quái); cách chia quái thành từng toán.
 *
 * foes: mã quái đầu tiên của từng độ khó, count: số quái. maps: [thư mục hình, ô trên bản đồ nhỏ].
 */
const rows = [
  {
    id: 1, group: 1, name: 'Trận chiến Konoha', level: 40, foes: [100_000, 100_100, 100_200], count: 30, cost: [2, 3, 4], costItem: 116_401,
    gifts: [251_001, 251_002, 251_003], before: [42, 45, 50], jade: 50, maps: [[2002, 1], [2004, 3], [2008, 7], [2013, 12], [2019, 18]],
  },
  {
    id: 2, group: 1, name: 'Sa mạc bóng tối', level: 51, foes: [100_301, 100_401, 100_501], count: 32, cost: [4, 5, 6], costItem: 116_402,
    gifts: [251_011, 251_012, 251_013], before: [52, 55, 60], jade: 60, maps: [[2031, 0], [2036, 5], [2037, 6], [2042, 11], [2043, 12]],
  },
  {
    id: 3, group: 2, name: 'Ấn chú nguyền rủa của Sasuke', level: 61, foes: [100_600, 100_650, 100_700], count: 20, cost: [6, 8, 10], costItem: 116_403,
    gifts: [251_021, 251_022, 251_023], before: [62, 65, 70], jade: 70, maps: [[40, 0], [39, 1], [38, 6], [43, 7], [44, 12]],
  },
  {
    id: 4, group: 2, name: 'Thế giới ảo ảnh', level: 71, foes: [100_800, 100_850, 100_900], count: 15, cost: [10, 15, 20], costItem: 116_404,
    gifts: [251_031, 251_032, 251_033], before: [72, 75, 80], jade: 80, maps: [[41, 0], [43, 5], [45, 6], [31, 11], [32, 12]],
  },
  {
    id: 5, group: 3, name: 'Bí ẩn Làng Âm Thanh', level: 81, foes: [101_000, 101_050, 101_100], count: 31, cost: [10, 15, 20], costItem: 116_404,
    gifts: [], before: [85, 85, 90], jade: 80, maps: [[46, 0], [47, 1], [11, 6], [42, 11], [48, 12]],
  },
  {
    id: 6, group: 3, name: 'Lục Đạo', level: 91, foes: [101_201, 101_217, 101_233], count: 16, cost: [10, 15, 20], costItem: 116_404,
    gifts: [], before: [], jade: 0, maps: [[36, 0], [41, 1], [42, 6], [10, 7], [48, 12]],
  },
  {
    id: 7, group: 4, name: 'Chuyển hóa', level: 101, foes: [101_301, 101_323, 101_345], count: 22, cost: [10, 15, 20], costItem: 116_404,
    gifts: [], before: [], jade: 0, maps: [[44, 0], [45, 1], [43, 6], [31, 7], [38, 12]],
  },
];
export const DIFFICULTIES = ['Thường', 'Khó', 'Vực sâu'];
const SQUADS_PER_MAP = 2;
const FIRST_MAP_NO = 6000;
const FIRST_BONUS_ITEM = 116_501;

const SQUAD_MAX = 3; // màn hình trận đấu có chỗ cho ba người mỗi bên

/** Chia đều quái thành các toán theo thứ tự trong bảng. Dư thì bỏ vài quái đầu, vì boss xếp ở cuối. */
function squadsOf(first, count, squads) {
  const size = Math.min(SQUAD_MAX, Math.floor(count / squads));
  const start = first + count - size * squads;
  return Array.from({ length: squads }, (_, i) => Array.from({ length: size }, (__, k) => start + i * size + k));
}

export const EXPEDITIONS = rows.map((row, i) => {
  const { foes, ...rest } = row;
  const perMap = Math.min(SQUADS_PER_MAP, Math.floor(row.count / row.maps.length / 2)) || 1; // mỗi toán ít nhất hai người
  return {
    ...rest,
    maps: row.maps.map(([res, seq], step) => ({ res, seq, no: FIRST_MAP_NO + row.id * 10 + step, key: `expedition_${row.id}_${step}` })),
    /** Theo độ khó: các toán quái, mỗi bản đồ perMap toán. */
    squads: foes.map((first) => squadsOf(first, row.count, row.maps.length * perMap)),
    perMap,
    bonusItems: row.before.map((_, level) => FIRST_BONUS_ITEM + i * DIFFICULTIES.length + level),
  };
});

/** Loại bản đồ của chiến dịch theo client. */
const EXPEDITION_UI = 6;
/** Các khu của chiến dịch, dạng giống PLACES trong world.js. */
export const EXPEDITION_PLACES = Object.fromEntries(EXPEDITIONS.flatMap((e) =>
  e.maps.map((m, step) => [m.key, { no: m.no, name: `${e.name} (${step + 1}/${e.maps.length})`, res: m.res, ui: EXPEDITION_UI, spawn: [8, 10], expedition: { id: e.id, step } }])));
