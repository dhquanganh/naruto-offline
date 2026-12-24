import { h, numberInput } from '../dom.js';

export function skillsTab({ detail, catalog, change, fail }) {
  const { character } = detail;
  const { skillLimits } = catalog;
  const save = h('button', { type: 'submit', className: 'primary', disabled: true }, 'Lưu kỹ năng');
  const rows = (kind, list) => list.map((s, i) => {
    const { min, max } = skillLimits[kind][i];
    const range = h('input', { type: 'range', min, max, value: s.level, 'aria-label': `Cấp ${s.name}`, oninput: () => { level.value = Number(range.value); } });
    const level = numberInput({ value: s.level, max, label: `Cấp ${s.name}`, oninput: (n) => { range.value = n; save.disabled = false; } });
    return { level, max, el: h('div', { className: 'skill' }, h('img', { src: s.icon, alt: '' }), h('span', {}, s.name), range, level.el) };
  });
  const skills = rows('skill', character.skills);
  const arts = rows('art', character.arts);
  const all = [...skills, ...arts];
  const setAll = (value) => () => { for (const row of all) row.level.value = value(row); };
  return {
    el: h('form', {
      className: 'stack form',
      onsubmit: (e) => {
        e.preventDefault();
        change('PUT', '/skills', { skills: skills.map((r) => r.level.value), arts: arts.map((r) => r.level.value) }, 'Đã lưu kỹ năng').then(() => { save.disabled = true; }, fail);
      },
    },
    h('div', { className: 'section' },
      h('div', { className: 'section-head' }, h('h2', {}, 'Kỹ năng'),
        h('div', { className: 'row' }, h('button', { type: 'button', onclick: setAll((r) => r.max) }, 'Tối đa tất cả'), h('button', { type: 'button', onclick: setAll(() => 0) }, 'Về thấp nhất'))),
      h('p', { className: 'hint' }, 'Cấp kỹ năng dùng chung cho cả đội: kỹ năng số 1 cấp 10 thì kỹ năng số 1 của mọi nhẫn giả đều cấp 10.'),
      skills.map((r) => r.el)),
    h('div', { className: 'section' },
      h('h2', {}, 'Cấm thuật'),
      h('p', { className: 'hint' }, 'Cấp 0 là chưa học. Học xong, người chơi tự kéo vào ô mang theo trong bảng Kỹ năng.'),
      arts.map((r) => r.el)),
    h('div', { className: 'save' }, save)),
    // Server có thể nâng một số kỹ năng về mức thấp nhất của nó.
    update({ character: next }) {
      [...next.skills, ...next.arts].forEach((s, i) => { all[i].level.value = s.level; });
      save.disabled = true;
    },
  };
}
