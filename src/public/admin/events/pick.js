import { dialogButtons, fold, h, number, openDialog } from '../dom.js';
import { about, countField, heading, itemShelf, remark } from '../shelf.js';

/*
 * Hộp chọn món quà. Một món là { id, count } với vật phẩm, hoặc { money, count } với tiền.
 * ctx: { catalog, items: Map mã -> vật phẩm, money: { khóa: tên }, mostThings }.
 */
const STEPS = { item: [1, 5, 10, 50, 100], money: [100, 10_000, 1_000_000, 100_000_000] };
const MOST_MONEY = 2_000_000_000;
const MOST_SILVER = 999_999_999_999;

const UNKNOWN = { icon: '/_app/admin/glyphs/scroll.svg', color: 0, works: true, exact: true, level: 0 };
/** Vật phẩm hoặc loại tiền, cùng một dạng { name, icon, color } để vẽ. */
export const faceOf = (ctx, { id, money }) => (money
  ? { ...UNKNOWN, name: ctx.money[money], icon: ctx.catalog.currencies[money], color: 5 }
  : ctx.items.get(id) ?? { ...UNKNOWN, name: `Mã ${id}, không có trong game` });

/** Mở danh mục để chọn. money: những loại tiền còn chọn được; bỏ trống thì chỉ có vật phẩm. */
export function pickThing(ctx, { title, money = [], accept, onpick }) {
  const choose = (thing) => {
    dialog.close();
    onpick(thing);
  };
  const dialog = openDialog((close) => [
    h('div', { className: 'section-head' }, h('h2', {}, title), h('button', { type: 'button', onclick: close }, 'Đóng')),
    money.length > 0 && h('div', { className: 'coins' }, money.map((key) => h('button', { type: 'button', onclick: () => choose({ money: key }) }, h('img', { src: ctx.catalog.currencies[key], alt: '' }), ctx.money[key]))),
    itemShelf(ctx.catalog, { hint: 'Bấm vào món muốn chọn.', accept, onpick: (item) => choose({ id: item.id }) }),
  ], () => {}, { wide: true });
}

/** Sửa số lượng, đổi sang món khác hoặc bỏ. onchange(thing) nhận món mới, null là bỏ. */
export function editThing(ctx, thing, { isNew = false, removable = true, money, onchange }) {
  const face = faceOf(ctx, thing);
  const most = thing.money ? (thing.money === 'silver' ? MOST_SILVER : MOST_MONEY) : ctx.mostThings;
  const count = countField(thing.count ?? 1, most, STEPS[thing.money ? 'money' : 'item']);
  const act = (label, className, run) => h('button', { type: 'button', className, onclick: () => { dialog.close(); run(); } }, label);
  const swap = () => pickThing(ctx, { title: 'Đổi sang món khác', money, onpick: (next) => editThing(ctx, { ...next, count: next.money || thing.money ? 1 : thing.count }, { isNew: true, removable, money, onchange }) });
  const dialog = openDialog((close) => [
    heading(face, thing.money ? 'Cộng thẳng cho người chơi, không chiếm ô trong túi' : [`Mã ${thing.id}`, about(face)].filter(Boolean).join(', ')),
    ...(thing.money ? [] : remark(face)), count.el,
    dialogButtons(close, isNew ? 'Chọn' : 'Xong', { extra: !isNew && [act('Đổi món khác', '', swap), removable && act('Bỏ', 'danger', () => onchange(null))] }),
  ], () => onchange({ ...thing, count: Math.max(1, count.input.value) }));
}

const FOES_SHOWN = 120;
const portrait = (appr) => `/admin/portraits/head/${appr}.svg`;
export const foeOf = (ctx, key) => ctx.foes.get(key) ?? { name: 'Không có trong game', appr: 0, level: 0 };
export const foeFace = ({ appr }) => (appr ? h('img', { className: 'face', src: portrait(appr), alt: '', loading: 'lazy' }) : h('span', { className: 'face none' }, '?'));

/** Chọn một quái để làm đối thủ: nhẫn giả hoặc quái trong bảng của game. */
export function pickFoe(ctx, { title, onpick }) {
  const list = h('div', { className: 'faces' });
  const result = h('p', { className: 'hint', role: 'status' });
  const all = [...ctx.foes.values()].map((f) => ({ ...f, text: fold(f.name) }));
  const search = h('input', { type: 'search', placeholder: 'Tìm theo tên, ví dụ: itachi, shukaku', 'aria-label': 'Tìm quái' });
  const source = h('select', { 'aria-label': 'Loại' }, [['', 'Tất cả'], ['ninja', 'Nhẫn giả'], ['quai', 'Quái']].map(([value, name]) => h('option', { value }, name)));
  const draw = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const found = all.filter((f) => f.key.startsWith(source.value) && words.every((w) => f.text.includes(w)));
    result.textContent = found.length > FOES_SHOWN ? `${number(found.length)} kết quả, đang hiện ${FOES_SHOWN}. Gõ tên để tìm nhanh hơn.` : found.length ? `${found.length} kết quả.` : 'Không có quái nào khớp.';
    list.replaceChildren(...found.slice(0, FOES_SHOWN).map((f) => h('button', { type: 'button', className: 'user', onclick: () => { dialog.close(); onpick(f.key); } },
      foeFace(f), h('span', { className: 'user-text' }, h('b', {}, f.name), h('small', {}, f.level ? `Quái cấp ${f.level}` : 'Nhẫn giả')))));
  };
  search.addEventListener('input', draw);
  source.addEventListener('change', draw);
  const dialog = openDialog((close) => [
    h('div', { className: 'section-head' }, h('h2', {}, title), h('button', { type: 'button', onclick: close }, 'Đóng')),
    h('div', { className: 'filters' }, search, source), result, list,
  ], () => {}, { wide: true });
  draw();
}

/** Chọn một nhẫn giả. onpick(0) là để tự đổi. */
export function pickNinja(ctx, { title, none, onpick }) {
  const list = h('div', { className: 'faces' });
  const choose = (id) => { dialog.close(); onpick(id); };
  const people = ctx.catalog.ninjas.map((n) => ({ ...n, text: fold(n.name), first: n.steps[0] })).filter((n) => n.first.rank); // vĩ thú không có hạng
  const draw = (text = '') => {
    const words = fold(text).split(/\s+/).filter(Boolean);
    list.replaceChildren(...people.filter((n) => words.every((w) => n.text.includes(w))).map((n) =>
      h('button', { type: 'button', className: 'user', onclick: () => choose(n.id) }, h('img', { className: 'face', src: `/admin/portraits/head/${n.first.appr}.svg`, alt: '', loading: 'lazy' }),
        h('span', { className: 'user-text' }, h('b', {}, n.name), h('small', {}, `Hạng ${n.first.rank}, cấp ${n.level}`)))));
    if (!list.children.length) list.append(h('p', { className: 'hint' }, 'Không có nhẫn giả nào khớp.'));
  };
  const dialog = openDialog((close) => [
    h('div', { className: 'section-head' }, h('h2', {}, title), h('button', { type: 'button', onclick: close }, 'Đóng')),
    h('div', { className: 'filters' }, h('input', { type: 'search', placeholder: 'Tìm theo tên, không cần gõ dấu', 'aria-label': 'Tìm nhẫn giả', oninput: (e) => draw(e.target.value) }), h('button', { type: 'button', onclick: () => choose(0) }, none)),
    list,
  ], () => {}, { wide: true });
  draw();
}
