import { fold, h, openDialog, toast } from './dom.js';

/* Chọn hình cho buff và vật phẩm: hình có sẵn của game, hình vẽ sẵn, hoặc ảnh tải lên. */

const SIZE = 40; // cỡ icon trong game
const FIRST_UPLOAD = 890_001; // từ mã này trở đi là ảnh đã tải lên cho một món khác, có thể bị gỡ bất cứ lúc nào
const GAME_ICON = /\/Resource\/icon\/(\d+)\.png$/;

/** Hình có sẵn của game: mỗi hình một lần, kèm tên những món dùng nó để tìm. */
function gameIcons(catalog) {
  const icons = new Map();
  for (const { name, icon } of [...catalog.power.boosts, ...catalog.items]) {
    const code = Number(GAME_ICON.exec(icon)?.[1]);
    if (code && code < FIRST_UPLOAD) icons.set(code, { code, url: icon, names: `${icons.get(code)?.names ?? ''} ${fold(name)}`, title: icons.get(code)?.title ?? name });
  }
  return [...icons.values()];
}

/** Mở hộp chọn hình. onpick({ picture, url }). */
export function pickPicture({ catalog, onpick }) {
  const icons = gameIcons(catalog);
  const grid = h('div', { className: 'bag' });
  const result = h('p', { className: 'hint', role: 'status' });
  const search = h('input', { type: 'search', placeholder: 'Tìm theo tên món đồ hay bùa, ví dụ: giáng sinh', 'aria-label': 'Tìm hình' });
  const source = h('select', { 'aria-label': 'Nguồn hình' }, h('option', { value: 'game' }, 'Hình của game'), h('option', { value: 'drawn' }, 'Hình vẽ sẵn'));
  const choose = (picture, url) => {
    dialog.close();
    onpick({ picture, url });
  };
  const draw = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const found = source.value === 'game' ? icons.filter((i) => words.every((w) => i.names.includes(w))).map((i) => [i.title, i.url, { icon: i.code }])
      : catalog.drawings.filter((name) => words.every((w) => name.includes(w))).map((name) => [name, `/_app/icons/${name}.png`, { drawing: name }]);
    result.textContent = found.length ? `${found.length} hình. Bấm vào để chọn.` : 'Không có hình nào khớp.';
    grid.replaceChildren(...found.map(([title, url, picture]) => h('button', { type: 'button', className: 'slot', title, 'aria-label': title, onclick: () => choose(picture, url) }, h('img', { src: url, alt: '', loading: 'lazy' }))));
  };
  search.addEventListener('input', draw);
  source.addEventListener('change', draw);
  draw();
  const dialog = openDialog((close) => [
    h('h2', {}, 'Chọn hình'),
    h('div', { className: 'filters' }, search, source),
    result, grid, h('div', { className: 'row end' }, h('button', { type: 'button', onclick: close }, 'Đóng')),
  ], async () => {}, { wide: true });
}

/** Mở hộp chọn hiệu ứng có sẵn của game. looks: { groups, list }. onpick(mã), 0 là không chọn. */
export function pickLook({ looks, chosen, onpick }) {
  const shelf = h('div', { className: 'fx-shelf' });
  const result = h('p', { className: 'hint', role: 'status' });
  const search = h('input', { type: 'search', placeholder: 'Tìm theo tên hoặc mã, ví dụ: sharingan', 'aria-label': 'Tìm hiệu ứng' });
  const group = h('select', { 'aria-label': 'Loại hiệu ứng' }, h('option', { value: '' }, 'Mọi loại'), Object.entries(looks.groups).map(([key, name]) => h('option', { value: key }, name)));
  const choose = (id) => {
    dialog.close();
    onpick(id);
  };
  const draw = () => {
    const words = fold(search.value).split(/\s+/).filter(Boolean);
    const found = looks.list.filter((l) => (!group.value || l.group === group.value) && words.every((w) => fold(`${l.name} ${l.id}`).includes(w)));
    result.textContent = found.length ? `${found.length} hiệu ứng. Bấm vào để chọn.` : 'Không có hiệu ứng nào khớp.';
    shelf.replaceChildren(...found.map((l) => h('button', { type: 'button', className: 'fx', 'aria-pressed': String(l.id === chosen), onclick: () => choose(l.id) },
      lookPicture(l), h('b', {}, l.name), h('small', {}, `${looks.groups[l.group]} · ${l.id}`))));
  };
  search.addEventListener('input', draw);
  group.addEventListener('change', draw);
  draw();
  const dialog = openDialog((close) => [
    h('h2', {}, 'Chọn hiệu ứng'),
    h('div', { className: 'filters' }, search, group),
    result, shelf, h('div', { className: 'row end' }, h('button', { type: 'button', onclick: close }, 'Đóng')),
  ], async () => {}, { wide: true });
}

/** Ảnh xem trước của một hiệu ứng; có hiệu ứng vẽ bằng nét nên không có ảnh. */
export const lookPicture = ({ url }) => h('span', { className: 'fx-picture' }, url ? h('img', { src: url, alt: '', loading: 'lazy' }) : h('small', {}, 'Vẽ bằng nét, chỉ xem được trong game'));

/** Thu ảnh người dùng chọn về đúng cỡ của game, cắt phần thừa ở hai bên. Trả về { picture, url }. */
async function shrink(file) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = h('canvas', { width: SIZE, height: SIZE });
  const pen = canvas.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  const url = canvas.toDataURL('image/png');
  return { picture: { png: url.slice(url.indexOf(',') + 1) }, url };
}

/** Nút tải ảnh từ máy lên. */
export function uploadButton(onpick) {
  const input = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onchange: async () => {
      const [file] = input.files;
      input.value = '';
      if (!file) return;
      try {
        onpick(await shrink(file));
      } catch {
        toast('Không đọc được ảnh này. Hãy thử ảnh PNG hoặc JPG.', true);
      }
    },
  });
  return [input, h('button', { type: 'button', onclick: () => input.click() }, 'Tải ảnh lên')];
}
