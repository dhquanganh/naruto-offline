/*
 * Thế giới của bản offline. Client không chứa vị trí quái và NPC (chỉ server gốc có),
 * nên phần này do ta tự đặt. x, y tính bằng ô.
 * ui: loại bản đồ theo client (1 = làng).
 */
export const START_MAP = 1;

export const MAPS = {
  1: {
    name: 'Làng Lá',
    res: 1,
    ui: 1,
    spawn: [47, 21],
    monsters: [
      { monsterId: 10, at: [41, 21] },
      { monsterId: 11, at: [53, 22] },
      { monsterId: 12, at: [35, 24] },
      { monsterId: 13, at: [59, 25] },
      { monsterId: 15, at: [30, 20] },
      { monsterId: 16, at: [64, 20] },
    ],
  },
};
