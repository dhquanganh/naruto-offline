import { api } from '../api.js';
import { dialogButtons, field, h, number, numberInput, openDialog, presets, toast } from '../dom.js';
import { pickPicture, uploadButton } from '../picture.js';
import { about, countField, heading, isEquip, itemShelf, picture, remark } from '../shelf.js';

const QUALITY = { 0: 'C', 5: 'B', 8: 'A', 12: 'S', 15: 'SS', 20: 'SSS' };
const PLACES = { bag: 'Túi', store: 'Kho', worn: 'Đang mặc' };
const MAX_ADD = 999_999;
const MAX_EQUIP = 50;

/** Chọn cường hóa và phẩm chất của trang bị. */
export function equipFields(item, { level, quality }, maxLevel) {
  const levelInput = numberInput({ value: level, max: maxLevel, label: 'Cường hóa' });
  const qualityInput = h('select', {}, item.qualities.map((q) => h('option', { value: q }, `${QUALITY[q] ?? q}${q ? ` (chỉ số +${q}%)` : ''}`)));
  qualityInput.value = item.qualities.includes(quality) ? quality : item.qualities[0];
  return {
    el: [field('Cường hóa', h('div', { className: 'pick' }, levelInput.el, presets(levelInput, [0, 40, 80, maxLevel], (n) => `+${n}`))), field('Phẩm chất', qualityInput)],
    get value() { return { level: levelInput.value, quality: Number(qualityInput.value) }; },
  };
}

/** Đổi icon của một món cho cả server. Mọi chỗ đang hiện món đó trên trang này đổi theo. */
function changeIcon(item, catalog) {
  let picked = null;
  const shown = h('span', { className: `slot q${item.color}` }, h('img', { src: item.icon, alt: '' }));
  const save = h('button', { type: 'submit', className: 'primary', disabled: true }, 'Lưu icon');
  const pick = ({ picture: next, url }) => {
    picked = next;
    shown.replaceChildren(h('img', { src: url, alt: 'Icon mới' }));
    save.disabled = false;
  };
  const apply = async (method, body, message) => {
    const old = item.icon;
    Object.assign(item, (await api(method, `/items/${item.id}/picture`, body)).item);
    const src = item.icon === old ? `${item.icon}?${Date.now()}` : item.icon; // cùng địa chỉ thì trình duyệt không tải lại
    for (const img of document.querySelectorAll(`img[data-item="${item.id}"]`)) img.src = src;
    toast(message);
  };
  const dialog = openDialog((close) => [
    h('h2', {}, `Đổi icon ${item.name}`),
    h('div', { className: 'row' }, shown, h('button', { type: 'button', onclick: () => pickPicture({ catalog, onpick: pick }) }, 'Chọn hình có sẵn'), uploadButton(pick)),
    h('p', { className: 'hint' }, item.custom ? 'Món này dùng chung hình với buff của nó, nên hình buff cũng đổi theo.' : 'Đổi cho mọi người chơi. Người đang chơi thấy ngay trong túi, các bảng khác thấy sau khi vào lại game.'),
    h('div', { className: 'row end' },
      item.repainted && h('button', { type: 'button', onclick: () => apply('DELETE', undefined, `Đã trả icon gốc cho ${item.name}`).then(() => dialog.close(), (err) => toast(err.message, true)) }, 'Trả icon gốc'),
      h('button', { type: 'button', onclick: close }, 'Hủy'), save),
  ], () => apply('PUT', picked, `Đã đổi icon ${item.name}`));
}

export function itemsTab({ detail, catalog, change }) {
  const byId = new Map(catalog.items.map((i) => [i.id, i]));
  const ninjaNames = new Map(catalog.ninjas.flatMap((n) => n.steps.map((s) => [s.id, s.name])));
  let { character } = detail;
  /** Hình, tên của món và nút đổi icon ở đầu hộp thoại. */
  const top = (item, sub) => h('div', { className: 'what-line' }, heading(item, sub), h('button', { type: 'button', onclick: () => changeIcon(item, catalog) }, 'Đổi icon'));

  // ---- Đang có ----

  const owned = h('div', { className: 'stack' });
  const editEntry = (entry, item) => {
    const equip = isEquip(item) && equipFields(item, entry, catalog.maxLevel);
    const count = !equip && item.stack > 1 && countField(entry.count, item.stack, [1, 10, 99, 999]);
    const remove = h('button', { type: 'button', className: 'danger' }, 'Xóa món này');
    const dialog = openDialog((close) => [
      top(item, [PLACES[entry.place] + (entry.place === 'worn' ? `: ${ninjaNames.get(entry.wearer) ?? character.name}` : ''), about(item)].filter(Boolean).join(', ')),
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
    openDialog((close) => [top(item, `Mã ${item.id}${about(item) ? `, ${about(item)}` : ''}`), remark(item), count.el, equip.el, dialogButtons(close, 'Thêm vào túi')].flat().filter(Boolean),
      () => change('POST', '/items', { itemId: item.id, count: Math.max(1, count.input.value), ...(equip && equip.value) },
        ({ added }) => (added < count.input.value ? `Hết chỗ chứa, chỉ thêm được ${number(added)} ${item.name}` : `Đã thêm ${number(added)} ${item.name}`)));
  };

  const shop = h('section', { className: 'section' }, h('h2', {}, 'Thêm vật phẩm'), itemShelf(catalog, { hint: 'Bấm vào món cần thêm.', onpick: addItem }));

  drawOwned();
  return {
    el: h('div', { className: 'items' }, h('div', { className: 'section' }, h('h2', {}, 'Đang có'), h('p', { className: 'hint' }, 'Bấm vào một món để sửa hoặc xóa.'), owned), shop),
    update(next) {
      character = next.character;
      if (character) drawOwned();
    },
  };
}
