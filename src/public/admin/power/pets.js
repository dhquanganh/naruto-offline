import { confirmDanger, field, fold, h, openDialog } from '../dom.js';
import { button, choice } from './controls.js';
import { lookup } from './model.js';

const TOP_STAR = 5;
const stars = (n) => '★'.repeat(n);

export const petTitle = (catalog, pet) => {
  const kind = lookup(catalog).pets.get(pet.kind);
  return kind ? `${kind.family.name} ${stars(kind.star)} cấp ${pet.level}` : `Linh thú số ${pet.kind}`;
};
export const petText = (catalog, pet) => lookup(catalog).pets.get(pet.kind)?.levels[pet.level - 1] ?? '';
export const petPicture = (catalog, pet) => h('img', { src: lookup(catalog).pets.get(pet.kind)?.family.icon ?? '/_app/icons/paw.png', alt: '' });

/** Chọn số sao và cấp của một con đang có, lưu ngay. */
export function petLevels({ catalog, pet, save, keep }) {
  const kind = lookup(catalog).pets.get(pet.kind);
  if (!kind) return [];
  const put = (body, message) => save('PATCH', `/pets/${pet.id}`, body, message);
  return [
    choice({ label: 'Số sao', value: pet.kind, keep: `${keep}-star`, options: kind.family.kinds.map((k) => [k.kind, `${k.star} sao`]), onsave: (value) => put({ kind: value }, 'Đã đổi số sao') }),
    choice({ label: 'Cấp linh thú', value: pet.level, keep: `${keep}-level`, options: kind.levels.map((_, i) => [i + 1, `Cấp ${i + 1}`]), onsave: (level) => put({ level }, 'Đã đổi cấp linh thú') }),
  ];
}

/** Hộp thoại thêm linh thú. wearer: cho người này mang luôn. */
export function addPetDialog({ catalog, request, wearer, name }) {
  const star = choice({ label: 'Số sao', value: TOP_STAR, options: [1, 2, 3, 4, 5].map((n) => [n, `${n} sao`]), onsave: () => {} });
  const level = choice({ label: 'Cấp', value: 10, options: Array.from({ length: 10 }, (_, i) => [i + 1, `Cấp ${i + 1}`]), onsave: () => {} });
  const list = h('div', { className: 'shelf' });
  const error = h('p', { className: 'error', role: 'alert', hidden: true });
  const draw = (text = '') => list.replaceChildren(...catalog.power.pets.filter((p) => fold(p.name).includes(fold(text.trim()))).map((p) => h('button', {
    type: 'button', className: `good q${p.quality}`,
    onclick: async () => {
      const kind = p.kinds.find((k) => k.star === Number(star.value)) ?? p.kinds.at(-1);
      try {
        await request('POST', '/pets', { kind: kind.kind, level: Number(level.value), ...(wearer && { wearer }) }, `Đã thêm ${p.name}${wearer ? ` cho ${name}` : ''}`);
        dialog.close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    },
  }, h('span', { className: 'slot' }, h('img', { src: p.icon, alt: '' })), h('span', { className: 'good-text' }, h('b', {}, p.name), h('small', {}, `Dùng từ cấp ${p.needLevel}`)))));
  draw();
  const dialog = openDialog((close) => [
    h('h2', {}, wearer ? `Thêm linh thú cho ${name}` : 'Thêm linh thú'),
    h('div', { className: 'filters' }, h('input', { type: 'search', placeholder: 'Tìm linh thú', 'aria-label': 'Tìm linh thú', oninput: (e) => draw(e.target.value) }), star, level),
    h('p', { className: 'hint' }, 'Chọn số sao và cấp, rồi bấm vào con cần thêm.'),
    error, list, h('div', { className: 'row end' }, button('Đóng', close)),
  ], async () => {}, { wide: true });
}

/** Hộp thoại của một con trong chuồng: ai mang, sao, cấp, bỏ đi. */
export function petDialog({ team, catalog, pet, request }) {
  const kind = lookup(catalog).pets.get(pet.kind);
  const wearer = choice({ label: 'Người mang', value: pet.wearer, options: [[0, 'Không ai mang'], ...team.members.map((m) => [m.id, m.name])], onsave: () => {} });
  const star = kind && choice({ label: 'Số sao', value: pet.kind, options: kind.family.kinds.map((k) => [k.kind, `${k.star} sao`]), onsave: () => tell() });
  const level = kind && choice({ label: 'Cấp', value: pet.level, options: kind.levels.map((_, i) => [i + 1, `Cấp ${i + 1}`]), onsave: () => tell() });
  const note = h('p', { className: 'note' });
  const tell = () => { note.textContent = petText(catalog, { kind: Number(star?.value ?? pet.kind), level: Number(level?.value ?? pet.level) }); };
  tell();
  const dialog = openDialog((close) => [
    h('div', { className: `what q${kind?.family.quality ?? 1}` }, h('span', { className: 'slot' }, petPicture(catalog, pet)), h('div', {}, h('h2', {}, kind?.family.name ?? petTitle(catalog, pet)), h('p', {}, kind && `Dùng từ cấp ${kind.family.needLevel}`))),
    kind && field('Số sao', star), kind && field('Cấp', level), field('Người mang', wearer), note,
    h('div', { className: 'row end' },
      button('Bỏ con này', () => confirmDanger('Bỏ linh thú này?', `${petTitle(catalog, pet)} sẽ mất hẳn.`, 'Bỏ đi', async () => { await request('DELETE', `/pets/${pet.id}`, undefined, 'Đã bỏ linh thú'); dialog.close(); }), { className: 'danger' }),
      button('Hủy', close), h('button', { type: 'submit', className: 'primary' }, 'Lưu')),
  ], async () => {
    const [kindNow, levelNow, who] = [star, level, wearer].map((s) => Number(s?.value));
    if (kind && (kindNow !== pet.kind || levelNow !== pet.level)) await request('PATCH', `/pets/${pet.id}`, { kind: kindNow, level: levelNow }, 'Đã lưu linh thú');
    if (who !== pet.wearer) await (who ? request('PUT', `/power/${who}`, { pet: pet.id }, 'Đã đổi người mang') : request('PUT', `/power/${pet.wearer}`, { pet: 0 }, 'Đã cho linh thú về chuồng'));
  });
}
