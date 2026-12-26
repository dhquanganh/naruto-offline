import { api } from '../api.js';
import { selfId } from '../self.js';
import { confirmDanger, field, h, number, numberInput, toast } from '../dom.js';
import { lookPicture, pickLook, pickPicture, uploadButton } from '../picture.js';

const NEW = 'moi';
const COLOR_NAMES = { 1: 'Trắng', 2: 'Xanh lá', 3: 'Xanh dương', 4: 'Tím', 5: 'Vàng', 6: 'Đỏ' };
const UNITS = [[60, 'phút'], [3600, 'giờ'], [86_400, 'ngày']];
const QUICK = [[3600, '1 giờ'], [86_400, '1 ngày'], [7 * 86_400, '7 ngày'], [30 * 86_400, '30 ngày']];
const VALUE_MAX = 2_000_000_000;
const PAGE = 100;
const EVERYONE = 'all';
const NOBODY = '';

const unitOf = (seconds) => UNITS.findLast(([size]) => seconds % size === 0) ?? UNITS[0];
export const durationText = ({ forever, seconds }) => {
  if (forever) return 'Vĩnh viễn';
  const [size, name] = unitOf(seconds);
  return `${number(seconds / size)} ${name}`;
};
const blank = () => ({ name: '', note: '', color: 5, forever: false, seconds: 7 * 86_400, effects: [{ type: 3, percent: true, value: 10 }], picture: null, url: null, look: 0, itemName: '', itemLevel: 1, shop: null });

/** Phần tạo và quản lý buff: danh sách bên trái, mỗi buff một trang. */
export class BuffsPage {
  /** onchange: gọi khi buff thay đổi, vì danh mục vật phẩm cũng đổi theo. */
  constructor({ list, main, catalog, onchange }) {
    Object.assign(this, { list, main, catalog, onchange, data: null, key: null });
  }

