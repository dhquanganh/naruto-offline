import { dialogButtons, field, fold, h, number, numberInput, openDialog, presets } from '../dom.js';

const SLOTS = ['Vũ khí', 'Áo', 'Đai lưng', 'Dây chuyền', 'Băng trán', 'Bùa'];
const QUALITY = { 0: 'C', 5: 'B', 8: 'A', 12: 'S', 15: 'SS', 20: 'SSS' };
const PLACES = { bag: 'Túi', store: 'Kho', worn: 'Đang mặc' };
const BATCH = 120; // vẽ dần khi cuộn, danh mục có hơn hai nghìn món
const MAX_ADD = 999_999;
const MAX_EQUIP = 50;

const isEquip = (item) => item.slot !== undefined;

const picture = (item, { count = 1, level = 0 } = {}) => [
  h('img', { src: item.icon, alt: '', loading: 'lazy' }),
  level > 0 && h('span', { className: 'plus' }, `+${level}`),
  count > 1 && h('span', { className: 'num' }, count >= 100_000 ? `${Math.floor(count / 1000)}k` : number(count)),
];
const about = (item) => [item.level > 1 && `Cấp ${item.level}`, isEquip(item) && SLOTS[item.slot], !item.works && 'Chưa có tác dụng'].filter(Boolean).join(', ');

const heading = (item, sub) => h('div', { className: `what q${item.color}` },
  h('span', { className: 'slot' }, picture(item)),
  h('div', {}, h('h2', {}, item.name), h('p', {}, sub)));
const remark = (item) => [
  item.note && h('p', { className: 'note' }, item.note),
  !item.works && h('p', { className: 'hint' }, 'Món này thuộc phần chưa có trong bản offline: để trong túi được nhưng dùng chưa có tác dụng.'),
  !item.exact && h('p', { className: 'hint' }, 'Máy này không có hình gốc của món này nên đang hiện hình gần giống. Trong game có thể thấy ô trống.'),
];

/** Chọn cường hóa và phẩm chất của trang bị. */
function equipFields(item, { level, quality }, maxLevel) {
  const levelInput = numberInput({ value: level, max: maxLevel, label: 'Cường hóa' });
  const qualityInput = h('select', {}, item.qualities.map((q) => h('option', { value: q }, `${QUALITY[q] ?? q}${q ? ` (chỉ số +${q}%)` : ''}`)));
  qualityInput.value = item.qualities.includes(quality) ? quality : item.qualities[0];
  return {
    el: [field('Cường hóa', h('div', { className: 'pick' }, levelInput.el, presets(levelInput, [0, 40, 80, maxLevel], (n) => `+${n}`))), field('Phẩm chất', qualityInput)],
    get value() { return { level: levelInput.value, quality: Number(qualityInput.value) }; },
  };
}

function countField(value, max, choices) {
  const input = numberInput({ value, max, label: 'Số lượng' });
  input.el.autofocus = true;
  return { input, el: field('Số lượng', h('div', { className: 'pick' }, input.el, presets(input, choices.filter((n) => n <= max)))) };
}

