import { api } from './api.js';
import { dialogButtons, field, h, openDialog, toast } from './dom.js';
import { BuffsPage } from './buffs/page.js';
import { EventsPage } from './events/page.js';
import { selfId } from './self.js';
import { accountTab } from './tabs/account.js';
import { createHero, heroTab } from './tabs/hero.js';
import { itemsTab } from './tabs/items.js';
import { ninjasTab } from './tabs/ninjas.js';
import { powerTab } from './tabs/power.js';
import { skillsTab } from './tabs/skills.js';
import { storyTab } from './tabs/story.js';

const EVENTS = 'su-kien'; // phần sự kiện: #/su-kien/<tên>
const BUFFS = 'buff'; // phần buff: #/buff/<mã>
const WAR = 'nhan-gioi'; // phần Nhẫn giới: #/nhan-gioi/<làng>
const DUMMY = 'bao-cat'; // phần bao cát thử trận: #/bao-cat
const BOTS = 'bot'; // phần buff của bot: #/bot
const PAGE = 50;
const REFRESH_MS = 15_000;
const TABS = [
  { key: 'hero', name: 'Nhân vật', build: heroTab },
  { key: 'items', name: 'Vật phẩm', build: itemsTab },
  { key: 'ninjas', name: 'Nhẫn giả', build: ninjasTab },
  { key: 'power', name: 'Sức mạnh', build: powerTab },
  { key: 'skills', name: 'Kỹ năng', build: skillsTab },
  { key: 'story', name: 'Cốt truyện', build: storyTab },
  { key: 'account', name: 'Tài khoản', build: accountTab },
];
const STATUS = { playing: 'Đang chơi', entering: 'Đang vào game' };

const main = document.querySelector('#main');
const list = document.querySelector('#users');
const search = document.querySelector('#search-users');

const state = { users: [], total: 0, detail: null, tab: 'hero', view: null };

const loadCatalog = () => api('GET', '/catalog').catch((err) => ({ error: err.message }));
let catalog = loadCatalog();
const events = new EventsPage({ list: document.querySelector('#events'), main, catalog, hash: EVENTS });
const war = new EventsPage({ list: document.querySelector('#war'), main, catalog, hash: WAR, group: 'war' });
const dummy = new EventsPage({ list: document.querySelector('#dummy'), main, catalog, hash: DUMMY, group: 'dummy' });
const bots = new EventsPage({ list: document.querySelector('#bots'), main, catalog, hash: BOTS, group: 'bots' });
/** Mỗi buff kèm một món đồ, nên buff đổi thì danh mục phải tải lại. */
const buffs = new BuffsPage({ list: document.querySelector('#buffs'), main, catalog, onchange: () => {
  catalog = loadCatalog();
  buffs.catalog = catalog;
  events.useCatalog(catalog);
  war.useCatalog(catalog);
  dummy.useCatalog(catalog);
  bots.useCatalog(catalog);
} });
/** Các phần ngoài danh sách tài khoản. */
const SECTIONS = { [EVENTS]: events, [WAR]: war, [DUMMY]: dummy, [BOTS]: bots, [BUFFS]: buffs };

// ---- Danh sách tài khoản ----

const statusTag = (user) => {
  if (user.disabled) return h('span', { className: 'tag locked' }, 'Bị khóa');
  return STATUS[user.status] ? h('span', { className: `tag ${user.status}` }, STATUS[user.status]) : null;
};

function drawUsers() {
  const rows = state.users.map((user) => {
    const { character } = user;
    const face = character
      ? h('img', { className: 'face', src: `/admin/portraits/head/${character.appr}.svg`, alt: '' })
      : h('span', { className: 'face none' }, '?');
    return h('button', { type: 'button', className: 'user', 'aria-current': user.id === state.detail?.user.id ? 'true' : null, onclick: () => go(user.id, state.tab) },
      face,
      h('span', { className: 'user-text' }, h('b', {}, user.username), h('small', {}, character ? `${character.name}, cấp ${character.level}` : 'Chưa có nhân vật')),
      statusTag(user));
  });
  const more = state.users.length < state.total && h('button', { type: 'button', className: 'more', onclick: () => loadUsers(state.users.length + PAGE) }, 'Xem thêm');
  list.replaceChildren(...rows, ...(more ? [more] : []));
  if (!rows.length) list.replaceChildren(h('p', { className: 'blank' }, 'Không có tài khoản nào khớp.'));
}

