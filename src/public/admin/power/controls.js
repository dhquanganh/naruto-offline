import { h, numberInput } from '../dom.js';

/* Các ô nhập dùng chung. keep: tên của ô, để vẽ lại xong thì con trỏ về đúng chỗ. */

/** Ô số lưu khi rời ô hoặc nhấn Enter. */
export function savedNumber({ value, max, label, keep, onsave, oninput }) {
  const input = numberInput({ value, max, label, oninput });
  let last = value;
  const commit = () => {
    if (input.value === last) return;
    last = input.value;
    onsave(last);
  };
  input.el.dataset.keep = keep;
  input.el.addEventListener('blur', commit);
  input.el.addEventListener('keydown', (e) => { if (e.key === 'Enter') commit(); });
  return input;
}

/** Thanh kéo kèm ô số. Kéo thì lưu lúc thả ra. */
export function amountRow({ name, note, icon, value, min = 0, max, keep, onsave }) {
  const field = savedNumber({ value, max, label: name, keep, onsave: (n) => onsave(Math.max(min, n)), oninput: (n) => { range.value = n; } });
  const range = h('input', { type: 'range', min, max, value, tabIndex: -1, 'aria-hidden': 'true', oninput: () => { field.el.value = Number(range.value).toLocaleString('vi'); }, onchange: () => { if (Number(range.value) !== value) onsave(Number(range.value)); } });
  return h('div', { className: 'amount' }, icon && h('img', { src: icon, alt: '' }), h('span', { className: 'amount-name' }, h('b', {}, name), note && h('small', {}, note)), range, field.el);
}

export const button = (text, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, text);

/** options: [giá trị, chữ, không chọn được]. */
export function choice({ label, value, options, keep, onsave }) {
  const el = h('select', { 'aria-label': label, onchange: () => onsave(Number(el.value)) }, options.map(([v, text, off]) => h('option', { value: v, disabled: Boolean(off) }, text)));
  el.value = value;
  if (keep) el.dataset.keep = keep;
  return el;
}

export const card = (title, actions, ...body) => h('section', { className: 'card' }, h('div', { className: 'section-head' }, h('h3', {}, title), h('div', { className: 'row' }, actions)), body);