export function itemsTab({ detail, catalog, change }) {
  const byId = new Map(catalog.items.map((i) => [i.id, i]));
  const ninjaNames = new Map(catalog.ninjas.flatMap((n) => n.steps.map((s) => [s.id, s.name])));
  let { character } = detail;

  // ---- Đang có ----

  const owned = h('div', { className: 'stack' });
  const editEntry = (entry, item) => {
    const equip = isEquip(item) && equipFields(item, entry, catalog.maxLevel);
    const count = !equip && item.stack > 1 && countField(entry.count, item.stack, [1, 10, 99, 999]);
    const remove = h('button', { type: 'button', className: 'danger' }, 'Xóa món này');
    const dialog = openDialog((close) => [
      heading(item, [PLACES[entry.place] + (entry.place === 'worn' ? `: ${ninjaNames.get(entry.wearer) ?? character.name}` : ''), about(item)].filter(Boolean).join(', ')),
      remark(item), equip.el, count.el,
      equip || count ? dialogButtons(close, 'Lưu', { extra: remove }) : h('div', { className: 'row end' }, remove, h('button', { type: 'button', onclick: close }, 'Đóng')),
    ].flat().filter(Boolean), () => change('PATCH', `/items/${entry.id}`, equip ? equip.value : { count: Math.max(1, count.input.value) }, `Đã lưu ${item.name}`));
    remove.addEventListener('click', () => change('DELETE', `/items/${entry.id}`, undefined, `Đã xóa ${item.name}`).then(() => dialog.close(), (err) => {
      const error = dialog.querySelector('.error');
      error.textContent = err.message;
      error.hidden = false;
    }));
  };
  const drawOwned = () => owned.replaceChildren(...Object.entries(PLACES).map(([place, name]) => {
    const entries = character.items.filter((e) => e.place === place);
    const room = character.room[place];
    if (!entries.length && place !== 'bag') return null;
    return h('section', { className: 'section' },
      h('h3', {}, name, h('span', { className: 'hint' }, room ? ` ${room[0]}/${room[1]} ô` : ` ${entries.length} món`)),
      entries.length ? h('div', { className: 'bag' }, entries.map((entry) => {
        const item = byId.get(entry.itemId);
        return h('button', { type: 'button', className: `slot q${item.color}`, title: item.name, 'aria-label': `${item.name}, ${entry.count}`, onclick: () => editEntry(entry, item) }, picture(item, entry));
      })) : h('p', { className: 'hint' }, 'Túi đang trống. Bấm một món ở danh mục để thêm.'));
  }).filter(Boolean));

  // ---- Danh mục ----

  const addItem = (item) => {
    const equip = isEquip(item) && equipFields(item, { level: 0, quality: Math.max(...item.qualities) }, catalog.maxLevel);
    const count = countField(1, item.stack > 1 ? MAX_ADD : MAX_EQUIP, item.stack > 1 ? [10, 99, 999, 9999] : [1, 5, 10]);
    openDialog((close) => [heading(item, `Mã ${item.id}${about(item) ? `, ${about(item)}` : ''}`), remark(item), count.el, equip.el, dialogButtons(close, 'Thêm vào túi')].flat().filter(Boolean),
      () => change('POST', '/items', { itemId: item.id, count: Math.max(1, count.input.value), ...(equip && equip.value) },
        ({ added }) => (added < count.input.value ? `Hết chỗ chứa, chỉ thêm được ${number(added)} ${item.name}` : `Đã thêm ${number(added)} ${item.name}`)));
  };

  const filter = { text: '', group: 'all', slot: '', color: '', idle: false };
  const shelf = h('div', { className: 'shelf' });
  const result = h('p', { className: 'hint', role: 'status' });
  const bottom = h('div');
  let found = [];
  let drawn = 0;
  const drawMore = () => {
    shelf.append(...found.slice(drawn, drawn + BATCH).map((item) =>
      h('button', { type: 'button', className: `good q${item.color}${item.works ? '' : ' idle'}`, onclick: () => addItem(item) },
        h('span', { className: 'slot' }, picture(item)), h('span', { className: 'good-text' }, h('b', {}, item.name), h('small', {}, about(item) || `Mã ${item.id}`)))));
    drawn = Math.min(found.length, drawn + BATCH);
  };
  new IntersectionObserver((seen) => { if (seen[0].isIntersecting && drawn < found.length) drawMore(); }, { rootMargin: '600px' }).observe(bottom);

  const searchable = catalog.items.map((item) => ({ item, text: `${fold(item.name)} ${item.id}` }));
  const apply = () => {
    const words = fold(filter.text).split(/\s+/).filter(Boolean);
    found = searchable.filter(({ item, text }) =>
      (filter.idle || item.works) && (filter.group === 'all' || item.group === filter.group) && (filter.color === '' || item.color === Number(filter.color))
      && (filter.slot === '' || item.slot === Number(filter.slot)) && words.every((w) => text.includes(w))).map((r) => r.item);
    if (filter.group === 'equip') found.sort((a, b) => a.level - b.level || a.slot - b.slot);
    drawn = 0;
    shelf.replaceChildren();
    drawMore();
    result.textContent = found.length ? `${number(found.length)} món. Bấm vào món cần thêm.` : 'Không có món nào khớp. Thử bỏ bớt bộ lọc, hoặc đánh dấu hiện cả món chưa có tác dụng.';
    slot.hidden = filter.group !== 'equip';
    for (const b of groups.children) b.setAttribute('aria-pressed', String(b.dataset.group === filter.group));
  };
  const choose = (key, first, options) => h('select', { 'aria-label': first, onchange: (e) => { filter[key] = e.target.value; apply(); } }, h('option', { value: '' }, first), options.map(([value, name]) => h('option', { value }, name)));
  const slot = choose('slot', 'Mọi vị trí', SLOTS.map((name, i) => [i, name]));
  const groups = h('div', { className: 'groups' }, [['all', 'Tất cả'], ...Object.entries(catalog.groups)].map(([key, name]) => {
    const button = h('button', { type: 'button', onclick: () => { filter.group = key; filter.slot = ''; slot.value = ''; apply(); } }, name);
    button.dataset.group = key;
    return button;
  }));
  const shop = h('section', { className: 'section' },
    h('h2', {}, 'Thêm vật phẩm'),
    h('div', { className: 'filters' },
      h('input', { type: 'search', placeholder: 'Tìm theo tên hoặc mã, không cần gõ dấu', 'aria-label': 'Tìm vật phẩm', oninput: (e) => { filter.text = e.target.value; apply(); } }),
      slot,
      choose('color', 'Mọi màu', [[1, 'Trắng'], [2, 'Xanh lá'], [3, 'Xanh dương'], [4, 'Tím'], [5, 'Cam'], [6, 'Đỏ']]),
      h('label', {}, h('input', { type: 'checkbox', onchange: (e) => { filter.idle = e.target.checked; apply(); } }), 'Hiện cả món chưa có tác dụng')),
    groups, result, shelf, bottom);

  drawOwned();
  apply();
  return {
    el: h('div', { className: 'items' }, h('div', { className: 'section' }, h('h2', {}, 'Đang có'), h('p', { className: 'hint' }, 'Bấm vào một món để sửa hoặc xóa.'), owned), shop),
    update(next) {
      character = next.character;
      if (character) drawOwned();
    },
  };
}