/** count: số tài khoản cần hiện, mỗi trang của server có tối đa 50. */
async function loadUsers(count = Math.max(PAGE, state.users.length)) {
  const text = search.value.trim();
  const pages = Array.from({ length: Math.ceil(count / PAGE) }, (_, i) => api('GET', `/users?limit=${PAGE}&page=${i + 1}&search=${encodeURIComponent(text)}`));
  const results = await Promise.all(pages);
  if (text !== search.value.trim()) return; // người dùng đã gõ tiếp
  state.users = results.flatMap((r) => r.users);
  state.total = results[0].total;
  drawUsers();
}

let searching = 0;
search.addEventListener('input', () => {
  clearTimeout(searching);
  searching = setTimeout(() => loadUsers(PAGE).catch(fail), 200);
});

document.querySelector('#new-user').addEventListener('click', () => {
  const username = h('input', { required: true, minLength: 3, maxLength: 20, autocomplete: 'off', autofocus: true });
  const password = h('input', { required: true, minLength: 8, maxLength: 128, autocomplete: 'off' });
  openDialog((close) => [
    h('h2', {}, 'Tạo tài khoản'),
    field('Tên đăng nhập (chữ không dấu, số hoặc _)', username),
    field('Mật khẩu (ít nhất 8 ký tự)', password),
    dialogButtons(close, 'Tạo tài khoản'),
  ], async () => {
    const { user } = await api('POST', '/users', { username: username.value, password: password.value });
    toast(`Đã tạo tài khoản ${user.username}`);
    search.value = '';
    await loadUsers();
    go(user.id, 'hero');
  });
});

// ---- Tài khoản đang xem ----

const fail = (err) => toast(err.message, true);

/** Gửi một thay đổi cho tài khoản đang xem rồi vẽ lại. Trả về dữ liệu mới. */
async function change(method, path, body, message) {
  const { id } = state.detail.user;
  const detail = await api(method, `/users/${id}${path}`, body);
  if (state.detail?.user.id !== id) return detail; // đã chuyển sang người khác trong lúc chờ
  show(detail);
  if (message) toast(typeof message === 'function' ? message(detail) : message);
  loadUsers().catch(fail);
  return detail;
}

/** Dữ liệu mới của tài khoản đang xem. Vẫn cùng một nhân vật thì chỉ cập nhật, để không mất ô đang gõ và chỗ đang cuộn. */
function show(detail) {
  const sameHero = Boolean(state.detail?.character) === Boolean(detail.character) && state.detail?.user.id === detail.user.id;
  state.detail = detail;
  if (sameHero && state.view) {
    drawBanner();
    state.view.update?.(detail);
  } else draw();
}

const banner = h('header', { className: 'banner' });
function drawBanner() {
  const { user, character, status } = state.detail;
  const facts = character ? [`Cấp ${character.level}`, `${character.ninjas.length} nhẫn giả`, `${character.items.length} ô vật phẩm`] : [];
  banner.replaceChildren(...[
    character && h('img', { src: `/admin/portraits/bust/${character.appr}.svg`, alt: '' }),
    h('div', { className: 'banner-text' },
      h('h2', {}, character?.name ?? user.username),
      h('p', {}, h('span', {}, 'Tài khoản ', h('b', {}, user.username)), facts.map((f) => h('span', {}, f)), statusTag({ ...user, status }))),
    h('button', { type: 'button', onclick: () => open(user.id).then(() => toast('Đã tải lại dữ liệu mới nhất'), fail) }, 'Tải lại'),
  ].filter(Boolean));
}

