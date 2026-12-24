import { h, number } from '../dom.js';

const STAGES = 223;

export function storyTab({ detail, catalog, change, fail }) {
  const chapters = Map.groupBy(catalog.quests, (q) => q.chapter);
  const quest = h('select', { 'aria-label': 'Nhiệm vụ chính' }, [...chapters].map(([chapter, quests]) =>
    h('optgroup', { label: chapter }, quests.map((q) => h('option', { value: q.id }, q.name)))));
  const elite = h('select', { 'aria-label': 'Phó bản tinh anh' }, h('option', { value: 0 }, 'Chưa qua phó bản nào'),
    catalog.elites.map((e) => h('option', { value: e.id }, `Đã qua tới ${e.name} (cấp ${e.level})`)));
  const progress = h('p');
  const online = h('p', { className: 'notice' }, 'Nhân vật đang chơi. Đổi cốt truyện hoặc phó bản thì game sẽ báo ngắt kết nối, bấm nút trong thông báo đó để vào lại.');
  const update = ({ character, status }) => {
    if (!character) return;
    const now = catalog.quests.find((q) => q.id === character.quest);
    progress.replaceChildren(...(now ? ['Đang làm: ', h('b', {}, now.name), `, ${now.chapter}. `] : ['Đã xong toàn bộ nhiệm vụ chính. ']), `Đã qua ${number(character.stages)}/${STAGES} ải.`);
    quest.value = character.quest ?? catalog.quests.at(-1).id;
    elite.value = Math.max(0, ...character.elites);
    online.hidden = status !== 'playing';
  };
  update(detail);
  const send = (path, body, message) => (e) => {
    e.preventDefault();
    change('PUT', path, body(), message).catch(fail);
  };
  return {
    el: h('div', { className: 'stack form' },
      online,
      h('form', { className: 'section', onsubmit: send('/quest', () => ({ quest: Number(quest.value) }), 'Đã chuyển cốt truyện') },
        h('h2', {}, 'Cốt truyện'), progress,
        h('p', { className: 'hint' }, 'Chọn nhiệm vụ rồi bấm Chuyển tới đây. Mọi nhiệm vụ và ải trước đó coi như đã xong, phía sau thì chưa làm. Phần thưởng của những phần bỏ qua không được cộng.'),
        h('div', { className: 'row' }, quest, h('button', { type: 'submit', className: 'primary' }, 'Chuyển tới đây'))),
      h('form', { className: 'section', onsubmit: send('/elites', () => ({ last: Number(elite.value) }), 'Đã lưu phó bản tinh anh') },
        h('h2', {}, 'Phó bản tinh anh'),
        h('p', { className: 'hint' }, 'Phó bản đã qua thì càn quét được và mở khóa chiêu mộ. Lưu xong, lượt đi hôm nay cũng được mở lại.'),
        h('div', { className: 'row' }, elite, h('button', { type: 'submit', className: 'primary' }, 'Lưu phó bản')))),
    update,
  };
}
