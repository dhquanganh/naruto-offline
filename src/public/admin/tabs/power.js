import { api } from '../api.js';
import { confirmDanger, fold, h, number } from '../dom.js';
import { MAIN, SYSTEMS, readTeam } from '../power/model.js';
import { bondsCard, fosterCard, gatesCard, gearCard, kekkeiCard, petCard, talentsCard, transformCard } from '../power/cards.js';
import { boostsSection, petsSection, stockSection } from '../power/shared.js';

const SHARE_NAMES = {
  talents: 'Thiên phú', gear: 'Trang bị', skills: 'Kỹ năng, cấm thuật', boosts: 'Bùa, biến thân', kekkei: 'Huyết kế', bonds: 'Ràng buộc', pets: 'Linh thú', gates: 'Bát môn', transform: 'Cấp biến hình', foster: 'Bồi dưỡng', arena: 'Đấu trường',
};
const LISTED = 60; // vẽ dần danh sách nhẫn giả, có thể tới vài trăm người

/** Mọi hệ thống tạo nên sức mạnh. Sửa ô nào thì lưu ngay ô đó, lực chiến tính lại liền. */
export function powerTab({ detail, catalog, change, fail, go }) {
  const root = h('div', { className: 'stack power' }, h('p', { className: 'blank' }, 'Đang tính sức mạnh…'));
  const userId = detail.user.id;
  const state = { detail, power: detail.power ?? null, who: MAIN, text: '', limit: LISTED };

  // ---- Lưu: lần lượt từng thay đổi, để kết quả cũ không đè lên kết quả mới ----

  let queue = Promise.resolve();
  /** Lỗi thì báo cho nơi gọi, dùng trong hộp thoại. */
  const request = (method, path, body, message) => {
    const result = queue.then(() => change(method, `${path}?power`, body, message));
    queue = result.catch(() => {});
    return result;
  };
  const save = (...args) => request(...args).catch((err) => {
    fail(err);
    draw(); // trả ô vừa sửa về giá trị thật
  });
  const load = async () => {
    const next = await api('GET', `/users/${userId}?power`);
    if (state.detail.user.id === next.user.id) receive(next);
  };
  const receive = (next) => {
    state.detail = next;
    if (!next.power) return void load().catch(fail);
    state.power = next.power;
    if (next.who) state.who = next.who;
    draw();
    return undefined;
  };

  // ---- Cả đội ----

  const setAll = (goal, systems, who, name) => save('POST', '/power', { goal, ...(systems && { systems }), ...(who && { who }) }, name);
  const teamSection = (team) => {
    const everything = h('div', { className: 'row' },
      h('button', { type: 'button', className: 'primary', onclick: () => setAll('max', null, null, 'Cả đội đã ở mức cao nhất') }, 'Tối đa mọi thứ'),
      h('button', { type: 'button', onclick: () => confirmDanger('Đưa mọi thứ về 0?', 'Hạng nhẫn giả, kỹ năng, huyết kế, bát môn, bồi dưỡng, biến hình, cường hóa và ngọc của cả đội đều về mức thấp nhất, không lấy lại được. Cấp nhân vật giữ nguyên.', 'Đưa về 0', () => setAll('none', null, null, 'Đã đưa mọi thứ về 0')) }, 'Về 0 mọi thứ'));
    return h('section', { className: 'section' },
      h('div', { className: 'section-head' }, h('h2', {}, 'Lực chiến đội ra trận: ', h('span', { className: 'score' }, number(state.power.score))), everything),
      h('p', { className: 'hint' }, 'Các nút dưới đây áp dụng cho cả đội. Trang bị, linh thú và ràng buộc thì chỉ cho những người ra trận, vì mỗi món chỉ một người dùng được.'),
      h('div', { className: 'systems' }, SYSTEMS.map(({ key, name, status, tab }) => h('div', { className: 'system' },
        h('div', {}, h('b', {}, name), h('small', {}, status(team, catalog))),
        tab && h('button', { type: 'button', className: 'quiet', onclick: () => go(userId, tab) }, 'Sửa'),
        h('button', { type: 'button', 'aria-label': `${name}: tối đa cho cả đội`, onclick: () => setAll('max', [key], null, `${name}: cả đội đã ở mức cao nhất`) }, 'Tối đa'),
        key !== 'level' && h('button', { type: 'button', 'aria-label': `${name}: về 0 cho cả đội`, onclick: () => confirmDanger(`${name}: đưa cả đội về 0?`, 'Không lấy lại được mức cũ.', 'Đưa về 0', () => setAll('none', [key], null, `${name}: đã đưa về 0`)) }, 'Về 0')))));
  };

  // ---- Danh sách nhẫn giả ----

  const rows = h('div', { className: 'people-list' });
  const search = h('input', { type: 'search', placeholder: 'Tìm nhẫn giả', 'aria-label': 'Tìm nhẫn giả trong đội', oninput: () => { state.text = search.value; state.limit = LISTED; drawPeople(readTeam(state, catalog)); } });
  const people = h('nav', { className: 'people', 'aria-label': 'Nhẫn giả trong đội' }, search, rows);
  const drawPeople = (team) => {
    const words = fold(state.text.trim());
    const found = team.members.filter((m) => fold(m.name).includes(words));
    const row = (m) => h('button', { type: 'button', className: 'user', 'aria-current': String(m.id === state.who), onclick: () => { state.who = m.id; draw(); } },
      h('img', { className: 'face', src: `/admin/portraits/head/${m.appr}.svg`, alt: '', loading: 'lazy' }),
      h('span', { className: 'user-text' }, h('b', {}, m.name), h('small', {}, `Lực chiến ${number(m.score)}`)));
    const group = (title, list) => (list.length ? [h('h4', {}, title), ...list.map(row)] : []);
    const shown = found.slice(0, state.limit);
    rows.replaceChildren(...group('Ra trận', shown.filter((m) => m.place)), ...group('Còn lại', shown.filter((m) => !m.place)),
    ...(found.length > state.limit ? [h('button', { type: 'button', className: 'more', onclick: () => { state.limit += LISTED; drawPeople(team); } }, 'Xem thêm')] : []));
    if (!found.length) rows.replaceChildren(h('p', { className: 'hint' }, 'Không có ai khớp.'));
  };

  // ---- Một người ----

  const rankPicker = (m) => {
    const inRank = (name) => m.steps.filter((s) => s.rank === name);
    const to = (id) => {
      state.who = id;
      save('PATCH', `/ninjas/${m.id}`, { to: id }, `Đã đổi bậc của ${m.family}`).then(() => { if (!state.power.members.some((x) => x.id === state.who)) { state.who = m.id; draw(); } });
    };
    const at = inRank(m.rank).findIndex((s) => s.id === m.id);
    const rank = h('select', { 'aria-label': `Hạng của ${m.family}`, onchange: () => to(inRank(rank.value)[Math.min(at, inRank(rank.value).length - 1)].id) }, [...new Set(m.steps.map((s) => s.rank))].map((r) => h('option', { value: r }, `Hạng ${r}`)));
    rank.value = m.rank;
    const plus = h('select', { 'aria-label': `Bậc của ${m.family}`, disabled: inRank(m.rank).length === 1, onchange: () => to(Number(plus.value)) }, inRank(m.rank).map((s, i) => h('option', { value: s.id }, i ? `+${i}` : 'Đầu hạng')));
    plus.value = m.id;
    rank.dataset.keep = 'rank';
    plus.dataset.keep = 'plus';
    return [rank, plus];
  };
  const shares = (m) => {
    const list = Object.entries(m.shares).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]);
    const most = list[0]?.[1] ?? 1;
    return h('div', { className: 'shares' }, list.length ? list.map(([key, value]) => h('div', { className: 'share' }, h('span', {}, SHARE_NAMES[key]), h('span', { className: 'bar' }, h('i', { style: `width:${Math.max(1, (value / most) * 100)}%` })), h('span', { className: 'num' }, number(value))))
      : h('p', { className: 'hint' }, 'Người này chưa nâng gì, sức mạnh chỉ đến từ cấp và hạng.'));
  };
  const STATS = [['hp'], ['attack'], ['defense'], ['specialAttack'], ['specialDefense'], ['speed'], ['chakra'], ['crit'], ['lethal'], ['toughness'], ['hit'], ['dodge'], ['block'], ['pierce']];
  const statLine = (m) => h('dl', { className: 'stats' }, STATS.flatMap(([key]) => {
    const value = m.stats[key];
    const name = key === 'attack' ? 'Công' : key === 'defense' ? 'Thủ' : catalog.power.stats[key];
    return [h('div', {}, h('dt', {}, name), h('dd', {}, number(Array.isArray(value) ? Math.max(...value) : value)))];
  }));
  const personSection = (team, m) => {
    const ctx = { team, member: m, catalog, save, request, setAll, put: (body, message) => save('PUT', `/power/${m.id}`, body, message) };
    return h('section', { className: 'person' },
      h('header', { className: 'person-head' },
        h('img', { src: `/admin/portraits/bust/${m.appr}.svg`, alt: '' }),
        h('div', { className: 'section' },
          h('div', {}, h('h2', {}, m.name), h('p', { className: 'hint' }, 'Lực chiến ', h('b', { className: 'score' }, number(m.score)))),
          h('div', { className: 'row' }, m.id !== MAIN && rankPicker(m),
            h('button', { type: 'button', className: 'primary', onclick: () => setAll('max', null, m.id, `${m.name} đã ở mức cao nhất`) }, 'Tối đa người này'),
            h('button', { type: 'button', onclick: () => confirmDanger(`Đưa ${m.name} về 0?`, 'Hạng, huyết kế, bát môn, bồi dưỡng, cường hóa và ngọc của người này về mức thấp nhất, không lấy lại được.', 'Đưa về 0', () => setAll('none', null, m.id, `Đã đưa ${m.name} về 0`)) }, 'Về 0')))),
      h('div', { className: 'cards' },
        h('div', {},
          h('section', { className: 'card' }, h('h3', {}, 'Sức mạnh đến từ đâu'), h('p', { className: 'hint' }, 'Bỏ riêng hệ thống đó thì mất chừng này lực chiến. Tỉ lệ như né, bạo kích không nằm trong lực chiến.'), shares(m), statLine(m)),
          gearCard(ctx), petCard(ctx), talentsCard(ctx)),
        // Hai cột cố định, để thẻ không nhảy chỗ khi nội dung dài ra.
        h('div', {}, kekkeiCard(ctx), gatesCard(ctx), fosterCard(ctx), bondsCard(ctx), m.id === MAIN && transformCard(ctx))));
  };

  // ---- Vẽ ----

  /** Vẽ lại hết, rồi trả con trỏ về đúng ô đang gõ. */
  function draw() {
    if (!state.power || !state.detail.character) return;
    const { activeElement } = document;
    const kept = root.contains(activeElement) ? activeElement.dataset.keep : null;
    const inSearch = activeElement === search;
    const team = readTeam(state, catalog);
    const member = team.members.find((m) => m.id === state.who) ?? team.members[0];
    state.who = member.id;
    drawPeople(team);
    const shared = { team, catalog, save, request };
    const scroll = rows.scrollTop;
    root.replaceChildren(teamSection(team), h('div', { className: 'power-body' }, people, personSection(team, member)),
      petsSection(shared), boostsSection(shared), stockSection(shared));
    rows.scrollTop = scroll;
    if (inSearch) search.focus();
    else if (kept) root.querySelector(`[data-keep="${kept}"]`)?.focus();
  }

  if (state.power) draw();
  else load().catch((err) => root.replaceChildren(h('p', { className: 'blank' }, err.message)));
  return { el: root, update: receive };
}
