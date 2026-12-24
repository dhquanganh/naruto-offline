import { h, number, numberInput } from '../dom.js';

const COINS = [
  { key: 'silver', name: 'Bạc', max: 999_999_999_999, steps: [100_000, 10_000_000] },
  { key: 'gold', name: 'Nguyên bảo', max: 2_000_000_000, steps: [1000, 100_000] },
  { key: 'gift', name: 'Phiếu', max: 2_000_000_000, steps: [1000, 100_000] },
  { key: 'arcana', name: 'Bí kỹ', max: 2_000_000_000, steps: [1000, 100_000] },
  { key: 'fame', name: 'Uy danh', max: 2_000_000_000, steps: [10_000, 1_000_000] },
  { key: 'cards', name: 'Số thẻ', max: 2_000_000_000, steps: [100, 10_000] },
  { key: 'vipExp', name: 'Kinh nghiệm VIP', max: 2_000_000_000, steps: [1000, 100_000] },
  { key: 'vigour', name: 'Tinh lực', max: 9999, steps: [40, 200] },
];
const SHORT = (n) => (n >= 1_000_000 ? `${n / 1_000_000} triệu` : `${n / 1000 >= 1 ? `${n / 1000}k` : n}`);

const LOOKS = ['Thể thuật', 'Nhẫn thuật', 'Ảo thuật'].flatMap((school, s) => ['Nam', 'Nữ'].map((sex, x) => ({ school: s, sex: x, name: `${sex}, ${school}`, appr: s * 2 + x + 1 })));

/** Chọn giới tính và hệ phái bằng hình. Trả về { el, value }. */
function lookPicker({ school, sex }, onchange = () => {}) {
  const el = h('div', { className: 'looks', role: 'radiogroup', 'aria-label': 'Giới tính và hệ phái' }, LOOKS.map((look, i) =>
    h('label', { className: 'look' },
      h('input', { type: 'radio', name: 'look', value: i, checked: look.school === school && look.sex === sex, onchange }),
      h('img', { src: `/admin/portraits/bust/${look.appr}.svg`, alt: '' }),
      look.name)));
  return { el, get value() { const { school: s, sex: x } = LOOKS[Number(el.querySelector(':checked').value)]; return { school: s, sex: x }; } };
}
const nameInput = (value, oninput) => h('input', { value, required: true, minLength: 2, maxLength: 16, autocomplete: 'off', oninput });

export function heroTab({ detail, catalog, change, fail }) {
  let { character } = detail;
  const fields = {};
  const save = h('button', { type: 'submit', className: 'primary', disabled: true }, 'Lưu thay đổi');
  const changed = () => Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f.value]).filter(([key, value]) => value !== character[key]));
  const check = () => { save.disabled = !Object.keys(changed()).length; };

  const slider = h('input', { type: 'range', min: 1, max: catalog.maxLevel, value: character.level, 'aria-label': 'Cấp', oninput: () => { fields.level.value = Number(slider.value); } });
  fields.level = numberInput({ value: character.level, max: catalog.maxLevel, label: 'Cấp', oninput: (n) => { slider.value = n; check(); } });
  const coinRow = ({ key, name, max, steps }) => {
    fields[key] = numberInput({ value: character[key], max, label: name, oninput: check });
    const add = (n) => h('button', { type: 'button', onclick: () => { fields[key].value += n; } }, `+${SHORT(n)}`);
    return h('div', { className: 'stat' },
      h('img', { src: catalog.currencies[key], alt: '' }), h('span', {}, name), fields[key].el,
      h('div', { className: 'chips' }, steps.map(add), h('button', { type: 'button', onclick: () => { fields[key].value = 0; } }, 'Về 0')));
  };
  const stats = h('form', {
    className: 'section form',
    onsubmit: (e) => {
      e.preventDefault();
      change('PATCH', '/character', changed(), 'Đã lưu').catch(fail);
    },
  },
  h('div', { className: 'section-head' }, h('h2', {}, 'Cấp và tiền')),
  h('div', { className: 'stat' }, h('span'), h('span', {}, 'Cấp'), fields.level.el, slider),
  COINS.map(coinRow),
  h('div', { className: 'save' }, save));

  // Tên, giới tính, hệ phái
  const saveLook = h('button', { type: 'submit', disabled: true }, 'Lưu tên và hình dạng');
  const allowLook = () => { saveLook.disabled = false; };
  const name = nameInput(character.name, allowLook);
  const look = lookPicker(character, allowLook);
  const identity = h('form', {
    className: 'section form',
    onsubmit: (e) => {
      e.preventDefault();
      change('PUT', '/identity', { name: name.value, ...look.value }, 'Đã lưu tên và hình dạng').then(() => { saveLook.disabled = true; }, fail);
    },
  },
  h('h2', {}, 'Tên và hình dạng'),
  h('p', { className: 'hint' }, 'Nếu nhân vật đang chơi, game sẽ báo ngắt kết nối. Bấm nút trong thông báo đó để vào lại với tên và hình mới.'),
  h('div', { className: 'row' }, name),
  look.el,
  h('div', { className: 'row' }, saveLook));

  return {
    el: h('div', { className: 'stack' }, stats, identity),
    update(next) {
      const before = character;
      character = next.character;
      for (const [key, f] of Object.entries(fields)) if (f.value === before[key] || !Object.keys(changed()).length) f.value = character[key];
      check();
    },
  };
}

/** Tài khoản chưa có nhân vật: tạo luôn từ đây. */
export function createHero({ detail, change, fail }) {
  const name = nameInput('');
  const look = lookPicker({ school: 1, sex: 0 });
  return {
    el: h('form', {
      className: 'section form',
      onsubmit: (e) => {
        e.preventDefault();
        change('POST', '/character', { name: name.value, ...look.value }, 'Đã tạo nhân vật').catch(fail);
      },
    },
    h('h2', {}, `Tạo nhân vật cho ${detail.user.username}`),
    h('p', { className: 'hint' }, 'Tài khoản này chưa có nhân vật. Tạo ở đây, hoặc để người chơi tự tạo khi vào game lần đầu.'),
    h('label', { className: 'field' }, h('span', {}, `Tên nhân vật (2 tới ${number(16)} ký tự)`), name),
    look.el,
    h('div', { className: 'row' }, h('button', { type: 'submit', className: 'primary' }, 'Tạo nhân vật'))),
  };
}
