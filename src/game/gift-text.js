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
  'sức mạnh biến hình': 'transform', 'mảnh bát môn': 'gateShards', 'năng lượng bát môn': 'gateChakra', 'secret art value': 'arcana', prestige: 'fame',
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
  [/^cuộn (?:nhẫn giả|ninja) ([123])$/, (n) => 249_999 + Number(n)],
];
const ENTRY = /([^\n*:：]+?)\s*[*x×]\s*(\d[\d., ]*)/gi;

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

/** Trả về { reward, items } hoặc null nếu không đọc được món nào. */
export function giftContents({ id, tips }, items) {
  const reward = {};
  const found = [];
  for (const [, label, amount] of plain(tips).matchAll(ENTRY)) {
    const name = normal(label);
    const count = Number(amount.replace(/\D/g, ''));
    if (!count) continue;
    if (MONEY[name]) {
      reward[MONEY[name]] = (reward[MONEY[name]] ?? 0) + count;
      continue;
    }
    const alias = ALIASES.map(([pattern, pick]) => pattern.exec(name) && pick(pattern.exec(name)[1])).find(Boolean);
    const item = items.get(alias) ?? indexOf(items).get(name);
    if (item && item.id !== id) found.push({ item, count });
  }
  return Object.keys(reward).length || found.length ? { reward, items: found } : null;
}
