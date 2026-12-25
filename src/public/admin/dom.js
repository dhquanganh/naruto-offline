/** Tạo phần tử. Chữ luôn đi qua textContent nên tên người chơi không chèn được mã HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && !key.startsWith('aria') && key !== 'list') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export const number = (n) => Number(n).toLocaleString('vi');
/** Số viết gọn cho vừa góc của một ô hình. */
export function short(n) {
  const [size, unit] = n >= 1e9 ? [1e9, ' tỷ'] : n >= 1e6 ? [1e6, 'tr'] : n >= 1e5 ? [1e3, 'k'] : [1, ''];
  return `${(size === 1 ? n : Math.floor((n / size) * 10) / 10).toLocaleString('vi')}${unit}`;
}
/** Đọc số người dùng gõ, bỏ qua dấu chấm ngăn cách. */
export const readNumber = (text) => Number(String(text).replace(/\D/g, ''));
/** Bỏ dấu và chữ hoa để tìm "ngoc" cũng ra "Ngọc". */
export const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

export function toast(text, bad = false) {
  const el = h('div', { className: `toast${bad ? ' bad' : ''}` }, text);
  document.querySelector('#toasts').append(el);
  setTimeout(() => el.remove(), bad ? 7000 : 3000);
}

/**
 * Ô nhập số tự chấm hàng nghìn. Trả về { el, value }.
 * max: gõ quá thì tự giảm về mức cao nhất.
 */
export function numberInput({ value, max, label, oninput = () => {} }) {
  const el = h('input', { type: 'text', inputMode: 'numeric', autocomplete: 'off', value: number(value), 'aria-label': label });
  const field = {
    el,
    get value() { return readNumber(el.value); },
    set value(n) {
      el.value = number(Math.min(max, n));
      oninput(field.value);
    },
  };
  el.addEventListener('input', () => { field.value = readNumber(el.value); });
  el.addEventListener('focus', () => el.select());
  return field;
}

/** Các nút chọn nhanh một số. Bấm xong thì con trỏ về ô nhập, để nhấn Enter là gửi. */
export const presets = (input, numbers, label = number) =>
  numbers.map((n) => h('button', {
    type: 'button',
    onclick: () => {
      input.value = n;
      input.el.focus();
    },
  }, label(n)));

export const field = (label, control) => h('label', { className: 'field' }, h('span', {}, label), control);

/**
 * Mở hộp thoại. build(close) trả về các phần tử bên trong form; submit chạy khi bấm nút chính hoặc Enter.
 * Lỗi từ submit hiện ngay trong hộp thoại, xong thì hộp thoại đóng.
 */
export function openDialog(build, submit, { wide = false } = {}) {
  const dialog = h('dialog', { className: wide ? 'wide' : '', onclose: () => dialog.remove() });
  const error = h('p', { className: 'error', role: 'alert', hidden: true });
  const form = h('form', {
    method: 'dialog',
    onsubmit: async (e) => {
      e.preventDefault();
      if (form.dataset.busy) return;
      form.dataset.busy = 'yes';
      try {
        await submit();
        dialog.close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
      delete form.dataset.busy;
    },
  });
  form.append(...[build(() => dialog.close())].flat().filter(Boolean));
  form.lastElementChild.before(error);
  dialog.append(form);
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export const dialogButtons = (close, label, { danger = false, extra = null } = {}) =>
  h('div', { className: 'row end' }, extra, h('button', { type: 'button', onclick: close }, 'Hủy'), h('button', { type: 'submit', className: danger ? 'danger' : 'primary' }, label));

/** Hỏi lại trước khi làm một việc không quay lại được. */
export const confirmDanger = (title, text, label, action) =>
  openDialog((close) => [h('h2', {}, title), h('p', {}, text), dialogButtons(close, label, { danger: true })], action);
