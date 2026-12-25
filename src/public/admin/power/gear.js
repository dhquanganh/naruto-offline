import { dialogButtons, field, fold, h, openDialog } from '../dom.js';
import { heading, picture } from '../shelf.js';
import { equipFields } from '../tabs/items.js';
import { button, choice } from './controls.js';
import { GEAR_SLOTS, lookup } from './model.js';

const BEST_GEMS = ['Máu', 'Công', 'Thủ', 'Thủ đặc biệt', 'Giảm sát thương', 'Công đặc biệt'];
const NONE = -1;

/** Các lỗ ngọc của một món: mỗi lỗ chọn loại và cấp, mỗi loại chỉ một viên. */
function gemFields(catalog, item, ids) {
  const { gems } = catalog.power;
  const known = lookup(catalog).gems;
  const holes = Array.from({ length: item.sockets }, (_, i) => known.get(ids[i]) ?? null).map((gem) => ({ type: gem?.type ?? NONE, level: gem?.level ?? 0 }));
  const el = h('div', { className: 'gems' });
  const draw = () => el.replaceChildren(...holes.map((hole, i) => {
    const used = new Set(holes.filter((_, j) => j !== i).map((o) => o.type));
    const type = choice({ label: `Lỗ ${i + 1}: loại ngọc`, value: hole.type, options: [[NONE, 'Trống'], ...gems.map((g, t) => [t, g.name, used.has(t)])], onsave: (t) => { Object.assign(hole, { type: t, level: hole.level || gems[t]?.gems.at(-1).level || 0 }); draw(); } });
    const level = hole.type === NONE ? h('select', { disabled: true, 'aria-label': `Lỗ ${i + 1}: cấp ngọc` })
      : choice({ label: `Lỗ ${i + 1}: cấp ngọc`, value: hole.level, options: gems[hole.type].gems.map((g) => [g.level, `Cấp ${g.level}: ${g.text}`]), onsave: (n) => { hole.level = n; } });
    return h('div', { className: 'gem' }, type, level);
  }));
  const best = () => {
    const order = [...BEST_GEMS.map((name) => gems.findIndex((g) => g.name === name)), ...gems.keys()].filter((t) => t >= 0);
    [...new Set(order)].slice(0, holes.length).forEach((type, i) => Object.assign(holes[i], { type, level: gems[type].gems.at(-1).level }));
    draw();
  };
  draw();
  return {
    el: item.sockets > 0 && h('div', { className: 'field' }, h('div', { className: 'section-head' }, h('span', { className: 'hint' }, `Ngọc, ${item.sockets} lỗ`), h('div', { className: 'pick' }, button('Ngọc tốt nhất', best), button('Tháo hết ngọc', () => { for (const hole of holes) hole.type = NONE; draw(); }))), el),
    get value() { return holes.filter((o) => o.type !== NONE).map((o) => gems[o.type].gems.find((g) => g.level === o.level).id); },
  };
}

/** Sửa một món đang mặc. */
export function gearDialog({ catalog, member, entry, slot, team, request }) {
  const { item } = entry;
  const equip = equipFields(item, entry, catalog.maxLevel);
  const gems = gemFields(catalog, item, entry.gems);
  const act = (work) => () => work().then(() => dialog.close(), (err) => {
    const error = dialog.querySelector('.error');
    error.textContent = err.message;
    error.hidden = false;
  });
  const dialog = openDialog((close) => [
    heading(item, `${GEAR_SLOTS[slot]} của ${member.name}`), equip.el, gems.el,
    h('div', { className: 'pick' }, button('Đổi món khác', () => { close(); pickGear({ catalog, member, slot, team, request }); }), button('Tháo ra túi', act(() => request('PATCH', `/items/${entry.id}`, { wearer: 0 }, `Đã tháo ${item.name}`)))),
    dialogButtons(close, 'Lưu'),
  ].flat().filter(Boolean), () => request('PATCH', `/items/${entry.id}`, { ...equip.value, gems: gems.value }, `Đã lưu ${item.name}`));
}

/** Chọn món để mặc vào một ô: món có sẵn trong túi, hoặc món mới đã cường hóa sẵn. */
export function pickGear({ catalog, member, slot, team, request }) {
  const { level, items } = team.character;
  const byId = lookup(catalog).items;
  const inBag = items.filter((e) => e.place === 'bag' && byId.get(e.itemId).slot === slot && byId.get(e.itemId).level <= level);
  const fresh = catalog.items.filter((i) => i.slot === slot && i.level <= level).sort((a, b) => b.level - a.level || b.color - a.color);
  const error = h('p', { className: 'error', role: 'alert', hidden: true });
  const row = (item, entry, wear) => h('button', {
    type: 'button', className: `good q${item.color}`,
    onclick: () => wear().then(() => dialog.close(), (err) => {
      error.textContent = err.message;
      error.hidden = false;
    }),
  }, h('span', { className: 'slot' }, picture(item, entry)), h('span', { className: 'good-text' }, h('b', {}, item.name), h('small', {}, `Cấp ${item.level}`)));
  const shelf = h('div', { className: 'shelf' });
  const draw = (text = '') => shelf.replaceChildren(...fresh.filter((i) => fold(i.name).includes(fold(text.trim()))).map((item) =>
    row(item, {}, () => request('POST', '/items', { itemId: item.id, count: 1, level, quality: Math.max(...item.qualities), wearer: member.id }, `${member.name} đã mặc ${item.name}`))));
  draw();
  const dialog = openDialog((close) => [
    h('h2', {}, `${GEAR_SLOTS[slot]} cho ${member.name}`),
    inBag.length > 0 && h('h3', {}, 'Đang có trong túi'),
    inBag.length > 0 && h('div', { className: 'shelf' }, inBag.map((entry) => { const item = byId.get(entry.itemId); return row(item, entry, () => request('PATCH', `/items/${entry.id}`, { wearer: member.id }, `${member.name} đã mặc ${item.name}`)); })),
    h('h3', {}, 'Món mới'),
    h('p', { className: 'hint' }, `Món mới được cường hóa sẵn tới cấp ${level} với phẩm chất cao nhất. Món đang mặc sẽ về túi. Chỉ hiện món mà nhân vật cấp ${level} mặc được.`),
    field('Tìm theo tên', h('input', { type: 'search', oninput: (e) => draw(e.target.value) })),
    error, shelf, h('div', { className: 'row end' }, button('Đóng', close)),
  ].filter(Boolean), async () => {}, { wide: true });
}
