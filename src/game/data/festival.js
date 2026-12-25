/*
 * Cửa hàng sự kiện. 24 sự kiện, hàng, giá và số lượng đều nằm trong bảng npcsell của game (guoqingMMH và VIPnshopMMH: tháng MM, nửa H).
 * Bản gốc đổi mỗi nửa tháng; bản này mỗi tuần một sự kiện, sang thứ Hai thì tự chuyển, hết 24 cái thì quay lại từ đầu.
 * Nơi rơi tiền sự kiện lấy từ mô tả vật phẩm của game: cốt truyện, càn quét, chiến dịch, sự kiện, phó bản, và mua bằng nguyên bảo.
 * Số lượng mỗi nơi là ƯỚC LƯỢNG: chơi đều mỗi ngày thì một tuần được chừng 10.000 tới 15.000.
 */

/** Tuần bắt đầu từ thứ Hai 21/12/2026 là sự kiện cuối năm. Mọi tuần khác tính từ mốc này. */
export const ANCHOR = { monday: new Date(2026, 11, 21), code: '122' };

export const VIP_TIERS = [9, 6, 4]; // trang VIP của game chia ba bậc

/** Hoa chỉ để tặng bạn bè; hai mã kinh nghiệm VIP bán giá gần như cho không, là hàng thử của server gốc. */
export const LEFT_OUT = [295_147, 295_148, 295_149, 1997, 1998];

export const COUPON = 250_055;
export const COUPONS_PER_BADGE = 15_000; // ghi trong mô tả phiếu
export const COIN_PRICE = 2; // nguyên bảo cho một đồng tiền sự kiện
export const COIN_STOCK = 3000;
export const COINS_PER_TOP_UP = 0.5; // nạp nguyên bảo cũng được tặng tiền sự kiện

/** Số tiền sự kiện nhận được ở từng nơi. */
export const COINS = {
  LOGIN: 100,
  ONLINE: [20, 30, 40, 60, 80, 120], // theo từng món quà online
  ACTIVITY: [20, 30, 50, 70, 100, 150], // theo từng mốc điểm hoạt động
  STAGE_FIRST: 30, STAGE: 8, // ải cốt truyện, cả đánh lẫn càn quét
  ELITE: 8, RAID: 8, TOWER: 6,
  BOSS_ROUND: 20, // cộng thêm khi hạ boss cuối của ải, phó bản, và cứ mười tầng tháp
  EXPEDITION: [60, 90, 130], // theo độ khó
  BOSS_KILL: 350, // boss thế giới, nhận cùng thư thưởng khi boss bị hạ
  ARENA_WIN: 15, ARENA_LOSS: 5,
  ESCORT: 25, ROB: 10,
};

export const JADE = 119_789; // Ngọc bội ba tầng, tiền đổi Quà Cầu
export const JADES = { ELITE_PASS: 5, EXPEDITION: 10, BOSS_KILL: 30 };
