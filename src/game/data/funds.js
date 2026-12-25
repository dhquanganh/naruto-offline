/*
 * Quỹ trưởng thành và Quỹ ngày lễ: mua một gói bằng nguyên bảo, rồi nhận lại phiếu theo từng mốc. Bảng của client có hai gói, mỗi gói tối đa
 * tám mốc. Giá và mức hoàn là ƯỚC LƯỢNG, số gốc chỉ có trên server của nhà phát hành.
 */
export const GROWTH_FROM = 10; // cấp nhân vật để thấy nút

/** need: cấp nhân vật. */
export const GROWTH_PLANS = [
  { id: 1, name: 'Quỹ Thượng nhẫn', price: 500, prizes: [[20, 100], [30, 120], [40, 150], [50, 180], [60, 200], [70, 220], [80, 250], [90, 280]] },
  { id: 2, name: 'Quỹ Hokage', price: 2000, prizes: [[30, 500], [45, 700], [60, 900], [70, 1000], [80, 1100], [90, 1200], [100, 1300], [110, 1300]] },
];
/** need: số ngày đăng nhập kể từ hôm mua. */
export const HOLIDAY_PLANS = [
  { id: 1, name: 'gói nhỏ', price: 200, prizes: [[1, 50], [2, 50], [3, 60], [4, 60], [5, 80], [6, 100]] },
  { id: 2, name: 'gói lớn', price: 1000, prizes: [[1, 250], [2, 250], [3, 300], [4, 350], [5, 400], [6, 450], [7, 500]] },
];
