/** Mảnh ô áo của từng bộ đồ đỏ; đai, dây chuyền, băng trán, bùa là các mã kế tiếp. Chú thích là hiệu ứng ngay từ món đầu tiên. */
export const MIX_SUITS = {
  M: 9035, // Manda: trúng kỹ năng thì mất thêm 3% máu
  F: 9041, // Cóc: sát thương kỹ năng +15%
  K: 9047, // Katsuyu: sát thương bạo kích +15%
  C: 9017, // Lời nguyền: tỉ lệ khống chế +15%
  T: 9022, // Tăng cường: mọi đòn tấn công +15%
  P: 9027, // Phong Ấn: hút máu
};

/**
 * [vũ khí, năm mảnh từ áo tới bùa]. Đo bằng trận đánh giữa các đội đã nâng hết mức: từng nhẫn giả thử nhiều cách phối trong đội của mình, gặp cả mười người
 * đứng đầu đấu trường. Ai không có riêng một dòng thì cách chung là tốt nhất, hoặc hơn kém không đáng kể.
 * Vũ khí: 9001 Kubikiribocho hồi máu, 9002 Samehada hút chakra, 9004 Kabutowari phá thế thủ, 9006 Kiba đánh thêm, 9014 Kōkinjō độc 5% và giải bùa, 9015 Kohaku no Jōhei phản đòn.
 */
export const USUAL_MIX = [9014, 'MFTTP'];
/** Người chưa nâng hết mức: đòn còn nhẹ, nên máu và phản đòn của Kohaku no Jōhei đáng giá hơn mọi vũ khí khác. */
export const YOUNG_MIX = [9015, 'MFTTT'];
export const YOUNG_BELOW = 0.95; // nâng dưới chừng này phần thì tính là chưa hết mức
/** Nhân vật chính, theo hệ phái. */
export const HERO_MIXES = { 1: [9015, 'MFTTP'], 2: [9015, 'MFKTP'], 3: [9001, 'MFKCT'], 4: [9015, 'MFKCT'], 6: [9015, 'MFTTP'] };
export const FAMILY_MIXES = {
  17: [9015, 'MTTTP'], // Hidan
  29: [9006, 'MKTTP'], // Naruto Chakra Cửu Vĩ
  35: [9015, 'MFTTT'], // Hashirama
  47: [9015, 'MFKTP'], // Utakata
  50: [9006, 'MFKTP'], // Naruto Jinchuriki Cửu Vĩ
  51: [9002, 'MFTTP'], // Kabuto Tiên Nhân
  52: [9006, 'MFKTP'], // Madara
  53: [9004, 'MFKTP'], // Madara Lục Đạo
};
