import { api } from '../api.js';
import { confirmDanger, h, toast } from '../dom.js';
import { picture } from '../shelf.js';
import { drawFields } from './fields.js';
import { faceOf } from './pick.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PREVIEW_MS = 250;

/** Phần quản lý sự kiện, hoặc các làng của Nhẫn giới: danh sách bên trái, mỗi mục một thẻ. */
export class EventsPage {
  /** list: chỗ đặt danh sách; main: phần chính của trang; catalog: danh mục vật phẩm (promise); hash: phần đầu địa chỉ; group: nhóm cài đặt, bỏ trống là các sự kiện. */
  constructor({ list, main, catalog, hash, group }) {
    Object.assign(this, { list, main, catalog, hash, group, events: null, drafts: new Map(), key: null });
    window.addEventListener('beforeunload', (e) => { if (this.drafts.size) e.preventDefault(); });
  }

  /** Danh mục vừa đổi: lần mở sau tải lại, phần đang sửa dở vẫn giữ. */
  useCatalog(catalog) {
    this.catalog = catalog;
    this.events = null;
  }

  async #load() {
    const [catalog, { events, money, mostThings }] = await Promise.all([this.catalog, api('GET', `/events${this.group ? `?group=${this.group}` : ''}`)]);
    if (catalog.error) throw new Error(catalog.error);
    this.ctx = { catalog, money, mostThings, items: new Map(catalog.items.map((i) => [i.id, i])), foes: new Map(catalog.foes.map((f) => [f.key, f])) };
    this.events = new Map(events.map((e) => [e.key, e]));
  }

  /** Mở một sự kiện, không nói sự kiện nào thì mở cái vừa xem hoặc cái đầu tiên. isLive(): người dùng còn đang ở phần này không. */
  async open(key, isLive) {
    if (!this.events) await this.#load();
    if (!isLive()) return;
    this.key = [key, this.key].find((k) => this.events.has(k)) ?? this.events.keys().next().value;
    this.#drawList();
    this.#drawEvent();
  }

  #face = (event) => h('span', { className: 'slot plain' }, event.portrait ? h('img', { src: `/admin/portraits/head/${event.portrait}.svg`, alt: '' }) : picture(faceOf(this.ctx, { id: event.icon })));

  #drawList() {
    this.list.replaceChildren(...[...this.events.values()].map((event) => h('a', { className: 'user', href: `#/${this.hash}/${event.key}`, 'aria-current': event.key === this.key ? 'page' : null },
      this.#face(event),
      h('span', { className: 'user-text' }, h('b', {}, event.name), h('small', {}, event.when)),
      this.drafts.has(event.key) ? h('span', { className: 'tag unsaved' }, 'Chưa lưu') : event.changed && h('span', { className: 'tag playing' }, 'Đã chỉnh'))));
    this.list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }

  /** Vẽ lại cả sự kiện đang mở. pages: những trang đang xem trong các ô nhiều trang, để vẽ lại không nhảy về trang đầu. */
  #drawEvent(pages = new Map()) {
    const event = this.events.get(this.key);
    this.pages = { open: pages, show: new Map() };
    this.problem = h('p', { className: 'error', role: 'alert', hidden: true });
    this.saveButton = h('button', { type: 'submit', className: 'primary' }, 'Lưu thay đổi');
    this.undoButton = h('button', { type: 'button', onclick: () => this.#discard() }, 'Bỏ thay đổi');
    let value = this.drafts.get(event.key) ?? event.value;
    const sections = event.sections.map(({ title, hint, fields }) => h('section', { className: 'section' },
      h('h3', {}, title), hint && h('p', { className: 'hint' }, hint),
      drawFields({
        fields, value, ctx: { ...this.ctx, pages: this.pages, refresh: () => this.#preview(event) },
        set: (next) => {
          // Mỗi nhóm chỉ biết các ô của mình, nên chỉ lấy những ô đó.
          value = { ...value, ...Object.fromEntries(Object.keys(fields).map((key) => [key, next[key]])) };
          this.#edited(event, value);
        },
      })));
    this.main.replaceChildren(
      h('header', { className: 'event-head' }, this.#face(event),
        h('div', {}, h('h2', {}, event.name), h('p', { className: 'hint' }, [event.note, event.status].filter(Boolean).join(' '))),
        event.changed && h('button', { type: 'button', onclick: () => this.#reset(event) }, 'Về mặc định')),
      h('form', { className: 'stack event', noValidate: true, onsubmit: (e) => { e.preventDefault(); this.#save(event); } },
        sections, h('div', { className: 'save' }, this.saveButton, this.undoButton, this.problem)));
    this.#showButtons();
    this.#preview(event);
  }

  /** Hỏi server các câu tính từ những ô đang sửa, như chỉ số thật của quái, rồi ghi vào đúng trang. */
  #preview(event) {
    if (!event.previews) return;
    clearTimeout(this.previewing);
    this.previewing = setTimeout(async () => {
      if (this.key !== event.key) return;
      const value = this.drafts.get(event.key) ?? this.events.get(event.key).value;
      const { previews } = await api('POST', `/events/${event.key}/preview`, value).catch(() => ({}));
      if (this.key !== event.key) return;
      for (const el of this.main.querySelectorAll('[data-preview]')) {
        el.textContent = previews?.[el.dataset.preview] ?? '';
        el.hidden = !el.textContent;
      }
    }, PREVIEW_MS);
  }

  #showButtons() {
    const dirty = this.drafts.has(this.key);
    this.saveButton.disabled = !dirty;
    this.undoButton.hidden = !dirty;
  }

  #edited(event, value) {
    const was = this.drafts.has(event.key);
    if (same(value, event.value)) this.drafts.delete(event.key);
    else this.drafts.set(event.key, value);
    this.#clearProblem();
    this.#showButtons();
    this.#preview(event);
    if (was !== this.drafts.has(event.key)) this.#drawList();
  }

  #clearProblem() {
    this.problem.hidden = true;
    for (const el of this.main.querySelectorAll('.wrong')) el.classList.remove('wrong');
  }

  #replace(event) {
    this.events.set(event.key, event);
    this.drafts.delete(event.key);
    if (this.key !== event.key) return;
    this.#drawList();
    this.#drawEvent(this.pages.open);
  }

  #discard() {
    this.drafts.delete(this.key);
    this.#replace(this.events.get(this.key));
  }

  async #save(event) {
    if (this.saveButton.disabled) return;
    this.saveButton.disabled = true;
    try {
      const { event: saved } = await api('PUT', `/events/${event.key}`, this.drafts.get(event.key));
      this.#replace(saved);
      toast(`Đã lưu ${saved.name}. Có hiệu lực ngay, người đang chơi mở lại bảng là thấy.`);
    } catch (err) {
      if (this.key !== event.key) return void toast(err.message, true);
      this.#showButtons();
      this.#showProblem(err);
    }
  }

  /** Mở đúng trang có ô sai, đánh dấu và cuộn tới đó. */
  #showProblem({ message, details = [] }) {
    this.problem.textContent = message;
    this.problem.hidden = false;
    const steps = details[0]?.field.split('.') ?? [];
    for (let i = 1; i < steps.length; i += 1) this.pages.show.get(steps.slice(0, i).join('.'))?.(Number(steps[i]));
    for (let i = steps.length; i > 0; i -= 1) {
      const cell = this.main.querySelector(`[data-path="${CSS.escape(steps.slice(0, i).join('.'))}"]`);
      if (!cell) continue;
      cell.classList.add('wrong');
      cell.scrollIntoView({ block: 'center', behavior: 'smooth' });
      cell.querySelector('input, select, button')?.focus({ preventScroll: true });
      return;
    }
  }

  #reset(event) {
    confirmDanger(`Đưa ${event.name} về mặc định?`, 'Mọi giá, tỉ lệ và phần thưởng đã chỉnh của sự kiện này sẽ mất.', 'Về mặc định', async () => {
      const { event: fresh } = await api('DELETE', `/events/${event.key}`);
      this.#replace(fresh);
      toast(`${fresh.name} đã về mặc định`);
    });
  }
}
