import { h, number, numberInput } from '../dom.js';
import { picture } from '../shelf.js';
import { editThing, faceOf, foeFace, foeOf, pickFoe, pickNinja, pickThing } from './pick.js';

/*
 * Vẽ từng loại ô mà server mô tả (src/game/settings/fields.js). Mỗi hàm nhận { field, value, set, path, ctx }: set(value) ghi giá trị mới vào
 * bản nháp; path là đường dẫn tới ô, trùng với đường dẫn trong lời báo lỗi của server; ctx.pages nhớ đang mở trang nào của những ô nhiều trang.
 */
const hintOf = (field) => field.hint && h('small', { className: 'hint' }, field.hint);
const place = (path, props = {}) => { const el = h('div', props); el.dataset.path = path; return el; };

const LONG = 9_999_999_999; // số dài hơn thế thì cần ô rộng

const DRAW = {
  number({ field, value, set }) {
    const input = numberInput({ value, max: field.max, label: field.label, oninput: set });
    if (field.max > LONG) input.el.classList.add('long');
    return h('span', { className: 'with-unit' }, input.el, field.unit && h('span', {}, field.unit));
  },
  percent({ field, value, set }) {
    const input = numberInput({ value: Math.round(value * 100), max: Math.round(field.max * 100), label: field.label, oninput: (n) => set(n / 100) });
    return h('span', { className: 'with-unit' }, input.el, h('span', {}, '%'));
  },
  toggle: ({ field, value, set }) => h('input', { type: 'checkbox', checked: value, 'aria-label': field.label, title: field.hint, onchange: (e) => set(e.target.checked) }),
  text: ({ field, value, set }) => {
    const input = h('input', { type: 'text', value, maxLength: field.max, autocomplete: 'off', 'aria-label': field.label, oninput: () => set(input.value) });
    return input;
  },
  choice({ field, value, set }) {
    const select = h('select', { 'aria-label': field.label, onchange: () => set(select.value) }, Object.entries(field.options).map(([key, name]) => h('option', { value: key }, name)));
    select.value = value;
    return select;
  },
  things: ({ field, value, set, ctx }) => slots({ field, ctx, things: value.map(([id, count]) => ({ id, count })), save: (list) => set(list.map(({ id, count }) => [id, count])) }),
  prize: ({ field, value, set, ctx }) => slots({
    field: { ...field, min: 0 }, ctx, withMoney: true,
    things: [...Object.entries(value.reward).map(([money, count]) => ({ money, count })), ...value.items.map(([id, count]) => ({ id, count }))],
    save: (list) => set({ reward: Object.fromEntries(list.filter((t) => t.money).map((t) => [t.money, t.count])), items: list.filter((t) => !t.money).map((t) => [t.id, t.count]) }),
  }),
  boosts({ field, value, set, ctx }) {
    const el = h('div', { className: 'buff-list' });
    const update = (list) => { value = list; set(list); draw(); };
    const add = () => pickThing(ctx, { title: 'Thêm buff', accept: (item) => item.buff && !value.includes(item.id), onpick: ({ id }) => update([...value, id]) });
    function draw() {
      el.replaceChildren(...value.map((id) => {
        const face = faceOf(ctx, { id });
        return h('div', { className: 'buff-line' }, h('span', { className: `slot q${face.color}` }, picture(face)), h('span', { className: `good-text q${face.color}` }, h('b', {}, face.name), face.note && h('small', {}, face.note)),
          h('button', { type: 'button', className: 'quiet drop', title: `Bỏ ${face.name}`, 'aria-label': `Bỏ ${face.name}`, onclick: () => update(value.filter((other) => other !== id)) }, '✕'));
      }), ...(value.length < field.max ? [h('button', { type: 'button', className: 'slot add', title: 'Thêm buff', 'aria-label': 'Thêm buff', onclick: add }, '+')] : []));
      if (!value.length) el.prepend(h('span', { className: 'hint' }, 'Chưa có buff nào.'));
    }
    draw();
    return el;
  },
  good({ field, value, set, ctx }) {
    const el = h('div');
    const draw = (id) => {
      const face = faceOf(ctx, { id });
      el.replaceChildren(h('button', { type: 'button', className: `good q${face.color}`, onclick: () => pickThing(ctx, { title: field.label, onpick: (next) => { set(next.id); draw(next.id); } }) },
        h('span', { className: 'slot' }, picture(face)), h('span', { className: 'good-text' }, h('b', {}, face.name), h('small', {}, `Mã ${id}`))));
    };
    draw(value);
    return el;
  },
  ninja({ field, value, set, ctx }) {
    const el = h('div');
    const none = 'Tự đổi mỗi đợt';
    const draw = (id) => {
      const person = ctx.catalog.ninjas.find((n) => n.steps.some((s) => s.id === id));
      el.replaceChildren(h('button', { type: 'button', className: 'good', onclick: () => pickNinja(ctx, { title: field.label, none, onpick: (next) => { set(next); draw(next); } }) },
        person ? h('img', { className: 'face', src: `/admin/portraits/head/${person.steps[0].appr}.svg`, alt: '' }) : h('span', { className: 'face none' }, '?'),
        h('span', { className: 'good-text' }, h('b', {}, person?.name ?? none), h('small', {}, person ? `Hạng ${person.steps[0].rank}` : 'Bấm để chọn người'))));
    };
    draw(value);
    return el;
  },
  fighter({ field, value, set, ctx }) {
    const el = h('div');
    const draw = (key) => {
      const foe = foeOf(ctx, key);
      el.replaceChildren(h('button', { type: 'button', className: 'good', onclick: () => pickFoe(ctx, { title: `Chọn ${field.label.toLowerCase()}`, onpick: (next) => { set(next); draw(next); } }) },
        foeFace(foe), h('span', { className: 'good-text' }, h('b', {}, foe.name), h('small', {}, `${foe.level ? `Quái cấp ${foe.level}` : 'Nhẫn giả'}, bấm để đổi`))));
    };
    draw(value);
    return el;
  },
  /** Để trống là tự tính. Tỉ lệ lưu trên 10.000, hiện phần trăm. */
  stat({ field, value, set }) {
    const unit = field.rate ? 100 : 1;
    const input = h('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', placeholder: 'Tự tính', className: field.max > LONG ? 'long' : '', value: value === null ? '' : number(value / unit), 'aria-label': field.label });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '');
      const next = digits ? Math.min(field.max / unit, Number(digits)) : null;
      input.value = next === null ? '' : number(next);
      set(next === null ? null : next * unit);
    });
    return h('span', { className: 'with-unit' }, input, field.rate && h('span', {}, '%'));
  },
  rows: (args) => (args.field.paged ? pagedRows(args) : tableRows(args)),
};

