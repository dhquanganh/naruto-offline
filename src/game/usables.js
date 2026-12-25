import { boostWorks } from './boosts.js';
import { SLOT_UI } from './data/fun.js';
import { ITEM } from './data/tables.js';
import { ordinaryGem } from './equipment.js';
import { expUnit } from './formulas.js';
import { ART_SCROLL } from './skill-book.js';

/*
 * Những vật phẩm bấm vào là có tác dụng mà bảng dữ liệu chỉ kể bằng lời: mỗi mã một hàm.
 * Hàm nhận { item, level, data, random } và trả về
 *   { reward, items }  thưởng, xem PlayerSession.gain;
 *   cost               giá mở bằng phiếu hoặc nguyên bảo;
 *   boost              mã bùa được gắn ngay;
 *   heal               máu chiến dịch được hồi, tính trên 10.000;
 *   refused            lý do chưa dùng được;
 *   panel              mã bảng của client sẽ mở ra, vật phẩm không mất;
 *   needsBoost         mã bùa phải đang có, sẽ được thay bằng boost;
 *   vip, daily         cấp VIP tối thiểu và số lần dùng mỗi ngày.
 * Con số nào có trong mô tả thì lấy đúng, còn lại là ước lượng.
 */
const ITEMS = {
  SCROLL_B: 250_501, SCROLL_A: 250_502, SCROLL_S: 250_503, GEM_BOX: 250_101, FEATHER: 250_013, PARTNER_TOKEN: 269_900,
  SEAL: 250_017, FRUIT: 250_018, PET_EGG: 295_099, FAME_BOX: 250_095, SILVER_CHEST: 250_041, GOLD_CHEST: 250_040,
};
const SUMMON_KIND = 10_000;
const RANK = { B: 4, A: 5, S: 6 };
const between = (low, high, random) => Math.floor(low + random() * (high - low + 1));
const pick = (list, random) => list[Math.floor(random() * list.length)];
const thing = (item, count = 1) => (item ? [{ item, count }] : []);
const prize = (reward, items = [], extra = {}) => ({ reward, items, ...extra });

const gem = (gemLevel, special = false) => ({ data, random }) =>
  prize({}, thing(pick([...data.items.values()].filter((i) => i.type === ITEM.GEM && i.level === gemLevel && ordinaryGem(i.prop.type) !== special), random)));
const ninjaCard = (...ranks) => ({ data, random }) => {
  const rank = pick(ranks, random);
  return prize({}, thing(pick([...data.items.values()].filter((i) => data.ninjas.get(i.ninja)?.rank === rank), random)));
};
/** Thẻ biến hình của những hình có cấp mở trong khoảng này. */
const formCard = (accepts) => ({ data, random }) =>
  prize({}, thing(data.items.get(pick([...data.transforms.forms.values()].filter(accepts), random)?.card)));
const boost = (...ids) => ({ data, random }) => prize({}, [], { boost: pick(ids.filter((id) => boostWorks(data.boosts.get(id))), random) });
const contents = (...ids) => ({ data, random }) => prize({}, thing(data.items.get(pick(ids, random))));
const TAILED = 201_000; // thẻ triệu hồi vĩ thú có mã từ đây
/** Mã những thẻ triệu hồi thú thường hoặc vĩ thú. */
const summons = ({ items, boosts }, tailed) =>
  [...items.values()].filter((i) => i.type === ITEM.BOOST && i.id > TAILED === tailed && boosts.get(i.boost)?.kind === SUMMON_KIND).map((i) => i.id);
const vigour = (amount) => () => prize({ vigour: amount });
const silver = (base, extra = []) => ({ level, data, random }) =>
  prize({ silver: Math.round(base * level * (0.8 + random() * 0.4)) }, extra.flatMap(([id, count]) => thing(data.items.get(id), count)));

