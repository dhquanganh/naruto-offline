import { confirmDanger, fold, h } from '../dom.js';

const MAIN = 1; // mã của nhân vật chính trong đội
const MAX_KEKKEI = 200; // server tự dừng ở cấp cao nhất
const SCHOOLS = ['Thể thuật', 'Nhẫn thuật', 'Ảo thuật'];
const RANKS = ['C', 'B', 'A', 'S', 'SS', 'SSS'];

const pic = (appr, rank) => h('div', { className: 'pic' }, h('img', { src: `/admin/portraits/bust/${appr}.svg`, alt: '', loading: 'lazy' }), rank && h('span', { className: 'rank' }, rank));

export function ninjasTab({ detail, catalog, change, fail }) {
  let { character } = detail;
  const familyOf = new Map(catalog.ninjas.flatMap((n) => n.steps.map((s) => [s.id, n])));
  const stepOf = (id) => familyOf.get(id).steps.find((s) => s.id === id);
  const nameOf = (id) => (id === MAIN ? character.name : stepOf(id).name);
  const byRank = (a, b) => RANKS.indexOf(stepOf(b).rank) - RANKS.indexOf(stepOf(a).rank) || stepOf(a).name.localeCompare(stepOf(b).name, 'vi');

  const lineup = h('div', { className: 'lineup' });
  const mine = h('div', { className: 'roster' });
  const mineTitle = h('h2');
  const others = h('div', { className: 'roster' });
  const othersTitle = h('h2');
  const nothing = h('p', { className: 'hint', hidden: true });

  // ---- Đội hình ----

  const place = (pos, id) => {
    const slots = [...character.formation];
    const from = id ? slots.indexOf(id) : -1;
    if (from >= 0) slots[from] = slots[pos]; // người đã ở chỗ khác thì hai bên đổi chỗ
    slots[pos] = id;
    change('PUT', '/formation', { slots }, 'Đã lưu đội hình').catch((err) => {
      fail(err);
      drawLineup();
    });
  };
  const drawLineup = () => lineup.replaceChildren(...character.formation.map((id, pos) => {
    const step = id && id !== MAIN ? stepOf(id) : null;
    const select = h('select', { 'aria-label': `Vị trí ${pos + 1}`, onchange: () => place(pos, Number(select.value)) },
      h('option', { value: 0 }, 'Để trống'), [MAIN, ...character.ninjas.toSorted(byRank)].map((n) => h('option', { value: n }, nameOf(n))));
    select.value = id;
    return h('div', { className: `ninja r${step?.rank ?? ''}` }, id ? pic(step?.appr ?? character.appr, step?.rank) : h('div', { className: 'pic' }), h('div', { className: 'body' }, h('b', {}, `Vị trí ${pos + 1}`), select));
  }));

  // ---- Đang có ----

  const drawMine = () => {
    mineTitle.textContent = `Đang có (${character.ninjas.length})`;
    mine.replaceChildren(...character.ninjas.toSorted(byRank).map((id) => {
      const family = familyOf.get(id);
      const { steps } = family;
      const step = stepOf(id);
      const best = steps.at(-1);
      const to = (next) => change('PATCH', `/ninjas/${id}`, { to: next }, `Đã đổi thành ${stepOf(next).name}`).catch(fail);
      // Mỗi hạng 50 bậc nên chọn hạng và bậc riêng.
      const inRank = (name) => steps.filter((s) => s.rank === name);
      const place = inRank(step.rank).indexOf(step);
      const rank = h('select', { 'aria-label': `Hạng của ${family.name}`, onchange: () => to(inRank(rank.value)[Math.min(place, inRank(rank.value).length - 1)].id) },
        [...new Set(steps.map((s) => s.rank))].map((r) => h('option', { value: r }, `Hạng ${r}`)));
      rank.value = step.rank;
      const plus = h('select', { 'aria-label': `Bậc của ${family.name}`, disabled: inRank(step.rank).length === 1, onchange: () => to(Number(plus.value)) },
        inRank(step.rank).map((s, i) => h('option', { value: s.id }, i ? `+${i}` : 'Đầu hạng')));
      plus.value = id;
      return h('div', { className: `ninja r${step.rank}` }, pic(step.appr, step.rank), h('div', { className: 'body' }, h('b', {}, step.name), h('div', { className: 'row' }, rank, plus),
        h('div', { className: 'row' },
          h('button', { type: 'button', disabled: id === best.id, onclick: () => to(best.id) }, 'Tối đa'),
          h('button', {
            type: 'button',
            onclick: () => confirmDanger('Xóa nhẫn giả?', `${step.name} sẽ rời đội. Trang bị đang mặc được trả về túi.`, 'Xóa nhẫn giả', () => change('DELETE', `/ninjas/${id}`, undefined, `Đã xóa ${step.name}`)),
          }, 'Xóa'))));
    }));
    if (!character.ninjas.length) mine.replaceChildren(h('p', { className: 'hint' }, 'Chưa có ai. Bấm vào một người ở dưới để thêm.'));
  };

  // ---- Chưa có ----

  const filter = { text: '', rank: '', school: '' };
  const drawOthers = () => {
    const have = new Set(character.ninjas.map((id) => familyOf.get(id).id));
    const missing = catalog.ninjas.filter((n) => !have.has(n.id));
    const shown = missing.filter((n) =>
      fold(n.name).includes(fold(filter.text.trim())) && (!filter.rank || n.steps[0].rank === filter.rank) && (filter.school === '' || n.school === Number(filter.school)))
      .sort((a, b) => RANKS.indexOf(b.steps[0].rank) - RANKS.indexOf(a.steps[0].rank) || a.name.localeCompare(b.name, 'vi'));
    othersTitle.textContent = `Thêm nhẫn giả (${missing.length} người chưa có)`;
    others.replaceChildren(...shown.map((n) => {
      const button = h('button', {
        type: 'button', className: `ninja r${n.steps[0].rank}`,
        onclick: () => {
          button.disabled = true;
          change('POST', '/ninjas', { ids: [n.id] }, `Đã thêm ${n.steps[0].name}`).catch((err) => {
            button.disabled = false;
            fail(err);
          });
        },
      }, pic(n.steps[0].appr, n.steps[0].rank), h('div', { className: 'body' }, h('b', {}, n.name, h('small', {}, SCHOOLS[n.school] ?? ''))));
      return button;
    }));
    nothing.hidden = shown.length > 0;
    nothing.textContent = missing.length ? 'Không có ai khớp bộ lọc.' : 'Nhân vật đã có đủ mọi nhẫn giả.';
    addAll.disabled = !missing.length;
  };
  const choose = (key, first, options) => h('select', { 'aria-label': first, onchange: (e) => { filter[key] = e.target.value; drawOthers(); } }, h('option', { value: '' }, first), options.map(([value, name]) => h('option', { value }, name)));
  const addAll = h('button', { type: 'button', onclick: () => change('POST', '/ninjas', {}, ({ added }) => (added ? `Đã thêm ${added} nhẫn giả` : 'Đã có đủ mọi nhẫn giả chiêu mộ được')).catch(fail) }, 'Thêm tất cả');

  const maxRanks = h('button', {
    type: 'button', onclick: () => change('POST', '/ninjas/max', {}, ({ changed }) => (changed ? `Đã nâng ${changed} người lên bậc cao nhất` : 'Mọi người đã ở bậc cao nhất')).catch(fail),
  }, 'Bậc tối đa cho tất cả');
  const maxKekkei = h('button', { type: 'button', onclick: () => change('PUT', '/kekkei', { level: MAX_KEKKEI }, 'Huyết kế của cả đội đã ở cấp cao nhất').catch(fail) }, 'Huyết kế tối đa cho tất cả');

  const drawAll = () => {
    drawLineup();
    drawMine();
    drawOthers();
  };
  drawAll();
  return {
    el: h('div', { className: 'stack' },
      h('section', { className: 'section' }, h('h2', {}, 'Đội hình ra trận'), h('p', { className: 'hint' }, 'Người ở vị trí 1 đánh trước, gục thì người kế tiếp vào. Nhân vật chính luôn phải có mặt.'), lineup),
      h('section', { className: 'section' },
        h('div', { className: 'section-head' }, mineTitle, h('div', { className: 'row' }, maxRanks, maxKekkei)),
        h('p', { className: 'hint' }, 'Phần lớn thiên phú chỉ bật khi có đủ đồng hành ở bậc yêu cầu và huyết kế đủ cấp. Muốn mở hết để thử thì thêm đủ nhẫn giả ở dưới, rồi bấm hai nút này.'),
        mine),
      h('section', { className: 'section' },
        h('div', { className: 'section-head' }, othersTitle, addAll),
        h('p', { className: 'hint' }, 'Bấm vào một người để thêm ngay, không cần thẻ hay cấp. Thêm xong thì chọn bậc ở phần Đang có.'),
        h('div', { className: 'filters' },
          h('input', { type: 'search', placeholder: 'Tìm nhẫn giả', 'aria-label': 'Tìm nhẫn giả', oninput: (e) => { filter.text = e.target.value; drawOthers(); } }),
          choose('rank', 'Mọi hạng', RANKS.map((r) => [r, `Hạng ${r}`])), choose('school', 'Mọi hệ', SCHOOLS.map((name, i) => [i, name]))),
        nothing, others)),
    update(next) {
      character = next.character;
      if (character) drawAll();
    },
  };
}
