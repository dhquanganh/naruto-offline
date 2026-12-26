import { THING as T } from '../data/fun.js';
import { dummyFor } from '../battle-test.js';
import { fighterKey, fighterOf } from '../fighters.js';
import { MAX_LEVEL } from '../formulas.js';
import { strongestSession } from '../roster.js';
import { statLine } from './boss.js';
import { choice, fighter, number, rows, stat, text, toggle } from './fields.js';

/* Đối thủ thử trận của Gai ở trang quản lý, xem battle-test.js. */

const SHUKAKU = 50_001; // to nên dễ nhìn
const RATE = { rate: true, max: 100_000 };
const STATS = ['attack', 'special', 'defense', 'specialDefense', 'speed', 'hit', 'dodge', 'crit', 'toughness', 'block', 'pierce', 'lethal'];
const DUMMY = {
  who: fighter('Nhân vật'),
  name: text('Tên', { min: 0, max: 24, hint: 'Để trống thì lấy tên nhân vật.' }),
  manner: choice('Kiểu', { soft: 'Đứng cho đánh', real: 'Đánh thật' }, { hint: 'Đứng cho đánh: cào rất nhẹ, không thủ, không né, luôn ra đòn sau. Đánh thật: mạnh như quái cùng cấp.' }),
  level: stat('Cấp', { min: 1, max: MAX_LEVEL, hint: 'Để trống là bằng cấp người đánh.' }),
  hp: number('Máu', { min: 1, max: 1_000_000_000_000, hint: 'Từ 2,1 tỷ trở lên thì thanh máu ghi số chia 10, 100... và tên có chữ (máu x10).' }),
  rounds: number('Số hiệp', { min: 1, max: 500, hint: 'Hết hiệp mà chưa ai gục thì dừng và báo kết quả.' }),
  skills: toggle('Dùng kỹ năng', { hint: 'Kỹ năng của nhân vật đã chọn.' }),
  talents: toggle('Dùng thiên phú', { hint: 'Bật hết thiên phú của nhân vật đã chọn.' }),
  pvp: toggle('Luật PvP', { hint: 'Để thử những thiên phú và chiêu rút phần trăm máu chỉ có tác dụng khi đấu với người.' }),
  attack: stat('Công'), special: stat('Công đặc biệt'), defense: stat('Thủ'), specialDefense: stat('Thủ đặc biệt'), speed: stat('Tốc độ'),
  hit: stat('Chính xác', RATE), dodge: stat('Né tránh', RATE), crit: stat('Bạo kích', RATE), toughness: stat('Dẻo dai', RATE), block: stat('Đỡ đòn', RATE), pierce: stat('Xuyên phá', RATE), lethal: stat('Sát thương bạo kích', RATE),
};

export const DUMMY_SETTINGS = {
  key: 'dummy', group: 'dummy', name: 'Bao cát', icon: T.BEAST,
  when: ({ dummies }) => `${dummies.length} đối thủ thử trận`,
  note: 'Đối thủ khi nói chuyện với Gai ở Làng Lá và chọn Thử trận. Không tốn gì, không có thưởng.',
  portrait: ({ dummies }, data) => fighterOf(dummies[0].who, data)?.record.appr,
  defaults: (data) => {
    const monsters = [...data.monsters.values()];
    // Danh mục của trang quản lý gộp các con trùng tên trùng hình, chỉ giữ con cấp cao nhất.
    const shukaku = monsters.find((m) => m.appr === SHUKAKU) ?? monsters[0];
    const { id } = monsters.filter((m) => m.appr === shukaku?.appr && m.name === shukaku.name).sort((a, b) => b.level - a.level)[0] ?? {};
    return { dummies: [{ ...Object.fromEntries(STATS.map((key) => [key, null])), who: fighterKey('quai', id), name: 'Bao cát', manner: 'soft', level: null, hp: 250_000_000, rounds: 500, skills: false, talents: false, pvp: false }] };
  },
  sections: [{ title: 'Các bao cát', fields: {
    dummies: rows('Bao cát', DUMMY, { name: 'Bao cát', min: 1, max: 12, paged: true, loose: true, titled: ['name', 'who'], preview: true, hint: 'Có từ hai con trở lên thì Gai hỏi muốn đánh con nào. Ô chỉ số để trống thì tự tính theo kiểu đã chọn.' }),
  } }],
  check: ({ dummies }, game) => {
    const bad = dummies.findIndex(({ who }) => !game.art.canFight(fighterOf(who, game.data).record.appr));
    return bad < 0 ? null : [['dummies', bad, 'who'], 'Bộ file game không có hình chiến đấu của nhân vật này nên không ra trận được'];
  },
  /** Chỉ số thật của từng con. */
  preview: ({ dummies }, game) => {
    const champion = strongestSession(game);
    if (!champion) return {};
    return Object.fromEntries(dummies.map((row, i) => [`dummies.${i}`, `Khi ${champion.character.name}, người mạnh nhất server, tới đánh: cấp ${dummyFor(row, champion).data.level}, ${statLine(dummyFor(row, champion).data)}.`]));
  },
};
