/** Loại hiệu ứng trong bảng kỹ năng. */
export const EFFECT = {
  HP: 1, // hồi hoặc trừ máu ngay
  CHAKRA: 2,
  BUFF: 3,
  QTE: 4, // nhân sát thương khi người chơi bấm đúng nhịp
  COMBO: 5, // đánh nhiều nhịp, bỏ qua kỹ năng bị động
  LIFESTEAL: 6,
  IGNORE_STAT: 7,
  STEAL_CHAKRA: 8,
  HP_FROM_CHAKRA: 9,
  COUNTER: 10, // chỉ có ở kỹ năng bị động: trả lại một phần sát thương vừa chặn
  EXPLODE: 11, // chỉ có ở kỹ năng bị động: nổ khi chết
};
