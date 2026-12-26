import { NPC } from '../data/npcs.js';
import { STATUE } from '../data/tournament.js';
import { toCell } from '../data/maps.js';

/** Chỗ đứng này có bị tượng che không. */
export function isBehindStatue(position) {
  if (!position) return false;
  const [x, y] = toCell(position.x, position.y);
  const [[left, top], [right, bottom]] = STATUE.behind;
  return x >= left && x <= right && y >= top && y <= bottom;
}

/**
 * Tượng nhà vô địch gần nhất giữa Làng Lá, dạng một NPC để bấm vào nói chuyện; null nếu chưa kỳ nào xong. Bản gốc hạ tượng khi mở ghi danh kỳ sau, ở đây giữ
 * tới khi có nhà vô địch mới vì mỗi tuần một kỳ.
 */
export function statueOf(game) {
  const champion = game.tournament.champion();
  if (!champion) return null;
  const { season, fighter, second, final } = champion;
  return {
    id: NPC.CHAMPION, name: `Vô địch: ${fighter.name}`, appr: STATUE.apprs[fighter.sex ? 1 : 0], at: STATUE.at,
    idle: `Nhà vô địch giải liên server kỳ ${season}: ${fighter.name} (${fighter.zone}), lực chiến ${fighter.score.toLocaleString('vi-VN')}. Á quân: ${second.name}.`,
    options: [
      ...(final.length ? [{ label: 'Xem lại trận chung kết', call: 'tournament', topic: 'final' }] : []),
      { label: 'Đội hình nhà vô địch', call: 'tournament', topic: 'champion' },
    ],
  };
}