/** Một hàng ô hình: tiền và vật phẩm, bấm để sửa, ô cuối để thêm. */
function slots({ field, ctx, things, save, withMoney = false }) {
  const el = h('div', { className: 'gifts' });
  const { min = 0, max, slots: names } = field;
  const update = (list) => {
    things = list;
    save(things);
    draw();
  };
  const moneyLeft = (except) => (withMoney ? Object.keys(ctx.money).filter((key) => key === except || !things.some((t) => t.money === key)) : []);
  const edit = (thing, i) => editThing(ctx, thing, { removable: things.length > min, money: moneyLeft(thing.money), onchange: (next) => update(next ? things.with(i, next) : things.toSpliced(i, 1)) });
  const add = () => pickThing(ctx, { title: 'Thêm phần thưởng', money: moneyLeft(), onpick: (next) => editThing(ctx, next, { isNew: true, money: moneyLeft(), onchange: (thing) => update([...things, thing]) }) });
  function draw() {
    el.replaceChildren(...things.map((thing, i) => {
      const face = faceOf(ctx, thing);
      const label = `${face.name}, ${number(thing.count)}`;
      const slot = h('button', { type: 'button', className: `slot q${face.color}`, title: label, 'aria-label': names ? `${names[i]}: ${label}` : label, onclick: () => edit(thing, i) }, picture(face, { count: thing.count }));
      if (max === 1) return h('div', { className: 'gift-line' }, slot, h('span', { className: `good-text q${face.color}` }, h('b', {}, face.name), h('small', {}, `Số lượng ${number(thing.count)}`)));
      return names && max > 1 ? h('div', { className: 'gift' }, slot, h('small', {}, names[i])) : slot;
    }), ...(things.length < max ? [h('button', { type: 'button', className: 'slot add', title: 'Thêm phần thưởng', 'aria-label': 'Thêm phần thưởng', onclick: add }, '+')] : []));
  }
  draw();
  return el;
}

