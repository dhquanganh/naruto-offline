/*
 * Trại chiêu mộ. Đợt mở, ba người trên thẻ lớn, giá của họ, danh sách trong Sách nhẫn giả và giá hạng SS lấy đúng theo server gốc đợt 16-30/12/2026
 * (ảnh chụp của người chơi và những ảnh thẻ mà client đã tải). Giá hạng A, S, phần giảm khi đủ đồng đội và số cuộn rơi là ƯỚC LƯỢNG.
 */
export const CAMP_ITEM = 119_736; // Cuộn S-Shinobi
const HEROES = 9; // từ mã này trở xuống là nhân vật chính

export const CAMP_SEASON = { first: new Date(2026, 11, 16).getTime(), days: 14 };

const [S, SS, SSS] = [6, 7, 8];
/** Ba thẻ lớn, mỗi đợt lấy người kế tiếp trong pool: ba Hokage và Obito, một người hạng SSS, một Kage đời Tứ. rank: bảng của game không có ai trong pool thì lấy người hạng này. */
export const CAMP_STARS = [
  { cost: 250_000, rank: SS, pool: [36, 27, 35, 33] },
  { cost: 500_000, rank: SSS, pool: [47, 52, 43, 50, 45, 51, 49, 42, 28, 46, 44, 48, 53] },
  { cost: 200_000, rank: S, pool: [25, 22, 23, 24, 26] },
];

/** Sách nhẫn giả theo thứ tự của bản gốc: [giá, mã những người giá đó]. */
const BOOK = [
  [3000, [902, 905, 906, 907, 908, 1015]],
  [10_000, [100, 101, 102, 103]],
  [30_000, [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 29, 30, 31, 32, 34, 37, 38, 39, 40, 41]],
];

/** Những người có ảnh thẻ gốc, để dựng thẻ cho người không có. Thêm năm người hạng B, trong sách không bày. */
export const CARD_SAMPLES = [...BOOK.flatMap(([, ids]) => ids), 1013, 1014, 1016, 1017, 1018];

/** goldPerScroll: bù chừng ấy nguyên bảo thì được hoàn một cuộn, ghi trong lời hướng dẫn của client. kinRate: giá khi đã có đủ đồng đội cần có so với giá trên thẻ. */
export function campDefaults({ ninjas }) {
  const book = BOOK.flatMap(([cost, ids]) => ids.filter((id) => ninjas.has(id)).map((ninja) => ({ ninja, cost })));
  return {
    level: 40, goldPerScroll: 5, kinRate: 0.8, dropChance: 0.5, dropCount: 200, bossCount: 1000,
    stars: CAMP_STARS.map(({ cost }) => ({ ninja: 0, cost })),
    book: book.length ? book : [{ ninja: [...ninjas.keys()].find((id) => id > HEROES), cost: 30_000 }], // sách không được để trống
  };
}
