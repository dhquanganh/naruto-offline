/*
 * Phần lớn hộp quà của game chỉ ghi nội dung trong câu mô tả ("Bạc*8888", "Cuộn (B) x3"); bảng dữ liệu không có số riêng.
 * Ở đây đọc lại những dòng đó. Dòng nào nhắc tới thứ server không biết thì bỏ qua.
 */
const plain = (text) => text.replace(/<br ?\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ');
const normal = (text) => text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const MONEY = {
  bạc: 'silver', vàng: 'gold', nb: 'gold', 'nguyên bảo': 'gold', 'tiền quà': 'gift', 'tiền quà tặng': 'gift', phiếu: 'gift', 'phiếu giảm giá': 'gift', 'lễ kim': 'gift',
  'uy danh': 'fame', 'uy tín': 'fame', 'danh vọng': 'fame',
  'bí kỹ': 'arcana', 'điểm bí kỹ': 'arcana', 'điểm kĩ năng': 'arcana', 'điểm kỹ năng': 'arcana', 'kinh nghiệm': 'exp', 'điểm chiêu mộ': 'cards',
  'tinh lực': 'vigour', 'điểm tinh thần': 'vigour', 'điểm vip': 'vipExp', 'kinh nghiệm vip': 'vipExp',
  'sức mạnh biến hình': 'transform', 'điểm biến thân': 'transform', 'cuộn chiêu mộ': 'cards', 'điểm tìm kiếm kate': 'cards', 'quà tiền mặt': 'gift', 'mảnh bát môn': 'gateShards', 'năng lượng bát môn': 'gateChakra', 'secret art value': 'arcana', prestige: 'fame',
};
const SCROLL = { b: 250_501, a: 250_502, s: 250_503, ss: 250_504, sss: 250_506 };
/** Cùng một món nhưng bản dịch gọi nhiều tên. */
const ALIASES = [
  [/^cuộn.*(?:thăng cấp|nâng cấp|khuyến khích).* (b|a|s|ss|sss)$/, (rank) => SCROLL[rank]],
  [/^thẻ chiêu mộ .*cấp (b|a|s)$/, (rank) => ({ b: 269_901, a: 269_902, s: 269_903 })[rank]],
  [/^tinh (?:hoa|túy) lục đạo$/, () => 250_701],
  [/^tinh (?:hoa|túy) vĩ thú$/, () => 250_702],
  [/^ngọc (?:định|vận) mệnh$/, () => 119_051],
  [/^bình (?:vũ khí|khí giới)(?: hệ)? (địa|đất|phong|gió|thủy|nước|lôi|sét)$/, (kind) => ({ địa: 269_001, đất: 269_001, phong: 269_002, gió: 269_002, thủy: 269_003, nước: 269_003, lôi: 269_004, sét: 269_004 })[kind]],
  [/^(?:chunin|jounin|special ninja) level (b|a|s) recruit token$/, (rank) => ({ b: 250_120, a: 250_121, s: 250_122 })[rank]],
  [/^rank (b|a|s) ninja promotion scroll$/, (rank) => SCROLL[rank]],
  [/^(hand seal card|thẻ ấn thuật)$/, () => 250_017],
  [/^(prestige (?:gift )?box)$/, () => 250_095],
  [/^(fermented rice wine)$/, () => 250_016],
  [/^(transform mask)$/, () => 269_950],
  [/^(lông (?:vũ )?vàng vip|lông vũ vip vàng|vip gold feather)$/, () => 250_013],
  [/^(?:hộp )?đá quý ngẫu nhiên cấp (\d+)$/, (n) => (Number(n) === 1 ? 250_102 : 250_106 + Number(n))],
  [/^(?:mỳ|mì )?ramen (30|50|100|200) /, (n) => ({ 30: 260_034, 50: 260_031, 100: 260_032, 200: 260_033 })[n]],
  [/^(30|50|100|200) điểm thể lực ramen$/, (n) => ({ 30: 260_034, 50: 260_031, 100: 260_032, 200: 260_033 })[n]],
  [/^ramen (30|50|100|200)$/, (n) => ({ 30: 260_034, 50: 260_031, 100: 260_032, 200: 260_033 })[n]],
  // Bản dịch của game để nguyên âm Hán Việt hoặc dịch qua tiếng khác: ki bán hồn là liên kết linh hồn, Kate là món ngon (mỹ thực).
  [/^(ki bán hồn|dây buộc linh hồn)$/, () => 250_505],
  [/^(lệnh bài tìm kiếm kate)$/, () => 250_090],
  [/^cuộn ninja cấp (b|a|s)$/, (rank) => SCROLL[rank]],
  [/^(khế ước s)$/, () => 295_103],
  [/^hợp đồng triệu hồi (s|ss)$/, (rank) => ({ s: 295_103, ss: 295_104 })[rank]],
  [/^khế ước vĩ thú (a)$/, () => 295_102],
  [/^(giao ước linh hồn)$/, () => 250_505],
  [/^(chứng nhận giao ước)$/, () => 119_738],
  [/^(thẻ phong ấn)$/, () => 250_017],
  [/^(trái cây linh thú)$/, () => 250_018],
  [/^(rượu gạo lên men)$/, () => 250_016],
  [/^(mì ramen)$/, () => 260_034],
  [/^mì ramen (100) điểm tinh thần$/, () => 260_032],
  [/^đá quý (?:hp|sức khỏe) cấp (7)$/, () => 160_406],
  [/^(ngọc 3 phẩy)$/, () => 119_789],
  [/^(coupon)$/, () => 250_055],
  [/^khế ước vĩ thú (s|ss)$/, (rank) => ({ s: 295_103, ss: 295_104 })[rank]],
  [/^(trứng triệu hồi)$/, () => 295_099],
  [/^(lệnh xanh lục)$/, () => 119_748],
  [/^(bộ biến hình ss)$/, () => 269_954],
  [/^cuộn (?:nhẫn giả|ninja) ([123])$/, (n) => 249_999 + Number(n)],
];
const ENTRY = /([^\n*:：]+?)\s*[*x×]\s*(\d[\d., ]*)(triệu)?/gi;
const MILLION = 1_000_000;
/** Hộp chỉ cho một món trong danh sách, không phải tất cả. */
const PICK_ONE = /chứa một trong|ngẫu nhiên vật phẩm từ danh sách/i;
const EVENT_COIN = /^(xu sk|mũ giáng sinh|lệnh zongzi)$/; // tiền sự kiện: tên chung, và tên của vài kỳ cũ không còn cửa hàng

const indexes = new WeakMap();
function indexOf(items) {
  if (!indexes.has(items)) {
    const index = new Map();
    for (const item of items.values()) {
      const name = normal(plain(item.name));
      if (name && !index.has(name)) index.set(name, item);
    }
    indexes.set(items, index);
  }
  return indexes.get(items);
}

/** Trả về { reward, items } hoặc null nếu không đọc được món nào. coin: mã tiền sự kiện đang dùng, vài hộp có cho. */
export function giftContents({ id, tips }, items, { random = Math.random, coin = 0 } = {}) {
  const text = plain(tips);
  const entries = [...text.matchAll(ENTRY)].map(([, label, amount, million]) => ({ name: normal(label), count: Number(amount.replace(/\D/g, '')) * (million ? MILLION : 1) }));
  const list = entries.map((entry) => read(entry, id, items, coin)).filter(Boolean);
  if (!list.length) return null;
  const chosen = PICK_ONE.test(text) ? [list[Math.floor(random() * list.length)]] : list;
  const reward = {};
  for (const { money, count } of chosen) if (money) reward[money] = (reward[money] ?? 0) + count;
  return { reward, items: chosen.filter((c) => c.item) };
}

/** Một dòng trong mô tả: { money, count } hoặc { item, count }, null nếu không biết đó là gì. */
function read({ name, count }, id, items, coin) {
  if (!count) return null;
  if (MONEY[name]) return { money: MONEY[name], count };
  const alias = EVENT_COIN.test(name) ? coin : ALIASES.map(([pattern, pick]) => pattern.exec(name) && pick(pattern.exec(name)[1])).find(Boolean);
  const item = items.get(alias) ?? indexOf(items).get(name);
  return item && item.id !== id ? { item, count } : null;
}
