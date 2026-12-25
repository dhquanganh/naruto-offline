import { fighterKey } from '../fighters.js';
import { monsterReward } from '../formulas.js';
import { JADE } from './festival.js';
import { isNewStep } from './ladder.js';

/*
 * Đại chiến Nhẫn giả. Chín làng, cấp mở và số ô mỏ lấy từ hình bản đồ của game; luật lấy từ các lời chú thích 820 tới 837 trong notice.xml;
 * khung giờ mỏ Thủ Lĩnh nhân 5 và nhân 8 nằm trong bảng dingshihuodong.xml.
 * Bản gốc giữ danh sách mỏ ở server nên phần tự đặt là: mỗi làng có những mỏ nào, ai trấn giữ, và lượng tài nguyên. Phần đó sửa được ở trang quản lý.
 */

/** hosts: mã nhẫn giả nổi tiếng giữ từng mỏ, theo thứ tự phải hạ. Cứ bốn mỏ thì mỏ cuối là mỏ Thủ Lĩnh. to: cấp của mỏ cuối. */
const VILLAGES = [
  { id: 1, name: 'Làng Cỏ', level: 60, to: 64, hosts: [1020, 1018, 1012, 18] },
  { id: 2, name: 'Làng Mưa', level: 65, to: 70, hosts: [20, 37, 103, 21] },
  { id: 3, name: 'Làng Âm Thanh', level: 71, to: 80, hosts: [5028, 1014, 908, 100] },
  { id: 4, name: 'Làng Thác Nước', level: 81, to: 84, hosts: [16, 17, 19, 48] },
  { id: 5, name: 'Làng Cát', level: 85, to: 89, hosts: [904, 903, 34, 15, 902, 11, 23, 42] },
  { id: 6, name: 'Làng Sương Mù', level: 90, to: 90, hosts: [901, 900, 13, 47, 12, 27, 22, 44] },
  { id: 7, name: 'Làng Mây', level: 91, to: 99, hosts: [907, 33, 30, 43, 38, 39, 24, 49] },
  { id: 8, name: 'Làng Đá', level: 100, to: 110, hosts: [14, 41, 40, 45, 25, 51, 28, 46] },
  { id: 9, name: 'Làng Lá', level: 100, to: 119, hosts: [905, 906, 102, 31, 36, 35, 53, 50] },
];
export const OPEN_LEVEL = VILLAGES[0].level;
/** Mỗi trang của client có bốn mỏ. */
const PER_PAGE = 4;
export const WAR_VILLAGES = VILLAGES;

/** Mỏ thường luân phiên ba loại: bạc, bí kỹ, kinh nghiệm. */
const KINDS = ['silver', 'arcana', 'exp'];
const FIRST_CLEAR = 10; // thưởng lần đầu hạ người trấn giữ bằng chừng này giờ tài nguyên
/** Cuộn nâng cấp đồng hành ở mỏ Thủ Lĩnh, theo cấp mỏ. */
const SCROLLS = [[100, 250_503], [80, 250_502], [0, 250_501]];

/** Tài nguyên mỗi giờ của một mỏ khi chưa ai chỉnh: mỏ cấp càng cao càng nhiều. */
function hourlyOf({ level, boss, kind }, data) {
  const base = monsterReward({ level });
  const reward = {};
  if (boss || kind === 'silver') reward.silver = base.silver;
  if (boss || kind === 'arcana') reward.arcana = base.arcana * 4;
  if (!boss && kind === 'exp') Object.assign(reward, { exp: base.exp * 8, cards: Math.round(base.cards / 5) });
  const items = boss ? [[SCROLLS.find(([from]) => level >= from)[1], 1], [JADE, 3]].filter(([id]) => data.items.has(id)) : [];
  return { reward, items };
}
const times = ({ reward, items }, n) => ({ reward: Object.fromEntries(Object.entries(reward).map(([k, v]) => [k, v * n])), items: items.map(([id, count]) => [id, count * n]) });

/** Chỉ số quái để trống là tự tính theo cấp mỏ và sức người đánh. */
const AUTO = { hp: null, attack: null, special: null, defense: null, specialDefense: null, speed: null, hit: null, dodge: null, crit: null, toughness: null, block: null, pierce: null };

/** Các mỏ có sẵn của một làng, sửa được ở trang quản lý (settings/war.js). no: số riêng của mỏ trong làng, không đổi khi thêm bớt mỏ khác. */
export function minesOf({ level, to, hosts }, data) {
  const { ninjas } = data;
  const known = [...ninjas.values()].filter((n) => !isNewStep(n.id));
  return hosts.map((host, i) => {
    const mine = { level: Math.round(level + ((to - level) * i) / Math.max(1, hosts.length - 1)), boss: i % PER_PAGE === PER_PAGE - 1, kind: KINDS[i % KINDS.length] };
    const hourly = hourlyOf(mine, data);
    const coins = Math.round(6 + Math.max(0, mine.level - 60) / 4) * (mine.boss ? 2 : 1);
    // Bộ file game thiếu người đó thì lấy người khác thế vào.
    const who = fighterKey('ninja', ninjas.has(host) ? host : known.at(-1 - (i % Math.min(3, known.length))).id);
    return { no: i + 1, level: mine.level, boss: mine.boss, foes: [{ who, power: 1, ...AUTO }], hourly, coins, first: times(hourly, FIRST_CLEAR), firstCoins: coins * FIRST_CLEAR };
  });
}

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const HOLD_HOURS = 4; // mỗi mỏ giữ tối đa bốn giờ, mỗi giờ nhận tài nguyên một lần
export const PROTECT_MS = 15 * MINUTE; // vừa chiếm thì chưa ai cướp được
export const PEACE_MS = 15 * MINUTE; // mỗi lệnh Triệu hồi Hòa bình

export const TOKEN_MAX = 20;
export const TOKEN_HOURS = [11, 16, 20]; // hồi đầy lệnh tấn công
export const SLOT_PRICES = [0, 50, 100, 200, 400]; // nguyên bảo để mở từng ô mỏ
export const DAILY_USES = 10; // số bình phòng thủ và số lệnh tấn công được dùng thêm mỗi ngày
export const HEAL = 30; // phần trăm mỗi bình

/** Máu đi thách đấu mỗi ngày: 50% cộng thêm theo hạng của từng đồng đội. */
export const BASE_LIFE = 50;
export const LIFE_BY_RANK = { 3: 2, 4: 5, 5: 10, 6: 25, 7: 40, 8: 40 };

export const WAR_ITEMS = { LIFE: 259_201, TOKEN: 259_202, DEFENCE: 259_203, PEACE: 119_080, WAR: 119_081 };