/** Giá trị ban đầu của một dòng mới, khi chưa có dòng nào để chép theo. */
const blank = { number: (f) => Math.max(1, f.min), percent: (f) => f.min, toggle: () => false, text: () => '', choice: (f) => Object.keys(f.options)[0], things: () => [], boosts: () => [], prize: () => ({ reward: {}, items: [] }), good: () => 0, ninja: () => 0, fighter: () => '', stat: () => null, serial: () => 1, rows: () => [] };
const blankRow = (fields) => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, blank[field.kind](field)]));

const nameOf = (field, i) => field.names?.[i] ?? `${field.name} ${i + 1}`;

/** Các dòng xếp thành bảng, mỗi ô một cột. */
function tableRows({ field, value, set, path, ctx }) {
  const columns = Object.entries(field.fields);
  const shared = columns.find(([, f]) => f.share);
  const canGrow = field.min !== field.max;
  const el = h('div', { className: 'table' });
  el.style.setProperty('--columns', ['minmax(64px, max-content)', ...columns.map(([, f]) => WIDTH[f.kind] ?? 'max-content'), ...(shared ? ['64px'] : []), ...(canGrow ? ['40px'] : [])].join(' '));
  let list = value;
  let parts = [];

  const showShares = () => {
    if (!shared) return;
    const [key, { times }] = shared;
    const sizes = list.map((row, i) => row[key] * (times?.[i] ?? 1));
    const total = sizes.reduce((a, b) => a + b, 0);
    parts.forEach((part, i) => { part.textContent = total ? `${((sizes[i] / total) * 100).toLocaleString('vi', { maximumFractionDigits: 1 })}%` : '0%'; });
  };
  const update = (next, redraw = true) => {
    list = next;
    set(list);
    if (redraw) draw();
    else showShares();
  };
  const addRow = () => {
    const last = list.at(-1);
    const row = structuredClone(last ?? blankRow(field.fields));
    if (field.rising && last) row[field.rising] = Math.min(field.fields[field.rising].max, last[field.rising] * 2);
    const [goodKey, goodField] = columns.find(([, f]) => f.kind === 'good') ?? [];
    if (goodKey) pickThing(ctx, { title: goodField.label, onpick: ({ id }) => update([...list, { ...row, [goodKey]: id }]) });
    else update([...list, row]);
  };
  function draw() {
    parts = list.map(() => h('span', { className: 'part', title: 'Cơ hội trúng' }));
    const head = h('div', { className: 'line head', 'aria-hidden': 'true' }, h('span'), columns.map(([, f]) => h('span', { title: f.hint }, f.label)), shared && h('span', {}, 'Cơ hội'), canGrow && h('span'));
    const lines = list.map((row, i) => h('div', { className: `line${i === list.length - 1 ? ' last' : ''}` },
      h('b', {}, nameOf(field, i)),
      columns.map(([key, f]) => {
        const cell = place(`${path}.${i}.${key}`, { className: 'cell' });
        cell.dataset.label = f.label;
        cell.append(DRAW[f.kind]({ field: f, value: row[key], path: `${path}.${i}.${key}`, ctx, set: (next) => update(list.with(i, { ...list[i], [key]: next }), false) }));
        return cell;
      }),
      shared && parts[i],
      canGrow && (field.loose || i === list.length - 1) && list.length > field.min
        ? h('button', { type: 'button', className: 'quiet drop', title: `Bỏ ${nameOf(field, i)}`, 'aria-label': `Bỏ ${nameOf(field, i)}`, onclick: () => update(list.toSpliced(i, 1)) }, '✕') : canGrow && h('span')));
    el.replaceChildren(head, ...lines, ...(canGrow && list.length < field.max ? [h('div', { className: 'row' }, h('button', { type: 'button', onclick: addRow }, `Thêm ${field.name.toLowerCase()}`))] : []));
    if (!list.length) el.firstChild.replaceWith(h('p', { className: 'hint' }, 'Chưa có dòng nào.'));
    showShares();
  }
  draw();
  return el;
}
/** Bề rộng cột theo loại ô. */
const WIDTH = { things: 'minmax(180px, 1fr)', prize: 'minmax(220px, 1fr)', good: 'minmax(200px, 320px)', ninja: 'minmax(200px, 320px)', toggle: '80px', choice: '150px' };

