import { BOSS_EVENTS, BOSS_TUNING } from '../data/boss.js';
import { THING as T } from '../data/fun.js';
import { strongestOf } from '../roster.js';
import { number, percent, rows } from './fields.js';

const KEYS = Object.keys(BOSS_EVENTS);
const say = (n) => Math.round(n).toLocaleString('vi');
const rate = (n) => `${Number((n / 100).toFixed(1)).toLocaleString('vi')}%`;

/** Chỉ số ra trận viết thành một câu. */
export const statLine = ({ hp, attack, specialAttack, defense, specialDefense, speed, hit, dodge, crit, toughness, block, pierce }) => [
  `máu ${say(hp)}`, `công ${say(Math.max(...attack))}`, `công đặc biệt ${say(specialAttack)}`, `thủ ${say(Math.max(...defense))}`, `thủ đặc biệt ${say(specialDefense)}`, `tốc độ ${say(speed)}`,
  `chính xác ${rate(hit)}`, `né ${rate(dodge)}`, `bạo kích ${rate(crit)}`, `kháng bạo ${rate(toughness)}`, `đỡ ${rate(block)}`, `xuyên phá ${rate(pierce)}`,
].join(', ');

/** Máu và sức của boss thế giới, mỗi sự kiện một trang. */
export const BOSS_SETTINGS = {
  key: 'boss', name: 'Boss thế giới', icon: T.BEAST, when: 'Akatsuki và Hoang mạc',
  note: 'Công và thủ của boss tính theo người mạnh nhất server rồi nhân với số ở đây, áp dụng ngay từ trận sau. Máu mới dùng từ lượt mở sau, hoặc ngay lúc này nếu chưa ai đánh con nào.',
  defaults: () => ({ events: KEYS.map(() => ({ ...BOSS_TUNING })) }),
  sections: [{ title: 'Máu và sức', fields: {
    events: rows('Sự kiện', {
      hp: number('Máu mỗi con', { min: 1000, max: 1_000_000_000_000, hint: 'Client chỉ hiện được số tới 2,1 tỷ. Nhiều hơn thì thanh máu ghi số chia 10, 100... và tên boss có chữ (máu x10).' }),
      attack: percent('Công', { min: 0.01, max: 100, hint: '100% là ngang sức đội mạnh nhất server.' }),
      defense: percent('Thủ', { min: 0.01, max: 100 }),
      rate: percent('Cộng thêm vào các tỉ lệ', { max: 5, hint: 'Chính xác, bạo kích, kháng bạo và xuyên phá.' }),
    }, { names: KEYS.map((key) => BOSS_EVENTS[key].name), paged: true, preview: true }),
  } }],
  preview: ({ events }, game) => {
    const champion = strongestOf(game);
    if (!champion) return {};
    return Object.fromEntries(events.map((tuning, i) => {
      const { name, stats } = game.worldBoss(KEYS[i]).sample(champion, tuning);
      return [`events.${i}`, `Theo sức ${champion.name}, người mạnh nhất server: ${name} có ${statLine(stats)}.`];
    }));
  },
};
