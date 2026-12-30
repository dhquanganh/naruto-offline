/*
 * Hai sự kiện boss trong bảng mở bằng icon đồng hồ. Giờ mở và cặp boss của từng lượt nằm ở bảng dingshihuodong.xml, chỉ số từng
 * cấp ở bảng 世界boss trong config.xml; giá thuốc, hồi sinh, dịch chuyển và thưởng hạ boss lấy từ lời thoại của game (notice.xml).
 * Phần tự đặt: mỗi ngày được tự triệu hồi thêm một lần, và lượng máu.
 */
/**
 * Máu và sức mặc định, sửa được ở trang quản lý. hp: máu mỗi con, như nhau với mọi server. Công và thủ tính theo người mạnh nhất server (bossStats
 * trong formulas.js) rồi nhân thêm chừng này; rate: cộng thẳng vào chính xác, bạo kích, dẻo dai và xuyên phá.
 * Đo với các số này: đội nâng hết mức và đủ mọi bùa mất chừng năm chục trận mỗi con, đội hết mức mà không bùa thì chừng hai trăm rưỡi.
 */
export const BOSS_TUNING = { hp: 10_000_000_000, attack: 2.5, defense: 1.5, rate: 0.2 };
export const SUMMON_MINUTES = 30;
export const BOSS_LEVELS = [30, 120];
export const OPEN_LEVEL = 30;
/** Boss bỏ chạy bằng nhẫn thuật không gian khi máu xuống dưới từng mốc này (phần trăm). */
export const FLEE_AT = [50, 30, 20, 10];
export const PRICE = { POTION: 5, REVIVE: 5, JUMP: 1 };

const DESERT_UI = 5;
const HIDEOUT_UI = 9;
const TAILED_SHARDS = Array.from({ length: 9 }, (_, i) => 21_609 + i * 100); // tinh linh Nhất Vĩ tới Cửu Vĩ, 30 cái ghép thành khế ước

/**
 * mapId: cột mapid trong dingshihuodong.xml. spots: những chỗ boss có thể đứng, tính bằng ô. toughness: sức chịu đòn trừ theo
 * phần trăm máu, và phần bạc với uy danh, so với boss hoang mạc. reward: thưởng khi hạ mỗi con. transformRanks: sức mạnh biến hình theo hạng sát thương, từ hạng cuối trong danh sách trở đi thì như nhau.
 * mobs: quái nhỏ đi lại trên bản đồ, xem DESERT_MOBS.
 * loot: { fixed: [[mã, số lượng]], pick: rơi ngẫu nhiên một trong những mã này }.
 * Boss nào ra trong lượt nào thì tìm theo tên ghi trong bảng; tự triệu hồi thì mỗi ngày một cặp khác nhau.
 */
/**
 * Quái ở Hoang mạc Lục Đạo: nhóm "Lục Đạo: ..." trong bảng quái gốc, mỗi bậc cấp một nhân vật. Client có luật riêng cho chúng: đi ngang qua thì không sao,
 * bấm vào mới đánh, còn chạm Shukaku là vào trận. Bảng gốc không ghi số con, chỗ đứng và phần thưởng nên các số ở đây là tự đặt.
 */
const REVIVE_FRUIT = 119_004; // dùng để hồi sinh ngay trong hoang mạc
const DESERT_MOBS = {
  ids: Array.from({ length: 13 }, (_, i) => 8000 + i), count: 12, kinds: 5, above: 9, backSeconds: 45,
  reward: { transform: 50 }, drops: [{ chance: 0.25, ids: [REVIVE_FRUIT] }, { chance: 0.15, ids: TAILED_SHARDS }],
};
export const REVIVE_ITEM = REVIVE_FRUIT;

export const BOSS_EVENTS = {
  desert: {
    name: 'Hoang mạc Lục Đạo', mapId: 18, place: 'desert', mobs: DESERT_MOBS, toughness: 1, defaultBosses: ['Shukaku'],
    spots: [[30, 22], [70, 26], [50, 60], [76, 70], [24, 66]],
    reward: { silver: 5_000_000 }, transformRanks: [20_000, 16_000, 13_000, 11_000, 9000, 7500, 6000, 5000, 4000, 3000, 2000], loot: { fixed: [[250_040, 2], [250_041, 2], [119_738, 1]], pick: TAILED_SHARDS, pickCount: 5 },
  },
  akatsuki: {
    name: 'Căn cứ Akatsuki', mapId: 730, place: 'hideout', toughness: 0.65, defaultBosses: ['Itachi', 'Kisame'],
    spots: [[22, 9], [14, 12], [26, 14], [17, 8], [10, 10]],
    reward: { exp: 10_000_000, silver: 2_000_000, transform: 2000 }, loot: { fixed: [[250_040, 1], [269_950, 10], [250_200, 20]] },
  },
};
export const BOSS_PLACES = {
  desert: { no: 7001, name: 'Hoang mạc Lục Đạo', res: 10010, ui: DESERT_UI, spawn: [12, 20], event: 'desert' },
  hideout: { no: 7002, name: 'Căn cứ Akatsuki', res: 42, ui: HIDEOUT_UI, spawn: [5, 12], event: 'akatsuki' },
};