/** Tên ghi trên nút của một trang, kèm tên quái hoặc tên đã đặt nếu trang có ô đó. */
function titleOf(field, row, i, ctx) {
  for (const at of [field.titled ?? []].flat()) {
    const name = at.split('.').reduce((value, key) => value?.[key], row);
    if (name) return `${i + 1}. ${field.fields[at]?.kind === 'text' ? name : foeOf(ctx, name).name}`;
  }
  return nameOf(field, i);
}

/** Nhiều dòng lớn: mỗi lúc hiện một dòng, chọn bằng hàng nút. Số dòng không cố định thì thêm bớt được. */
function pagedRows({ field, value, set, path, ctx }) {
  const body = h('div', { className: 'section' });
  const tabs = h('div', { className: 'groups' });
  const canGrow = field.min !== field.max;
  const own = field.name?.toLowerCase();
  let list = value;
  const update = (next) => {
    list = next;
    set(list);
  };
  const add = () => {
    const row = structuredClone(list.at(-1) ?? blankRow(field.fields));
    for (const [key, f] of Object.entries(field.fields)) {
      if (f.kind === 'serial') row[key] = Math.max(0, ...list.map((r) => r[key])) + 1;
      if (f.kind === 'text' && !f.min) row[key] = ''; // tên của dòng trước không hợp với dòng mới
    }
    update([...list, row]);
    show(list.length - 1);
  };
  const drop = (i) => {
    update(list.toSpliced(i, 1));
    show(Math.min(i, list.length - 1));
  };
  const drawTabs = (current) => tabs.replaceChildren(...list.map((row, i) => h('button', { type: 'button', 'aria-pressed': String(i === current), onclick: () => show(i) }, titleOf(field, row, i, ctx))),
    ...(canGrow && list.length < field.max ? [h('button', { type: 'button', className: 'add-page', onclick: add }, `Thêm ${own}`)] : []));
  const show = (wanted) => {
    const i = Math.min(wanted, list.length - 1);
    ctx.pages.open.set(path, i);
    drawTabs(i);
    const preview = field.preview && h('p', { className: 'note', hidden: true });
    if (preview) preview.dataset.preview = `${path}.${i}`;
    body.replaceChildren(...[
      field.notes && h('p', { className: 'hint' }, field.notes[i]),
      ...drawFields({ fields: field.fields, value: list[i], path: `${path}.${i}`, ctx, set: (next) => { update(list.with(i, next)); if (field.titled) drawTabs(i); } }),
      preview,
      canGrow && list.length > field.min && h('div', { className: 'row' }, h('button', { type: 'button', className: 'danger', onclick: () => drop(i) }, `Bỏ ${own} này`)),
    ].filter(Boolean));
    ctx.refresh?.();
  };
  ctx.pages.show.set(path, show);
  show(ctx.pages.open.get(path) ?? 0);
  return h('div', { className: 'section' }, tabs, body);
}

const SMALL = new Set(['number', 'percent', 'toggle', 'text', 'choice', 'ninja', 'fighter', 'stat']);
const HIDDEN = new Set(['serial']);
/** Vẽ các ô của một nhóm. Ô nhỏ xếp cạnh nhau, ô lớn mỗi cái một hàng. */
export function drawFields({ fields, value, set, path = '', ctx }) {
  let current = value;
  const drawn = Object.entries(fields).filter(([, field]) => !HIDDEN.has(field.kind)).map(([key, field]) => {
    const at = path ? `${path}.${key}` : key;
    const cell = place(at, { className: SMALL.has(field.kind) ? 'field' : 'section' });
    const control = DRAW[field.kind]({ field, value: value[key], path: at, ctx, set: (next) => { current = { ...current, [key]: next }; set(current); } });
    cell.append(...[SMALL.has(field.kind) ? h('span', {}, field.label) : path && h('h4', {}, field.label), !SMALL.has(field.kind) && hintOf(field), control, SMALL.has(field.kind) && hintOf(field)].filter(Boolean));
    return { cell, small: SMALL.has(field.kind) };
  });
  const small = drawn.filter((d) => d.small).map((d) => d.cell);
  return [...(small.length ? [h('div', { className: 'small-fields' }, small)] : []), ...drawn.filter((d) => !d.small).map((d) => d.cell)];
}