/** Gói biến hình: trúng nhỏ gấp đôi, trúng lớn gấp năm, giải nhất gấp mười. */
const formPoints = (low, high, cost, top = false) => ({ data, random }) => {
  const luck = random();
  const times = luck < 0.01 ? 10 : luck < 0.05 ? 5 : luck < 0.2 ? 2 : 1;
  const akatsuki = top && random() < 0.05 ? formCard((f) => f.cost < 0)({ data, random }).items : [];
  return prize({ transform: between(low, high, random) * times }, akatsuki, { cost });
};

/** Liên kết linh hồn: 10-50 điểm chiêu mộ, có thể trúng gấp đôi hoặc gấp năm kèm cuộn thăng cấp. */
function soulBond({ data, random }) {
  const luck = random();
  const points = between(10, 50, random);
  if (luck < 0.05) return prize({ cards: points * 5 }, thing(data.items.get(ITEMS.SCROLL_B), 2));
  if (luck < 0.2) return prize({ cards: points * 2 }, thing(data.items.get(ITEMS.SCROLL_B)));
  return prize({ cards: points });
}

/** Lông VIP Vàng: ngẫu nhiên một trong các loại tiền. */
function feather({ level, random }) {
  const kinds = { exp: Math.round(expUnit(level) / 25), fame: 12 * level, gift: 6, arcana: 6 * level, cards: 10 };
  const kind = pick(Object.keys(kinds), random);
  return prize({ [kind]: Math.round(kinds[kind] * (0.7 + random() * 0.6)) });
}

/** Hộp May Mắn: một thẻ chiêu mộ trong những cái tên ghi ở mô tả. */
function luckyCard({ item, data, random }) {
  const names = [...item.tips.replace(/<[^>]*>/g, '').matchAll(/\[([^\]]+)\]\s*\*/g)].map((m) => m[1].toLowerCase());
  const cards = [...data.items.values()].filter((i) => data.ninjas.has(i.ninja) && names.some((n) => i.name.toLowerCase().includes(n)));
  return prize({}, thing(pick(cards, random)));
}

/** Quà lễ hội: mô tả chỉ nói là ngẫu nhiên. */
function festival({ level, data, random }) {
  const gifts = [
    () => prize({ silver: 800 * level }), () => prize({ arcana: 5 * level }), () => prize({ exp: Math.round(expUnit(level) / 18) }), () => prize({ gift: between(5, 20, random) }), () => prize({ transform: 100 }),
    () => prize({}, thing(data.items.get(ITEMS.GEM_BOX))), () => prize({}, thing(data.items.get(ITEMS.SEAL), 5)), () => prize({}, thing(data.items.get(ITEMS.FRUIT), 5)), () => prize({}, thing(data.items.get(ITEMS.SCROLL_A))),
  ];
  return pick(gifts, random)();
}
/** Mỗi loại ngọc thường một viên của cấp này. */
const everyGem = (gemLevel) => ({ data }) => prize({}, [...data.items.values()].filter((i) => i.type === ITEM.GEM && i.level === gemLevel && ordinaryGem(i.prop.type)).map((item) => ({ item, count: 1 })));

/**
 * Món ăn kinh nghiệm: lượng, số lần mỗi ngày, cấp và VIP đúng như mô tả của từng món. rows: [[từ cấp, kinh nghiệm]]; until: quá cấp này thì hết tác dụng.
 * Bỏ điều kiện "sau bao nhiêu ngày mở khu vực" vì server này không có khu.
 */
const expFood = (rows, until, daily, vip = 0) => ({ level }) =>
  (level > until ? { refused: `Món này không còn tác dụng sau cấp ${until}.` } : prize({ exp: (rows.findLast(([from]) => level >= from) ?? rows[0])[1] }, [], { daily, vip }));
const M = 1_000_000;

const dailyVip = (vip, base) => ({ level, data }) =>
  prize({ silver: base * 1000 * level, gift: base * 2, vigour: 50 }, [...thing(data.items.get(ITEMS.SCROLL_S), base / 10), ...thing(data.items.get(ITEMS.GOLD_CHEST), 2)], { vip, daily: 1 });

