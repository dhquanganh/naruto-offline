import { BOT_COUNT, ELITE_BOTS } from '../data/arena.js';
import { THING as T } from '../data/fun.js';
import { isBotBoost } from '../boosts.js';
import { boosts, number, rows, toggle } from './fields.js';

/* Buff của bot ở trang quản lý. Bot dùng buff như người chơi: ngoài đấu trường, chúng còn mang vào Đại chiến Nhẫn giả, hộ tống, giải liên server... */

const MOST = 40;
const hint = 'Bấm + để thêm. Hai buff cùng loại thì cái cấp cao hơn có tác dụng. Buff bạn tự tạo cũng chọn được.';
const FIELDS = {
  from: number('Từ hạng', { min: 1, max: BOT_COUNT }),
  to: number('Tới hạng', { min: 1, max: BOT_COUNT, hint: `Bảng đấu trường có ${BOT_COUNT} bot. Hạng ở đây là hạng gốc của bot, không đổi khi người chơi chen vào.` }),
  buffs: boosts('Buff', { max: MOST, hint }),
};

export const BOT_SETTINGS = {
  key: 'bots', group: 'bots', name: 'Buff của bot', icon: T.FRUIT,
  when: ({ arena }) => `${arena.length} nhóm hạng`,
  note: 'Bot dùng buff cả ngày, không hết hạn. Lưu xong là có hiệu lực từ trận kế tiếp.',
  defaults: (data) => {
    const buffs = shopBuffs(data);
    return { arena: [{ from: 1, to: ELITE_BOTS, buffs }], cupByShare: true, cupBuffs: buffs };
  },
  sections: [
    { title: 'Bot đấu trường', hint: 'Bot nằm trong nhiều nhóm thì có buff của tất cả các nhóm đó.', fields: { arena: rows('Nhóm', FIELDS, { name: 'Nhóm', max: 20, paged: true, loose: true, preview: true }) } },
    { title: 'Bot dự giải liên server', hint: 'Kỳ giải đã tính xong thì không đổi, buff mới có tác dụng từ kỳ sau.', fields: {
      cupByShare: toggle('Bot yếu chỉ có một phần', { hint: 'Bật thì bot nâng được bao nhiêu phần sẽ có chừng ấy phần số buff. Tắt thì ai cũng có đủ.' }),
      cupBuffs: boosts('Buff', { max: MOST, hint }),
    } },
  ],
  check: ({ arena }) => {
    const bad = arena.findIndex(({ from, to }) => to < from);
    return bad < 0 ? null : [['arena', bad, 'to'], 'Hạng cuối phải bằng hoặc lớn hơn hạng đầu'];
  },
  preview: ({ arena }, game) => Object.fromEntries(arena.map(({ from }, i) => {
    const buffs = arena.filter((r) => r.from <= from && from <= r.to).flatMap((r) => r.buffs);
    const { name, plain, buffed } = game.arenaBots.sample(from, buffs);
    return [`arena.${i}`, `${name}, hạng ${from}: lực chiến ${plain.toLocaleString('vi')} khi không có buff, ${buffed.toLocaleString('vi')} với các buff đang chọn.`];
  })),
};

/** Mọi bùa bán sẵn ở Cửa hàng, loại nào có nhiều cấp thì lấy cấp cao nhất. */
function shopBuffs({ items, boosts: all, sales }) {
  const sold = (sales.Buffshop ?? []).map(({ id }) => ({ id, boost: all.get(items.get(id)?.boost) })).filter(({ boost }) => isBotBoost(boost));
  return [...Map.groupBy(sold, ({ boost }) => boost.kind).values()].map((same) => same.reduce((best, b) => (b.boost.level > best.boost.level ? b : best)).id);
}
