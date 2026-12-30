import { z } from 'zod';
import { isBotBoost } from '../boosts.js';
import { fighterOf } from '../fighters.js';

/*
 * Các loại ô trong bảng cài đặt sự kiện. Một ô là một đối tượng JSON thuần, trang quản lý nhận nguyên nó để vẽ (public/admin/events),
 * còn server dùng chính nó để kiểm tra dữ liệu gửi lên, nên giới hạn chỉ phải ghi một chỗ.
 */

/** Tiền có thể trao làm phần thưởng: tên trong nhân vật -> tên hiện ra. */
export const MONEY = {
  gold: 'Nguyên bảo', gift: 'Phiếu', silver: 'Bạc', fame: 'Uy danh', arcana: 'Bí kỹ', exp: 'Kinh nghiệm', cards: 'Số thẻ',
  vigour: 'Tinh lực', transform: 'Điểm biến hình', tribute: 'Cống hiến', points: 'Điểm mỹ vị',
};
/** Những loại tiền mà client trừ được khi mua ở Cửa hàng. */
export const SHOP_MONEY = { gold: 'Nguyên bảo', silver: 'Bạc', fame: 'Uy danh', cards: 'Số thẻ', points: 'Điểm mỹ vị', tribute: 'Cống hiến' };
export const MOST = 2_000_000_000; // client giữ số bằng 32 bit
const MOST_SILVER = 999_999_999_999; // riêng bạc client nhận dạng chuỗi
export const MOST_THINGS = 999_999;

/** unit: chữ đứng sau ô; share: hiện thêm phần trăm so với cả cột, times là số lần mỗi dòng được tính. */
export const number = (label, { min = 0, max = MOST, unit, hint, share = false, times } = {}) => ({ kind: 'number', label, min, max, unit, hint, share, times });
/** Lưu dạng phần của một, trang quản lý hiện dạng phần trăm. */
export const percent = (label, { min = 0, max = 1, hint } = {}) => ({ kind: 'percent', label, min, max, hint });
export const toggle = (label, { hint } = {}) => ({ kind: 'toggle', label, hint });
/** Một cái tên ngắn, hiện trong hội thoại và trên thanh máu nên không nhận các dấu mà client hiểu là lệnh. */
export const text = (label, { min = 1, max = 40, hint } = {}) => ({ kind: 'text', label, min, max, hint });
export const choice = (label, options, { hint } = {}) => ({ kind: 'choice', label, options, hint });
/** Danh sách vật phẩm kèm số lượng. slots: tên từng ô, khi số ô là cố định. */
export const things = (label, { min = 1, max = 10, slots, hint } = {}) => ({ kind: 'things', label, min: slots?.length ?? min, max: slots?.length ?? max, slots, hint });
/** Phần thưởng gồm cả tiền lẫn vật phẩm. max: bảng của client vẽ được mấy ô, tiền cũng chiếm ô. */
export const prize = (label, { max = 10, hint } = {}) => ({ kind: 'prize', label, max, hint });
/** Danh sách bùa hay buff, ghi bằng mã món đồ của chúng. */
export const boosts = (label, { max = 20, hint } = {}) => ({ kind: 'boosts', label, max, hint });
/** Một món hàng, chỉ có mã. */
export const good = (label) => ({ kind: 'good', label });
/** Một nhẫn giả, 0 là để tự chọn. */
export const ninja = (label, { hint } = {}) => ({ kind: 'ninja', label, hint });
/** Một nhẫn giả hoặc quái làm đối thủ, dạng "ninja:1020" hay "quai:203", xem fighters.js. */
export const fighter = (label, { hint } = {}) => ({ kind: 'fighter', label, hint });
/** Một chỉ số của quái. Bỏ trống (null) là để game tự tính. rate: tỉ lệ lưu trên 10.000, trang quản lý hiện dạng phần trăm. */
export const stat = (label, { min = 0, max = MOST, rate = false, hint } = {}) => ({ kind: 'stat', label, min, max, rate, hint });
/** Số riêng của một dòng, không hiện ra: dòng mới được số lớn hơn mọi dòng đang có. */
export const serial = () => ({ kind: 'serial', label: 'Số riêng', min: 1, max: 99 });
/**
 * Nhiều dòng cùng dạng. names: tên từng dòng khi số dòng cố định; name: tên chung khi thêm bớt được; rising: cột phải tăng dần;
 * notes: lời giải thích riêng của từng dòng, chỉ hiện khi paged; loose: bỏ được dòng bất kỳ, không thì chỉ bỏ được dòng cuối (người chơi đã nhận mốc nào được nhớ theo số thứ tự); paged: mỗi dòng một trang;
 * titled: đường dẫn tới ô có tên để ghi lên nút của trang, hoặc nhiều đường dẫn thì lấy ô đầu tiên không trống; preview: mỗi trang có một câu do server tính từ các ô, xem preview trong events.js.
 */
