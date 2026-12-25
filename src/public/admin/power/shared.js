import { fold, h, number, openDialog } from '../dom.js';
import { button, savedNumber } from './controls.js';
import { lookup } from './model.js';
import { addPetDialog, petDialog, petPicture, petTitle } from './pets.js';

/* Những thứ dùng chung cho cả nhân vật, không riêng ai. */

const COIN_MAX = 2_000_000_000;
const DAY = 86_400;
const FOREVER_DAYS = 3650;

function timeLeft(seconds) {
  const days = Math.floor(seconds / DAY);
  if (days >= FOREVER_DAYS) return 'Vĩnh viễn';
  if (days) return `Còn ${number(days)} ngày`;
  return seconds >= 3600 ? `Còn ${Math.floor(seconds / 3600)} giờ` : `Còn ${Math.max(1, Math.round(seconds / 60))} phút`;
}

export function petsSection({ team, catalog, request }) {
  const { pets } = team.power;
  const nameOf = (id) => team.members.find((m) => m.id === id)?.name;
  return h('section', { className: 'section' },
    h('div', { className: 'section-head' }, h('h2', {}, `Chuồng linh thú (${pets.length})`), button('Thêm linh thú', () => addPetDialog({ catalog, request }))),
    pets.length ? h('div', { className: 'shelf' }, pets.map((pet) => h('button', { type: 'button', className: `good q${lookup(catalog).pets.get(pet.kind)?.family.quality ?? 1}`, onclick: () => petDialog({ team, catalog, pet, request }) },
      h('span', { className: 'slot' }, petPicture(catalog, pet)), h('span', { className: 'good-text' }, h('b', {}, petTitle(catalog, pet)), h('small', {}, pet.wearer ? `Theo ${nameOf(pet.wearer)}` : 'Đang rảnh')))))
      : h('p', { className: 'hint' }, 'Chuồng đang trống.'));
}

function boostDialog({ catalog, request }) {
  const list = h('div', { className: 'shelf' });
  const result = h('p', { className: 'hint', role: 'status' });
  const draw = (text = '') => {
    const words = fold(text).split(/\s+/).filter(Boolean);
    const found = catalog.power.boosts.filter((b) => words.every((w) => fold(`${b.name} ${b.text}`).includes(w)));
    result.textContent = found.length ? `${found.length} món. Bấm vào để dùng ngay. Món cùng loại thì thay nhau.` : 'Không có món nào khớp.';
    list.replaceChildren(...found.map((b) => h('button', { type: 'button', className: 'good q5', onclick: () => request('POST', '/boosts', { id: b.id }, `Đã dùng ${b.name}`).then(() => dialog.close(), (err) => { result.textContent = err.message; }) },
      h('span', { className: 'slot' }, h('img', { src: b.icon, alt: '', loading: 'lazy' })), h('span', { className: 'good-text' }, h('b', {}, b.name), h('small', {}, b.text)))));
  };
  draw();
  const dialog = openDialog((close) => [
    h('h2', {}, 'Thêm bùa, huy hiệu, danh hiệu'),
    h('div', { className: 'filters' }, h('input', { type: 'search', placeholder: 'Tìm theo tên hoặc chỉ số, ví dụ: máu', 'aria-label': 'Tìm bùa', oninput: (e) => draw(e.target.value) })),
    result, list, h('div', { className: 'row end' }, button('Đóng', close)),
  ], async () => {}, { wide: true });
}

export function boostsSection({ team, catalog, save, request }) {
  const { boosts } = team.power;
  return h('section', { className: 'section' },
    h('div', { className: 'section-head' }, h('h2', {}, `Bùa, huy hiệu đang dùng (${boosts.length})`), button('Thêm bùa, huy hiệu', () => boostDialog({ catalog, request }))),
    boosts.length ? h('div', { className: 'boosts' }, boosts.map(({ id, left }) => {
      const boost = lookup(catalog).boosts.get(id);
      const name = boost?.name ?? `Bùa số ${id}`;
      return h('div', { className: 'line-item' }, h('img', { src: boost?.icon ?? '/_app/icons/boost.png', alt: '' }), h('span', {}, h('b', {}, name), h('small', {}, boost?.text)), h('span', { className: 'of' }, timeLeft(left)), button('Bỏ', () => save('DELETE', `/boosts/${id}`, undefined, `Đã bỏ ${name}`), { 'aria-label': `Bỏ ${name}` }));
    })) : h('p', { className: 'hint' }, 'Chưa dùng bùa nào. Bùa và huy hiệu cộng cho cả đội.'));
}

export function stockSection({ team, catalog, save }) {
  const { stock, transform, arena } = team.power;
  const row = (name, note, icon, value, max, body) => h('label', { className: 'line-item' }, h('img', { src: icon, alt: '' }), h('span', {}, h('b', {}, name), h('small', {}, note)),
    savedNumber({ value, max, label: name, keep: `stock-${name}`, onsave: (n) => save('PUT', '/power', body(n), `${name}: ${number(n)}`) }).el);
  return h('section', { className: 'section' }, h('h2', {}, 'Điểm và nguyên liệu'),
    h('div', { className: 'boosts wide-number' },
      row('Năng lượng bát môn', 'Để người chơi tự tu luyện các cổng', '/_app/icons/orb.png', stock.chakra, COIN_MAX, (chakra) => ({ chakra })),
      row('Mảnh lõi', 'Để nâng bậc các cổng', '/_app/icons/crystal.png', stock.shards, COIN_MAX, (shards) => ({ shards })),
      row('Sức mạnh biến hình', 'Để người chơi tự lên cấp biến hình', catalog.currencies.transform, transform.points, COIN_MAX, (points) => ({ transform: { points } })),
      row('Điểm Đấu trường', arena.title ? `Danh hiệu ${arena.title}, cộng chỉ số cho cả đội` : 'Đủ điểm thì có danh hiệu cộng chỉ số cho cả đội', '/_app/icons/medal.png', arena.points, 100_000, (points) => ({ arena: points }))));
}
