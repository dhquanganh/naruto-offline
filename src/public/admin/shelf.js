import { field, fold, h, number, numberInput, presets, short } from './dom.js';

/* Những phần dùng chung để hiện và chọn vật phẩm. */

const SLOTS = ['Vũ khí', 'Áo', 'Đai lưng', 'Dây chuyền', 'Băng trán', 'Bùa'];
const BATCH = 120; // vẽ dần khi cuộn, danh mục có hơn hai nghìn món

export const isEquip = (item) => item.slot !== undefined;
export const picture = (item, { count = 1, level = 0 } = {}) => [
  h('img', { src: item.icon, alt: '', loading: 'lazy', 'data-item': item.id }),
  level > 0 && h('span', { className: 'plus' }, `+${level}`),
  count > 1 && h('span', { className: 'num' }, short(count)),
];
export const about = (item) => [item.level > 1 && `Cấp ${item.level}`, isEquip(item) && SLOTS[item.slot], !item.works && 'Chưa có tác dụng'].filter(Boolean).join(', ');

export const heading = (item, sub) => h('div', { className: `what q${item.color}` },
  h('span', { className: 'slot' }, picture(item)),
  h('div', {}, h('h2', {}, item.name), h('p', {}, sub)));
/** Ghi chú của game về một món, và món đó dùng được chưa. */
export const remark = (item) => [
  item.note && h('p', { className: 'note' }, item.note),
  !item.works && h('p', { className: 'hint' }, 'Món này thuộc phần chưa có trong bản offline: để trong túi được nhưng dùng chưa có tác dụng.'),
  !item.exact && h('p', { className: 'hint' }, 'Máy này không có hình gốc của món này nên đang hiện hình gần giống. Trong game có thể thấy ô trống.'),
];

export function countField(value, max, choices) {
  const input = numberInput({ value, max, label: 'Số lượng' });
  input.el.autofocus = true;
  return { input, el: field('Số lượng', h('div', { className: 'pick' }, input.el, presets(input, choices.filter((n) => n <= max)))) };
}

/** Danh mục vật phẩm có ô tìm và bộ lọc. onpick(item): bấm vào một món; accept(item): chỉ hiện những món này. */
export function itemShelf(catalog, { hint, onpick, accept = () => true }) {
  const filter = { text: '', group: 'all', slot: '', color: '', idle: false };
  const shelf = h('div', { className: 'shelf' });
  const result = h('p', { className: 'hint', role: 'status' });
  const bottom = h('div');
  let found = [];
  let drawn = 0;
  const drawMore = () => {
    shelf.append(...found.slice(drawn, drawn + BATCH).map((item) =>
      h('button', { type: 'button', className: `good q${item.color}${item.works ? '' : ' idle'}`, onclick: () => onpick(item) },
        h('span', { className: 'slot' }, picture(item)), h('span', { className: 'good-text' }, h('b', {}, item.name), h('small', {}, about(item) || `Mã ${item.id}`)))));
    drawn = Math.min(found.length, drawn + BATCH);
  };
  new IntersectionObserver((seen) => { if (seen[0].isIntersecting && drawn < found.length) drawMore(); }, { rootMargin: '600px' }).observe(bottom);

  const offered = catalog.items.filter(accept);
  const searchable = offered.map((item) => ({ item, text: `${fold(item.name)} ${item.id}` }));
  const apply = () => {
    const words = fold(filter.text).split(/\s+/).filter(Boolean);
    found = searchable.filter(({ item, text }) =>
      (filter.idle || item.works) && (filter.group === 'all' || item.group === filter.group) && (filter.color === '' || item.color === Number(filter.color))
      && (filter.slot === '' || item.slot === Number(filter.slot)) && words.every((w) => text.includes(w))).map((r) => r.item);
    if (filter.group === 'equip') found.sort((a, b) => a.level - b.level || a.slot - b.slot);
    drawn = 0;
    shelf.replaceChildren();
    drawMore();
    result.textContent = found.length ? `${number(found.length)} món. ${hint}` : 'Không có món nào khớp. Thử bỏ bớt bộ lọc, hoặc đánh dấu hiện cả món chưa có tác dụng.';
    slot.hidden = filter.group !== 'equip';
    for (const b of groups.children) b.setAttribute('aria-pressed', String(b.dataset.group === filter.group));
  };
  const choose = (key, first, options) => h('select', { 'aria-label': first, onchange: (e) => { filter[key] = e.target.value; apply(); } }, h('option', { value: '' }, first), options.map(([value, name]) => h('option', { value }, name)));
  const slot = choose('slot', 'Mọi vị trí', SLOTS.map((name, i) => [i, name]));
  const groups = h('div', { className: 'groups' }, [['all', 'Tất cả'], ...Object.entries(catalog.groups).filter(([key]) => offered.some((item) => item.group === key))].map(([key, name]) => {
    const button = h('button', { type: 'button', onclick: () => { filter.group = key; filter.slot = ''; slot.value = ''; apply(); } }, name);
    button.dataset.group = key;
    return button;
  }));
  const el = h('div', { className: 'section' },
    h('div', { className: 'filters' },
      h('input', { type: 'search', placeholder: 'Tìm theo tên hoặc mã, không cần gõ dấu', 'aria-label': 'Tìm vật phẩm', oninput: (e) => { filter.text = e.target.value; apply(); } }),
      slot,
      choose('color', 'Mọi màu', [[1, 'Trắng'], [2, 'Xanh lá'], [3, 'Xanh dương'], [4, 'Tím'], [5, 'Cam'], [6, 'Đỏ']]),
      h('label', {}, h('input', { type: 'checkbox', onchange: (e) => { filter.idle = e.target.checked; apply(); } }), 'Hiện cả món chưa có tác dụng')),
    groups, result, shelf, bottom);
  apply();
  return el;
}
