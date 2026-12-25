import { OPEN_LEVEL, WAR_VILLAGES, minesOf } from '../data/ninja-war.js';
import { fighterOf } from '../fighters.js';
import { MAX_LEVEL } from '../formulas.js';
import { strongestOf } from '../roster.js';
import { statLine } from './boss.js';
import { fighter, number, percent, prize, rows, serial, stat, toggle } from './fields.js';

/* Đại chiến Nhẫn giả ở trang quản lý: mỗi làng một thẻ, gồm các mỏ, quái trấn giữ và phần thưởng. Số làng cố định vì vẽ sẵn trên bản đồ của client. */

const MOST_HP = 1_000_000_000_000;
const RATE = { rate: true, max: 100_000 };
const FOE = {
  who: fighter('Quái'),
  power: percent('Sức', { min: 0.01, max: 100, hint: 'Nhân với máu và công tự tính. Không đụng tới số bạn tự nhập.' }),
  hp: stat('Máu', { min: 1, max: MOST_HP }), attack: stat('Công'), special: stat('Công đặc biệt'), defense: stat('Thủ'), specialDefense: stat('Thủ đặc biệt'), speed: stat('Tốc độ'),
  hit: stat('Chính xác', RATE), dodge: stat('Né tránh', RATE), crit: stat('Bạo kích', RATE), toughness: stat('Kháng bạo', RATE), block: stat('Đỡ đòn', RATE), pierce: stat('Xuyên phá', RATE),
};
const PRIZE = { max: 9 }; // bảng của client vẽ được mười ô, một ô dành cho tiền sự kiện
const MINE = {
  no: serial(),
  level: number('Cấp cần có', { min: OPEN_LEVEL, max: MAX_LEVEL }),
  boss: toggle('Mỏ Thủ Lĩnh', { hint: 'Có chữ BOSS, ra gấp 5 lúc 11-13 và 16-18 giờ, gấp 8 lúc 20-22 giờ.' }),
  foes: rows('Quái trấn giữ', FOE, {
    name: 'Quái', min: 1, max: 3, paged: true, loose: true, titled: 'who', preview: true,
    hint: 'Đánh nối nhau theo thứ tự, tối đa ba con. Con đầu tiên là tên và hình hiện trên bảng. Ô chỉ số để trống thì tự tính theo cấp mỏ và sức người đánh.',
  }),
  hourly: prize('Tài nguyên mỗi giờ khi giữ mỏ', PRIZE),
  coins: number('Tiền sự kiện mỗi giờ', { max: 999_999, hint: 'Loại tiền đổi theo sự kiện của tuần.' }),
  first: prize('Thưởng lần đầu hạ quái trấn giữ', PRIZE),
  firstCoins: number('Tiền sự kiện lần đầu', { max: 999_999 }),
};

/** Mỏ hoặc quái đầu tiên có vấn đề, dạng [đường dẫn, lời báo]. */
function problemOf({ mines }, game) {
  for (const [i, { no, foes }] of mines.entries()) {
    if (mines.findIndex((m) => m.no === no) < i) return [['mines', i, 'no'], 'Hai mỏ trùng số riêng, hãy xóa một mỏ rồi thêm lại'];
    const bad = foes.findIndex(({ who }) => !game.art.canFight(fighterOf(who, game.data).record.appr));
    if (bad >= 0) return [['mines', i, 'foes', bad, 'who'], 'Bộ file game không có hình chiến đấu của quái này nên không ra trận được'];
  }
  return null;
}

/** Chỉ số thật của từng quái khi người mạnh nhất server tới đánh. */
function previewOf(village, { mines }, game) {
  const champion = strongestOf(game);
  const strength = champion?.strength ?? 1;
  const against = champion ? `Khi ${champion.name}, người mạnh nhất server, tới đánh` : 'Với người mới';
  return Object.fromEntries(mines.flatMap((mine, i) => game.warMap.guards({ ...mine, village }, strength).map(({ data }, n) => [`mines.${i}.foes.${n}`, `${against}: ${statLine(data)}.`])));
}

export const WAR_SETTINGS = WAR_VILLAGES.map((village) => ({
  key: `war${village.id}`, group: 'war', name: village.name,
  when: ({ mines }) => `${mines.length} mỏ, cấp ${Math.min(...mines.map((m) => m.level))} tới ${Math.max(...mines.map((m) => m.level))}`,
  note: 'Người chơi phải hạ quái trấn giữ từng mỏ theo thứ tự, hết làng này mới sang làng sau. Mỏ đã qua thì người chơi và bot thay nhau chiếm; lúc trống thì quái trấn giữ quay về.',
  portrait: ({ mines }, data) => fighterOf(mines.at(-1).foes[0].who, data)?.record.appr,
  defaults: (data) => ({ level: village.level, mines: minesOf(village, data) }),
  sections: [
    { title: 'Làng', fields: { level: number('Mở từ cấp', { min: OPEN_LEVEL, max: MAX_LEVEL }) } },
    { title: 'Các mỏ', fields: { mines: rows('Mỏ', MINE, { name: 'Mỏ', min: 1, max: 24, paged: true, loose: true, titled: 'foes.0.who', hint: 'Mỏ mới nằm cuối làng, chép theo mỏ cuối cùng. Trong game mỗi trang có bốn mỏ.' }) } },
  ],
  check: problemOf,
  preview: (value, game) => previewOf(village.id, value, game),
}));