  async #load() {
    const [catalog, data] = await Promise.all([this.catalog, api('GET', '/buffs')]);
    if (catalog.error) throw new Error(catalog.error);
    this.items = catalog;
    this.data = data;
  }

  async open(key, isLive) {
    await this.#load();
    if (!isLive()) return;
    const { buffs } = this.data;
    this.key = buffs.some((b) => String(b.id) === key) ? key : key === NEW || !buffs.length ? NEW : String(buffs[0].id);
    this.#drawList();
    this.#drawBuff();
  }

  #drawList() {
    const { buffs, colors } = this.data;
    this.list.replaceChildren(
      h('a', { className: 'new-buff', href: `#/buff/${NEW}`, 'aria-current': this.key === NEW ? 'page' : null }, 'Tạo buff mới'),
      ...buffs.toReversed().map((b) => h('a', { className: 'user', href: `#/buff/${b.id}`, 'aria-current': String(b.id) === this.key ? 'page' : null },
        h('span', { className: 'slot plain' }, h('img', { src: b.url, alt: '' })),
        h('span', { className: 'user-text' }, h('b', { style: `color:${colors[b.color]}` }, b.name), h('small', {}, durationText(b))))));
  }

  get #saved() { return this.data.buffs.find((b) => String(b.id) === this.key); }

  #drawBuff() {
    const saved = this.#saved;
    this.draft = saved ? { ...structuredClone(saved), picture: null } : blank();
    this.problem = h('p', { className: 'error', role: 'alert', hidden: true });
    this.preview = h('div', { className: 'game-tip', 'aria-live': 'off' });
    this.itemPreview = h('div', { className: 'gift-line' });
    this.gift = null;
    const save = h('button', { type: 'submit', className: 'primary' }, saved ? 'Lưu thay đổi' : 'Tạo buff');
    const form = h('form', { className: 'section buff-form', noValidate: true, onsubmit: (e) => { e.preventDefault(); this.#save(save); } },
      this.#pictureField(), this.#nameField(), this.#lookField(), this.#effectsField(), this.#durationField(), this.#noteField(), this.#itemField(saved),
      h('div', { className: 'save' }, save, saved && h('button', { type: 'button', className: 'danger', onclick: () => this.#remove(saved) }, 'Xóa buff'), this.problem));
    this.main.replaceChildren(h('header', { className: 'buff-head' }, h('h2', {}, saved ? saved.name : 'Tạo buff mới'),
      h('p', { className: 'hint' }, 'Buff cộng chỉ số cho cả đội, và hiện thành một hình nhỏ cạnh ảnh đại diện trong game. Các buff tự tạo dùng chung được với nhau.')),
    h('div', { className: 'buff' }, form,
      h('aside', { className: 'stack' },
        h('section', { className: 'section' }, h('h3', {}, 'Trong game sẽ hiện'), this.preview, this.itemPreview),
        saved ? this.#giveSection(saved) : h('p', { className: 'hint' }, 'Tạo xong thì chỗ này có nút để trao thêm cho người chơi.'))));
    this.#drawPreview();
  }

  #edit(changes) {
    Object.assign(this.draft, changes);
    this.problem.hidden = true;
    this.#drawPreview();
  }

  // ---- Các ô ----

  #pictureField() {
    const shown = h('span', { className: 'slot q5' });
    const draw = () => shown.replaceChildren(this.draft.url ? h('img', { src: this.draft.url, alt: '' }) : '?');
    const pick = ({ picture, url }) => {
      this.#edit({ picture, url });
      draw();
    };
    draw();
    return h('div', { className: 'field' }, h('span', {}, 'Hình'), h('div', { className: 'row' }, shown,
      h('button', { type: 'button', onclick: () => pickPicture({ catalog: this.items, onpick: pick }) }, 'Chọn hình có sẵn'), uploadButton(pick)));
  }

  #nameField() {
    const { colors } = this.data;
    const name = h('input', { value: this.draft.name, maxLength: 40, autocomplete: 'off', placeholder: 'Ví dụ: Ý chí của lửa', oninput: () => this.#edit({ name: name.value }) });
    const swatches = h('div', { className: 'swatches', role: 'radiogroup', 'aria-label': 'Màu tên' }, Object.entries(colors).map(([color, hex]) => h('label', { title: COLOR_NAMES[color] },
      h('input', { type: 'radio', name: 'buff-color', checked: Number(color) === this.draft.color, 'aria-label': COLOR_NAMES[color], onchange: () => this.#edit({ color: Number(color) }) }), h('i', { style: `background:${hex}` }))));
    return h('div', { className: 'name-line' }, field('Tên', name), h('div', { className: 'field' }, h('span', {}, 'Màu tên'), swatches));
  }

  /** Hiệu ứng có sẵn của game, hiện trên người ai đang có buff. */
  #lookField() {
    const { looks } = this.data;
    const shown = h('div', { className: 'fx-chosen' });
    const pick = (look) => {
      this.#edit({ look });
      draw();
    };
    const choose = h('button', { type: 'button', onclick: () => pickLook({ looks, chosen: this.draft.look, onpick: pick }) });
    const drop = h('button', { type: 'button', className: 'quiet', onclick: () => pick(0) }, 'Bỏ hiệu ứng');
    const draw = () => {
      const now = looks.list.find((l) => l.id === this.draft.look);
      shown.replaceChildren(...(now ? [lookPicture(now), h('span', { className: 'good-text' }, h('b', {}, now.name), h('small', {}, looks.groups[now.group]))] : []));
      shown.hidden = !now;
      choose.textContent = now ? 'Đổi hiệu ứng' : 'Chọn hiệu ứng có sẵn';
      drop.hidden = !now;
    };
    draw();
    return h('div', { className: 'field' }, h('span', {}, 'Hiệu ứng trên người'), shown, h('div', { className: 'row' }, choose, drop),
      h('p', { className: 'hint' }, 'Không bắt buộc. Ai có buff thì hiệu ứng tự hiện, người khác cũng thấy; đổi hoặc tắt ở bảng Cài đặt trong game. Để trống thì buff chỉ có huy chương nhỏ lấy từ hình của nó.'));
  }

  #effectsField() {
    const { stats, mostEffects } = this.data;
    const rows = h('div', { className: 'lines' });
    const add = h('button', { type: 'button', onclick: () => { this.draft.effects.push({ type: 45, percent: true, value: 10 }); draw(); } }, 'Thêm chỉ số');
    const draw = () => {
      const { effects } = this.draft;
      rows.replaceChildren(...effects.map((effect, i) => {
        const stat = stats.find((s) => s.type === effect.type);
        const set = (changes) => {
          Object.assign(effect, changes);
          this.#edit({});
        };
        const type = h('select', { 'aria-label': `Chỉ số ${i + 1}`, onchange: () => {
          const next = stats.find((s) => s.type === Number(type.value));
          const percent = next[effect.percent ? 'percent' : 'flat'] ? effect.percent : !effect.percent;
          set({ type: next.type, percent, value: percent ? Math.min(100, effect.value) : effect.value });
          draw();
        } }, stats.map((s) => h('option', { value: s.type }, s.name)));
        type.value = effect.type;
        const kind = h('select', { 'aria-label': `Cách cộng của chỉ số ${i + 1}`, disabled: !(stat.flat && stat.percent), onchange: () => { const percent = kind.value === '%'; set({ percent, value: percent ? Math.min(100, effect.value) : effect.value }); draw(); } },
          stat.percent && h('option', { value: '%' }, 'Phần trăm'), stat.flat && h('option', { value: '+' }, 'Cộng thẳng'));
        kind.value = effect.percent ? '%' : '+';
        const value = numberInput({ value: effect.value, max: effect.percent ? 100 : VALUE_MAX, label: `Giá trị của chỉ số ${i + 1}`, oninput: (n) => set({ value: n }) });
        const drop = h('button', { type: 'button', className: 'quiet', disabled: effects.length === 1, 'aria-label': `Bỏ chỉ số ${i + 1}`, onclick: () => { effects.splice(i, 1); draw(); } }, 'Bỏ');
        return h('div', { className: 'effect', 'data-path': `effects.${i}` }, type, kind, h('span', { className: 'with-unit' }, value.el, h('span', {}, effect.percent ? '%' : '')), drop);
      }));
      add.disabled = effects.length >= mostEffects;
      this.#drawPreview();
    };
    queueMicrotask(draw);
    return h('div', { className: 'field' }, h('span', {}, 'Chỉ số được cộng'), rows, h('div', { className: 'row' }, add), h('p', { className: 'hint' }, 'Mỗi dòng tối đa 100%. Muốn cộng nhiều hơn thì thêm dòng nữa cùng chỉ số.'));
  }

  #durationField() {
    const { draft } = this;
    let [size] = unitOf(draft.seconds);
    const amount = numberInput({ value: draft.seconds / size, max: 5_256_000, label: 'Thời hạn', oninput: (n) => this.#edit({ seconds: n * size }) });
    const unit = h('select', { 'aria-label': 'Đơn vị thời gian', onchange: () => { size = Number(unit.value); this.#edit({ seconds: amount.value * size }); } }, UNITS.map(([value, name]) => h('option', { value }, name)));
    const forever = h('input', { type: 'checkbox', checked: draft.forever, onchange: () => { this.#edit({ forever: forever.checked }); show(); } });
    const show = () => { amount.el.disabled = unit.disabled = this.draft.forever; };
    const quick = QUICK.map(([seconds, name]) => h('button', { type: 'button', onclick: () => {
      [size] = unitOf(seconds);
      unit.value = size;
      forever.checked = false;
      this.#edit({ forever: false });
      amount.value = seconds / size;
      show();
    } }, name));
    unit.value = size;
    show();
    return h('div', { className: 'field' }, h('span', {}, 'Thời hạn'),
      h('div', { className: 'row' }, h('span', { className: 'with-unit' }, amount.el, unit), h('label', { className: 'check' }, forever, 'Vĩnh viễn')), h('div', { className: 'pick' }, quick),
      h('p', { className: 'hint' }, 'Tính từ lúc người chơi nhận buff, kể cả khi thoát game. Nhận thêm lần nữa thì cộng dồn thời gian.'));
  }

  #noteField() {
    const note = h('textarea', { rows: 3, maxLength: 300, placeholder: 'Không bắt buộc. Hiện dưới tên khi trỏ chuột vào buff.', oninput: () => this.#edit({ note: note.value }) });
    note.value = this.draft.note;
    return field('Mô tả', note);
  }

  /** Mỗi buff luôn có một món đồ đi kèm; người chơi bấm đúp vào nó trong túi để nhận buff. */
  #itemField(saved) {
    const name = h('input', { value: this.draft.itemName ?? '', maxLength: 40, autocomplete: 'off', placeholder: 'Để trống thì lấy tên buff', oninput: () => this.#edit({ itemName: name.value }) });
    const level = numberInput({ value: this.draft.itemLevel ?? 1, max: this.items.maxLevel, label: 'Cấp dùng', oninput: (n) => this.#edit({ itemLevel: n }) });
    const line = h('div', { className: 'item-line' }, field('Tên món đồ', name), field('Dùng từ cấp', level.el));
    if (!saved) {
      const who = h('select', { 'aria-label': 'Gửi món đồ cho ai' }, h('option', { value: NOBODY }, 'Chưa gửi ai'), h('option', { value: EVERYONE }, 'Mọi nhân vật'));
      const count = numberInput({ value: 1, max: 9999, label: 'Số món gửi' });
      // Mặc định gửi cho chính mình, để tạo xong là vào game thử được ngay.
      this.#fillPlayers(who).then(() => { if ([...who.options].some((o) => o.value === selfId)) who.value = selfId; }, (err) => toast(err.message, true));
      this.gift = { who, count };
      line.append(field('Tạo xong gửi vào túi của', who), field('Số món', count.el));
    }
    return h('fieldset', { className: 'field item-box' }, h('span', {}, 'Món đồ để dùng buff'), line, this.#shopField(),
      h('p', { className: 'hint' }, 'Tạo buff là có luôn món đồ này. Người chơi bấm đúp vào nó trong túi thì nhận buff, mỗi món một lần.'));
  }

  /** Bán món đồ ở Cửa hàng của game. */
  #shopField() {
    const { shopMoney } = this.data;
    const now = this.draft.shop;
    const sold = h('input', { type: 'checkbox', checked: Boolean(now), onchange: () => change() });
    const price = numberInput({ value: now?.price ?? 100, max: VALUE_MAX, label: 'Giá bán', oninput: () => change() });
    const currency = h('select', { 'aria-label': 'Trả bằng', onchange: () => change() }, Object.entries(shopMoney).map(([key, name]) => h('option', { value: key }, name)));
    if (now) currency.value = now.currency;
    const change = () => {
      price.el.disabled = currency.disabled = !sold.checked;
      this.#edit({ shop: sold.checked ? { price: price.value, currency: currency.value } : null });
    };
    price.el.disabled = currency.disabled = !now;
    return h('div', { className: 'shop-line' }, h('label', { className: 'check' }, sold, 'Bán ở Cửa hàng với giá'), price.el, currency);
  }

  /** Giống khung chú thích mà game vẽ khi trỏ vào buff. */
  #drawPreview() {
    if (!this.preview) return;
    const { colors, stats } = this.data;
    const { name, note, color, effects, url } = this.draft;
    this.preview.replaceChildren(
      h('div', { className: 'tip-top' }, h('div', {}, h('b', { style: `color:${colors[color]}` }, name || 'Tên buff'), note && h('p', {}, note)), url ? h('img', { src: url, alt: '' }) : h('span', { className: 'face none' }, '?')),
      h('ul', {}, effects.map((e) => h('li', {}, `${stats.find((s) => s.type === e.type).name}+${e.percent ? `${e.value}%` : e.value}`))),
      h('p', { className: 'tip-time' }, `Thời hạn: ${durationText(this.draft)}`));
    this.itemPreview.replaceChildren(h('span', { className: `slot q${color}` }, url ? h('img', { src: url, alt: '' }) : '?'),
      h('span', { className: 'good-text' }, h('b', {}, this.draft.itemName || name || 'Tên món đồ'), h('small', {}, `Món đồ trong túi, dùng từ cấp ${this.draft.itemLevel ?? 1}`)));
  }

  // ---- Lưu và xóa ----

  async #save(button) {
    const { name, note, color, forever, seconds, effects, picture, look = 0, itemName = '', itemLevel = 1, shop } = this.draft;
    const saved = this.#saved;
    button.disabled = true;
    try {
      const { buff } = await api(saved ? 'PUT' : 'POST', saved ? `/buffs/${saved.id}` : '/buffs', { name, note, color, forever, seconds, effects, look, itemName, itemLevel, shop, ...(picture && { picture }) });
      toast(saved ? `Đã lưu ${buff.name}` : `Đã tạo ${buff.name} và món đồ để dùng nó`);
      if (!saved && this.gift.who.value !== NOBODY) await this.#give(buff, { asItem: true, to: this.gift.who.value, count: this.gift.count.value }).catch((err) => toast(err.message, true));
      this.onchange();
      if (saved) await this.open(this.key, () => this.main.contains(button));
      else location.hash = `#/buff/${buff.id}`;
    } catch (err) {
      this.problem.textContent = err.message;
      this.problem.hidden = false;
      const [path] = err.details ?? [];
      this.main.querySelector(`[data-path="${CSS.escape(path?.field.split('.').slice(0, 2).join('.') ?? '')}"] input`)?.focus();
    }
    button.disabled = false;
  }

  #remove(buff) {
    confirmDanger(`Xóa ${buff.name}?`, 'Mọi người đang dùng sẽ mất buff này, món đồ cùng tên trong túi và kho cũng bị lấy lại.', 'Xóa buff', async () => {
      await api('DELETE', `/buffs/${buff.id}`);
      toast(`Đã xóa ${buff.name}`);
      this.onchange();
      location.hash = '#/buff';
      await this.open('', () => location.hash.startsWith('#/buff'));
    });
  }

  // ---- Trao cho người chơi ----

  /** to: mã một tài khoản, hoặc EVERYONE. */
  async #give(buff, { asItem, to, count = 1 }) {
    const amount = Math.max(1, count);
    const { given, failed } = await api('POST', `/buffs/${buff.id}/give`, { asItem, count: amount, ...(to !== EVERYONE && { to: [to] }) });
    if (given) toast(asItem ? `Đã gửi ${number(amount)} ${buff.itemName || buff.name} vào túi của ${given} người` : `${given} người đang dùng ${buff.name}`);
    for (const { name, message } of failed.slice(0, 3)) toast(`${name}: ${message}`, true);
    if (!given && !failed.length) toast('Chưa có nhân vật nào để trao', true);
  }

  #giveSection(buff) {
    const who = h('select', { 'aria-label': 'Trao cho ai' }, h('option', { value: EVERYONE }, 'Mọi nhân vật'));
    this.#fillPlayers(who).catch((err) => toast(err.message, true));
    const count = numberInput({ value: 1, max: 9999, label: 'Số lượng' });
    const give = (asItem) => async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      await this.#give(buff, { asItem, to: who.value, count: count.value }).catch((err) => toast(err.message, true));
      button.disabled = false;
    };
    return h('section', { className: 'section' }, h('h3', {}, 'Trao cho người chơi'),
      field('Trao cho', who),
      h('div', { className: 'row' }, h('button', { type: 'button', className: 'primary', onclick: give(true) }, 'Gửi món đồ vào túi'), h('span', { className: 'with-unit' }, count.el, h('span', {}, 'món'))),
      h('div', { className: 'row' }, h('button', { type: 'button', onclick: give(false) }, 'Cho dùng buff ngay')),
      h('p', { className: 'hint' }, 'Người đang chơi mà chưa tải tên của buff này thì game mời tải lại một lần.'),
      this.#useSection(buff));
  }

  /** Dẫn tới chỗ đặt món đồ làm quà. */
  #useSection(buff) {
    const { events } = this.data;
    const event = h('select', { 'aria-label': 'Sự kiện' }, events.filter((e) => e.key !== 'shop').map((e) => h('option', { value: e.key }, e.name)));
    return h('div', { className: 'section use' }, h('h3', {}, 'Làm quà sự kiện'),
      buff.usedIn.length > 0 && h('p', {}, `Đang dùng ở: ${buff.usedIn.join(', ')}.`),
      h('div', { className: 'row' }, event, h('button', { type: 'button', onclick: () => { location.hash = `#/su-kien/${event.value}`; } }, 'Mở sự kiện')),
      h('p', { className: 'hint' }, `Ở đó bấm vào một ô quà, chọn nhóm Buff tự tạo hoặc tìm "${buff.itemName || buff.name}". Muốn bán bằng tiền sự kiện của tuần thì vào thẻ `, h('a', { href: '#/su-kien/shop' }, 'Cửa hàng'), '.'));
  }

  async #fillPlayers(select) {
    for (let page = 1, seen = 0, total = 1; seen < total; page += 1) {
      const result = await api('GET', `/users?limit=${PAGE}&page=${page}`);
      total = result.total;
      seen += PAGE;
      select.append(...result.users.filter((u) => u.character && !u.disabled).map((u) => h('option', { value: u.id }, `${u.character.name} (${u.username})`)));
    }
  }
}