async function draw() {
  const { detail } = state;
  const data = await catalog;
  if (detail !== state.detail) return;
  const { character, status } = detail;
  const needsHero = state.tab !== 'account';
  drawBanner();
  const tabs = h('div', { className: 'tabs', role: 'tablist' }, TABS.map((t) =>
    h('button', { type: 'button', role: 'tab', 'aria-selected': String(t.key === state.tab), onclick: () => go(detail.user.id, t.key) }, t.name)));

  const ctx = { detail, catalog: data, change, fail, go };
  if (!needsHero) state.view = accountTab(ctx);
  else if (data.error) state.view = { el: h('p', { className: 'blank' }, data.error) };
  else if (!character && status === 'entering') state.view = { el: h('p', { className: 'blank' }, 'Tài khoản đang ở màn hình vào game. Đợi vào game xong rồi bấm Tải lại, hoặc cho thoát game ở mục Tài khoản.') };
  else if (!character) state.view = createHero(ctx);
  else state.view = TABS.find((t) => t.key === state.tab).build(ctx);
  main.replaceChildren(banner, tabs, state.view.el);
}

async function open(id) {
  const detail = await api('GET', `/users/${id}`);
  if (route().id === id) show(detail);
}

// ---- Địa chỉ trang: #/<mã tài khoản>/<mục>, #/su-kien/<sự kiện>, #/nhan-gioi/<làng>, #/bao-cat, hoặc #/buff/<mã> ----

const route = () => {
  const [, id = '', tab = 'hero'] = location.hash.split('/');
  if (id in SECTIONS) return { id: '', section: id, key: location.hash.split('/')[2] };
  return { id, tab: TABS.some((t) => t.key === tab) ? tab : 'hero' };
};
export const go = (id, tab) => { location.hash = `#/${id}/${tab}`; };

/** Chuyển giữa các phần của trang: danh sách bên trái và nút đang chọn. section bỏ trống là phần tài khoản. */
function showMode(section) {
  list.hidden = Boolean(section);
  for (const [name, { list: own }] of Object.entries(SECTIONS)) own.hidden = name !== section;
  document.querySelector('.user-tools').hidden = Boolean(section);
  const [users, ...others] = document.querySelectorAll('.modes a');
  if (!section) users.href = location.hash || '#/'; // quay lại thì về đúng chỗ đang xem
  users.setAttribute('aria-current', String(!section));
  for (const a of others) a.setAttribute('aria-current', String(a.hash === `#/${section}`));
}

async function showSection(section, key) {
  state.detail = null;
  state.view = null;
  const isLive = () => route().section === section && route().key === key;
  try {
    await SECTIONS[section].open(key, isLive);
  } catch (err) {
    if (isLive()) main.replaceChildren(h('p', { className: 'blank' }, err.message));
  }
}

const firstUser = () => state.users.find((u) => u.id === selfId)?.id ?? state.users[0]?.id;

async function follow() {
  const { id, tab, section, key } = route();
  const isNewPage = location.hash !== state.hash;
  state.hash = location.hash;
  showMode(section);
  if (isNewPage) main.scrollTop = 0;
  if (section) return void await showSection(section, key);
  if (!id && firstUser()) return void go(firstUser(), 'hero');
  const moved = tab !== state.tab;
  state.tab = tab;
  if (!id) {
    state.detail = null;
    state.view = null;
    main.replaceChildren(h('p', { className: 'blank' }, 'Chọn một tài khoản ở bên trái để xem và sửa.'));
  } else if (id === state.detail?.user.id) {
    if (moved) await draw();
  } else {
    state.view = null;
    try {
      await open(id);
    } catch (err) {
      state.detail = null;
      main.replaceChildren(h('p', { className: 'blank' }, err.message));
    }
  }
  drawUsers();
}
window.addEventListener('hashchange', () => follow().catch(fail));

// Ai vào hay thoát game thì danh sách tự đổi theo.
setInterval(() => { if (!document.hidden) loadUsers().catch(() => {}); }, REFRESH_MS);

/** Dùng sau khi xóa tài khoản. */
export async function closeUser() {
  location.hash = '';
  await loadUsers();
}

await loadUsers().catch(fail);
await follow();