export const rows = (label, fields, { names, name = 'Dòng', min = 1, max = 20, rising, loose = false, paged = false, notes, titled, preview = false, hint } = {}) => ({
  kind: 'rows', label, fields, names, name, min: names?.length ?? min, max: names?.length ?? max, rising, loose, paged, notes, titled, preview, hint,
});

const say = (n) => n.toLocaleString('vi');
const whole = (label, min, max) => {
  const message = `${label}: hãy nhập số nguyên từ ${say(min)} tới ${say(max)}`;
  return z.number({ error: message }).int(message).min(min, message).max(max, message);
};
const amount = (key) => whole(MONEY[key], 0, key === 'silver' ? MOST_SILVER : MOST).optional();

/** Cách kiểm tra từng loại ô. data: bảng dữ liệu của game. */
const SCHEMAS = {
  number: ({ label, min, max }) => whole(label, min, max),
  percent: ({ label, min, max }) => {
    const message = `${label}: hãy nhập từ ${min * 100}% tới ${max * 100}%`;
    return z.number({ error: message }).min(min, message).max(max, message);
  },
  toggle: ({ label }) => z.boolean({ error: `${label}: chỉ có bật hoặc tắt` }),
  choice: ({ label, options }) => z.enum(Object.keys(options), { error: `${label}: hãy chọn một mục trong danh sách` }),
  text: ({ label, min, max }) => {
    const message = `${label}: hãy nhập từ ${min} tới ${max} ký tự`;
    return z.string({ error: message }).trim().normalize('NFC').min(min, message).max(max, message).regex(/^[^<>/@|\p{Cc}]*$/u, `${label}: không dùng được các dấu < > / @ |`);
  },
  good: ({ label }, data) => z.number({ error: `${label}: hãy chọn một vật phẩm` }).refine((id) => data.items.has(id), `${label}: game không có vật phẩm này`),
  boosts: ({ label, max }, data) => z.array(z.number().refine((id) => isBotBoost(data.boosts.get(data.items.get(id)?.boost)), `${label}: có món không phải là buff dùng được`), { error: `${label}: thiếu dữ liệu` })
    .max(max, `${label}: tối đa ${max} buff`).transform((ids) => [...new Set(ids)]),
  ninja: ({ label }, data) => z.number({ error: `${label}: hãy chọn một nhẫn giả` }).refine((id) => id === 0 || data.recruits.has(id), `${label}: không chiêu mộ được nhẫn giả này`),
  fighter: ({ label }, data) => z.string({ error: `${label}: hãy chọn một quái` }).refine((key) => fighterOf(key, data), `${label}: game không có quái này`),
  stat: ({ label, min, max, rate }) => {
    const message = rate ? `${label}: hãy để trống hoặc nhập từ ${min / 100}% tới ${max / 100}%` : `${label}: hãy để trống hoặc nhập số nguyên từ ${say(min)} tới ${say(max)}`;
    return z.number({ error: message }).int(message).min(min, message).max(max, message).nullable();
  },
  serial: ({ label, min, max }) => whole(label, min, max),
  things: ({ label, min, max }, data) => {
    const message = min === max ? `${label}: cần đúng ${min} món` : `${label}: cần từ ${min} tới ${max} món`;
    return z.array(z.tuple([SCHEMAS.good({ label }, data), whole('Số lượng', 1, MOST_THINGS)]), { error: message }).min(min, message).max(max, message);
  },
  prize: ({ label, max }, data) => z.object({
    reward: z.object(Object.fromEntries(Object.keys(MONEY).map((key) => [key, amount(key)]))).transform((reward) => Object.fromEntries(Object.entries(reward).filter(([, n]) => n))),
    items: SCHEMAS.things({ label, min: 0, max }, data),
  }, { error: `${label}: thiếu dữ liệu` }).superRefine(({ reward, items }, ctx) => {
    const count = Object.keys(reward).length + items.length;
    if (!count || count > max) ctx.addIssue({ code: 'custom', message: `${label}: cần từ 1 tới ${max} món, tính cả tiền` });
  }),
  rows: ({ label, fields, name, names, min, max, rising }, data) => {
    const message = min === max ? `${label}: cần đúng ${min} dòng` : `${label}: cần từ ${min} tới ${max} dòng`;
    return z.array(schemaOf(fields, data), { error: message }).min(min, message).max(max, message).superRefine((list, ctx) => {
      const wrong = rising ? list.findIndex((row, i) => i && row[rising] <= list[i - 1][rising]) : -1;
      if (wrong > 0) ctx.addIssue({ code: 'custom', path: [wrong, rising], message: `${names?.[wrong] ?? `${name} ${wrong + 1}`}: ô "${fields[rising].label}" phải lớn hơn dòng ngay trên` });
    });
  },
};

export function schemaOf(fields, data) {
  return z.object(Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, SCHEMAS[field.kind](field, data)])), { error: 'Thiếu dữ liệu' });
}