const TAILED_CONTRACTS = Array.from({ length: 7 }, (_, i) => 295_040 + i); // Nhất Vĩ tới Thất Vĩ
const EIGHT_TAILS = 295_047;

export const USABLES = {
  // Tinh lực và chiến dịch
  260_031: vigour(50), 260_032: vigour(100), 260_033: vigour(200), 260_034: vigour(30),
  250_016: () => prize({}, [], { heal: 3000 }),
  // Kinh nghiệm
  250_801: expFood([[40, 2 * M], [50, 3 * M]], 60, 5),
  250_802: expFood([[60, 8 * M], [70, 10 * M]], 80, 4),
  250_803: expFood([[80, 30 * M], [85, 40 * M]], 90, 3),
  250_804: expFood([[90, 80 * M], [95, 90 * M]], 100, 2),
  250_805: expFood([[100, 100 * M]], 110, 1, 4),
  250_806: expFood([[110, 200 * M]], 120, 1, 7),
  301_243: ({ data }) => prize({}, [[250_801, 20], [250_802, 10], [250_803, 5], [250_804, 1]].flatMap(([id, count]) => thing(data.items.get(id), count))),
  // Ngọc ngẫu nhiên
  250_102: gem(1),
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [250_108 + i, gem(i + 2)])),
  250_117: gem(10, true),
  // Thẻ nhẫn giả
  250_010: ninjaCard(RANK.B, RANK.A),
  250_120: ninjaCard(RANK.B), 250_121: ninjaCard(RANK.A), 250_122: ninjaCard(RANK.S),
  269_900: ninjaCard(RANK.B, RANK.B, RANK.B, RANK.A, RANK.A, RANK.S),
  // Biến hình
  250_012: formCard((f) => f.level < 55 && f.cost > 0),
  260_020: formCard((f) => f.level >= 80), 260_049: formCard((f) => f.level >= 80),
  180_000: formCard((f) => f.level < 73 && f.cost > 0), 180_002: formCard((f) => f.level < 73 && f.cost > 0),
  269_950: () => ({ refused: 'Dùng để đổi thẻ biến hình: mở bảng Biến hình rồi bấm nút cửa hàng ở góc trên bên phải.' }), // Mặt nạ biến thân
  269_951: formPoints(10, 100, 2), 269_952: formPoints(100, 500, 6), 269_953: formPoints(500, 1000, 13), 269_954: formPoints(1000, 2000, 25, true),
  // Thú đi theo
  250_011: ({ data, random }) => contents(...summons(data, false))({ data, random }), 180_001: ({ data, random }) => contents(...summons(data, false))({ data, random }),
  250_015: ({ data, random }) => contents(...summons(data, true))({ data, random }), 259_114: ({ data, random }) => contents(...summons(data, true))({ data, random }),
  // Bùa nằm trong hộp
  3_012_001: boost(21_000), 327_004: boost(50_531), 327_010: boost(5059), 327_011: boost(5060), 327_012: boost(5061),
  250_003: boost(26_001, 26_002, 26_003, 26_004), 250_004: boost(26_005, 26_006, 26_007, 26_008), 110_110: boost(26_001, 26_002, 26_005, 26_008),
  259_112: contents(225_001, 225_002, 225_003, 225_004, 225_005, 225_006, 225_007, 225_008),
  // Hộp Con đường Hokage
  295_112: silver(300, [[ITEMS.FEATHER, 1]]),
  295_111: ({ random, ...ctx }) => { const box = silver(600, [[ITEMS.FEATHER, 2]])({ random, ...ctx }); return { ...box, reward: { ...box.reward, gift: between(5, 15, random) } }; },
  295_110: silver(2500),
  295_109: silver(2000, [[ITEMS.FEATHER, 5], [250_120, 1]]),
  295_108: silver(1000, [[ITEMS.PARTNER_TOKEN, 1]]), 295_107: silver(1500, [[ITEMS.PARTNER_TOKEN, 2]]),
  295_106: silver(12_000), 295_105: silver(3000, [[250_122, 1], [250_121, 1], [ITEMS.PARTNER_TOKEN, 2]]),
  295_099: contents(295_100, 295_100, 295_100, 295_101, 295_101, 295_102, 295_103, 295_104), 295_098: contents(295_100, 295_101, 295_101, 295_102, 295_102, 295_103, 295_104), 295_097: contents(295_103, 295_103, 295_104),
  295_091: ({ data }) => prize({}, [...thing(data.items.get(ITEMS.PET_EGG), 3), ...thing(data.items.get(ITEMS.FRUIT), 200)]),
  // Cuộn tổng hợp Bát Vĩ: phải nuôi đủ bảy vĩ thú đầu
  295_129: ({ data, hasPet }) => {
    const missing = TAILED_CONTRACTS.filter((id) => !hasPet(id)).length;
    return missing ? { refused: `Phải nuôi đủ vĩ thú từ Nhất Vĩ tới Thất Vĩ, còn thiếu ${missing} con.` } : prize({}, thing(data.items.get(EIGHT_TAILS)));
  },
  // Cuộn Phong ấn Kinjutsu mở ô cấm thuật thứ ba, xem Team.openArtSlot. Mở rồi thì đổi ra bí kỹ như mô tả
  [ART_SCROLL]: () => prize({ arcana: 20_000 }),
  // Hộp ngẫu nhiên
  ...Object.fromEntries([301_085, 301_086, 301_087, 301_088, 301_089].map((id) => [id, luckyCard])),
  ...Object.fromEntries([250_051, 259_113, 259_999, 260_047, 260_048, 260_050, 295_136, 295_137, 295_138, 295_139, 295_140, 295_141, 295_142, 295_209, 301_231].map((id) => [id, festival])),
  301_112: everyGem(3), 301_191: everyGem(6), 1999: ninjaCard(RANK.B, RANK.A),
  295_113: () => ({ renames: true }), // Sách Đổi tên: hỏi tên mới rồi mới mất sách
  250_090: () => ({ panel: SLOT_UI }), // Lệnh Mỹ thực: mở bảng tìm mỹ vị
  295_128: () => ({ refused: 'Dùng trong Lục Đạo Bí Cảnh: bấm biểu tượng Lục Đạo Bí Cảnh ở hàng trên màn hình chính.' }),
  // Còn lại
  250_014: ({ data }) => prize({}, thing(data.items.get(250_018), 1000)),
  250_013: feather, 250_505: soulBond,
  250_105: silver(400, [[ITEMS.GEM_BOX, 1], [250_000, 1]]),
  269_000: ({ level }) => prize({}, [], { opens: 269_001 + Math.min(6, Math.floor(level / 20)) }),
  259_504: dailyVip(8, 50), 259_505: dailyVip(10, 100),
  260_010: ({ data, random }) => ({ ...formCard((f) => f.level < 55 && f.cost > 0)({ data, random }), reward: { gift: between(5, 10, random), silver: between(10_000, 100_000, random), arcana: between(88, 188, random) } }),
  295_157: () => prize({ vipExp: 500 }, [], { cost: 50 }), 1997: () => prize({ vipExp: 10 }), 1998: () => prize({ vipExp: 100 }),
};

/** Dấu hiệu nâng cấp 2 tới 10 của bang: phải đang đeo huy hiệu bậc ngay dưới. */
const [MEDAL_ITEM, MEDAL] = [289_500, 11_100];
for (let step = 2; step <= 10; step += 1) USABLES[MEDAL_ITEM + step] = () => prize({}, [], { boost: MEDAL + step, needsBoost: MEDAL + step - 1 });

export const HIRE_CARD = 270_000; // thẻ chiêu mộ tạm thời có mã 270000 + mã nhẫn giả
export const isHireCard = (id, ninjas) => id > HIRE_CARD && id < HIRE_CARD + 1000 && ninjas.has(id - HIRE_CARD);
