/*
 * Hình vẽ sẵn trong src/public/icons cho vật phẩm mà cache của launcher không có hình: [tên file, tên vật phẩm khớp với].
 * Vẽ bằng phông Noto Color Emoji, giấy phép OFL.
 */

/** Tên đã nói rõ là vật gì, nên dùng ngay. */
export const PLAIN_THINGS = [
  ...Object.entries({
    br: 'brazil', cl: 'chile', co: 'colombia', uy: 'uruguay', fr: 'pháp$', ng: 'nigeria', de: 'đức$', dz: 'algeria', nl: 'hà lan', mx: 'mexico', cr: 'costa rica',
    ar: 'argentina', ch: 'thụy sĩ', be: 'bỉ$', us: 'hoa kỳ',
  }).map(([code, name]) => [`flag-${code}`, new RegExp(`huy hiệu ${name}`, 'i')]),
  ['pumpkin', /bí ngô|halloween/i],
  ['mooncake', /bánh (mặt trăng|trung thu)/i],
  ['cake', /bánh/i],
  ['apple', /^táo/i],
  ['grapes', /^trái cây/i],
  ['durian', /^sầu riêng/i],
  ['coconut', /^dừa/i],
  ['mango', /^xoài/i],
  ['avocado', /^bơ$/i],
  ['chocolate', /^socola/i],
  ['egg', /^trứng$/i],
  ['milk', /^sữa/i],
  ['flour', /^bột mì/i],
  ['fireworks', /^pháo hoa/i],
  ['acorn', /^quả thông/i],
  ['candle', /^nến/i],
  ['rose', /^hoa hồng/i],
  ['flower', /bông hoa/i],
  ['heart', /^trái tim/i],
  ['flag', /^cờ /i],
  ['shield', /^ngọc phòng thủ/i],
  ['gem-three', /tam lực/i],
  ['gem-four', /tứ phong ấn/i],
  ['orb', /^quả triệu hồi|mục tiêu|quả cầu/i],
  ['swirl', /^sức mạnh triệu hồi/i],
  ['rat', /hoàng đạo.*chuột/i],
  ['ox', /hoàng đạo.*trâu/i],
  ['dragon', /rồng/i],
  ['snake', /^quà rắn/i],
  ['crown', /vip/i],
  ['tree', /\bsồi$/i],
  ['disc', /bạch kim$/i],
];

/** Không có món nào cùng họ để mượn hình thì dùng hình của cả nhóm. Dòng cuối khớp với mọi thứ. */
export const GROUP_THINGS = [
  ['paw', /triệu hồi|tinh linh|linh hồn|khế ước|vĩ thú|cưng|đồng hành/i],
  ['book', /sách/i],
  ['scroll', /cuộn|công thức|lệnh|thông tin|trang |bản đồ/i],
  ['gift', /quà|gói|hộp|rương|bao lì xì|túi|bộ |phần thưởng|thưởng/i],
  ['medal', /huy hiệu|huy chương|cúp|dấu ấn|uy tín|danh dự/i],
  ['coin', /xu\b|đồng xu|nạp tiền/i],
  ['card', /thẻ|phiếu/i],
  ['crystal', /tinh thể|ngọc|đá|khoáng|lõi/i],
  ['pouch', /(?:)/],
];
