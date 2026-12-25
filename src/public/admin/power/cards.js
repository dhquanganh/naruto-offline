import { fold, h, number, openDialog } from '../dom.js';
import { picture } from '../shelf.js';
import { amountRow, button, card, choice, savedNumber } from './controls.js';
import { gearDialog, pickGear } from './gear.js';
import { GEAR_SLOTS, lookup, ninjaName } from './model.js';
import { addPetDialog, petLevels, petPicture, petText, petTitle } from './pets.js';

/* Mỗi hệ thống một thẻ, cho người đang chọn. ctx.put(body, message): lưu phần vừa sửa của người đó. */

const maxButton = ({ setAll, member }, system, name) => button('Tối đa', () => setAll('max', [system], member.id, `${name} của ${member.name} đã ở mức cao nhất`), { 'aria-label': `${name}: tối đa` });
const zeroButton = ({ setAll, member }, system, name) => button('Về 0', () => setAll('none', [system], member.id, `${name} của ${member.name} đã về 0`), { 'aria-label': `${name}: về 0` });

// ---- Huyết kế ----

export function kekkeiCard(ctx) {
  const { member: { kekkei: { level, skills } }, catalog: { power: { kekkei } }, put } = ctx;
  const left = level - skills.reduce((a, b) => a + b, 0);
  const life = kekkei.skills[0].name;
  /** Mức cao nhất còn nâng tới được với số điểm còn lại. Kỹ năng chính cần cấp huyết kế, các kỹ năng khác cần cấp của kỹ năng chính. */
  const reach = (type) => Math.min(skills[type] + left, kekkei.skills[type].steps.filter((s) => s.need <= (type ? skills[0] : level)).length);
  return card('Huyết kế', [left > 0 && button('Dùng hết điểm', () => put({ kekkei: { skills: 'all' } }, 'Đã chia hết điểm huyết kế')), maxButton(ctx, 'kekkei', 'Huyết kế'), zeroButton(ctx, 'kekkei', 'Huyết kế')],
    amountRow({ name: 'Cấp', note: `Tối đa ${kekkei.maxLevel}`, value: level, max: kekkei.maxLevel, keep: 'kekkei', onsave: (n) => put({ kekkei: { level: n } }, `Huyết kế cấp ${n}`) }),
    h('p', { className: 'hint' }, left > 0 ? `Còn ${left} điểm chưa dùng. Mỗi cấp cho một điểm.` : `Mỗi cấp cho một điểm để nâng kỹ năng bên dưới${level ? ', hiện đã dùng hết' : ''}.`),
    h('div', { className: 'lines' }, kekkei.skills.map((skill, type) => {
      const most = reach(type);
      const now = skill.steps[skills[type] - 1];
      const next = skill.steps[skills[type]];
      const field = savedNumber({ value: skills[type], max: most, label: skill.name, keep: `kekkei-${type}`, onsave: (n) => put({ kekkei: { skills: skills.with(type, n) } }, `${skill.name} cấp ${n}`) });
      field.el.disabled = most === 0;
      const why = !now && next && (type ? `Cần ${life} cấp ${next.need}` : `Cần huyết kế cấp ${next.need}`);
      return h('div', { className: 'line-item' }, h('img', { src: skill.icon, alt: '' }), h('span', {}, h('b', {}, skill.name), h('small', { title: (now ?? next)?.text }, now?.text ?? why)), field.el, h('span', { className: 'of' }, `/ ${skill.steps.length}`));
    })));
}

// ---- Bát môn ----

export function gatesCard(ctx) {
  const { member: { gates }, catalog, put } = ctx;
  return card('Bát môn', [maxButton(ctx, 'gates', 'Bát môn'), zeroButton(ctx, 'gates', 'Bát môn')],
    h('div', { className: 'gates' }, catalog.power.gates.map((gate, pos) => h('label', { className: gates[pos] ? 'gate' : 'gate shut' },
      h('b', {}, gate.name), h('small', {}, gates[pos] ? `${gate.stat} +${number(gate.amounts[gates[pos] - 1])}` : gate.stat),
      choice({ label: gate.name, value: gates[pos], keep: `gate-${pos}`, options: [[0, 'Đóng'], ...gate.amounts.map((_, i) => [i + 1, `Bậc ${i + 1}`])], onsave: (n) => put({ gates: gates.with(pos, n) }, n ? `${gate.name} bậc ${n}` : `Đã đóng ${gate.name}`) })))));
}

// ---- Bồi dưỡng ----

export function fosterCard(ctx) {
  const { member: { foster }, catalog, team: { power: { fosterCap } }, put } = ctx;
  return card('Bồi dưỡng', [maxButton(ctx, 'foster', 'Bồi dưỡng'), zeroButton(ctx, 'foster', 'Bồi dưỡng')],
    catalog.power.foster.map((name, i) => amountRow({ name, value: foster[i], max: fosterCap, keep: `foster-${i}`, onsave: (n) => put({ foster: foster.with(i, n) }, `${name} +${number(n)}`) })),
    h('p', { className: 'hint' }, `Tối đa ${fosterCap} điểm, bằng năm lần cấp nhân vật.`));
}

// ---- Linh thú ----

export function petCard(ctx) {
  const { member, team, catalog, put, save, request } = ctx;
  const { pets } = team.power;
  const own = pets.find((p) => p.id === member.pet);
  const wearerOf = (pet) => team.members.find((m) => m.id === pet.wearer)?.name;
  const pick = choice({
    label: 'Linh thú đang mang', value: member.pet, keep: 'pet', options: [[0, 'Không mang con nào'], ...pets.map((p) => [p.id, `${petTitle(catalog, p)}${p.wearer && p.id !== member.pet ? ` (của ${wearerOf(p)})` : ''}`])],
    onsave: (id) => put({ pet: id }, id ? 'Đã đổi linh thú' : 'Đã cho linh thú về chuồng'),
  });
  return card('Linh thú', [button('Thêm con mới', () => addPetDialog({ catalog, request, wearer: member.id, name: member.name })), maxButton(ctx, 'pets', 'Linh thú')],
    h('div', { className: 'pet-now' }, own ? petPicture(catalog, own) : h('span', { className: 'face none' }, '?'), h('div', { className: 'section' }, pick, own && h('div', { className: 'row' }, petLevels({ catalog, pet: own, save, keep: 'pet' })))),
    own && h('p', { className: 'note' }, petText(catalog, own)));
}

// ---- Ràng buộc ----

export function bondsCard(ctx) {
  const { member, team, catalog, put } = ctx;
  const { bonds } = catalog.power;
  const { lacking } = team.power;
  const holder = (id) => team.members.find((m) => m.id !== member.id && m.bonds.includes(id));
  const optionOf = (bond) => {
    const missing = lacking[bond.id] ?? [];
    const other = holder(bond.id);
    const note = missing.length ? ` (thiếu ${missing.map((n) => lookup(catalog).families.get(n)?.name ?? ninjaName(catalog, n)).join(', ')})` : other ? ` (của ${other.name})` : '';
    return [bond.id, bond.name + note, missing.length > 0];
  };
  const order = (bond) => (lacking[bond.id]?.length ? 1 : 0);
  const options = bonds.toSorted((a, b) => order(a) - order(b)).map(optionOf);
  return card('Ràng buộc', [maxButton(ctx, 'bonds', 'Ràng buộc'), zeroButton(ctx, 'bonds', 'Ràng buộc')],
    member.bonds.map((id, i) => {
      const taken = new Set(member.bonds.filter((_, j) => j !== i));
      const bond = lookup(catalog).bonds.get(id);
      return h('div', { className: 'bond' },
        choice({ label: `Ô ràng buộc ${i + 1}`, value: id, keep: `bond-${i}`, options: [...(i ? [[-1, 'Ô chưa mở']] : []), [0, 'Để trống'], ...options.map(([v, text, off]) => [v, text, off || taken.has(v)])], onsave: (n) => put({ bonds: member.bonds.with(i, n) }, 'Đã đổi ràng buộc') }),
        bond && h('small', {}, bond.text));
    }),
    h('p', { className: 'hint' }, 'Phải có đủ nhẫn giả của nhóm thì ràng buộc mới có tác dụng. Mỗi ràng buộc chỉ một người gắn được.'));
}

// ---- Trang bị ----

export function gearCard(ctx) {
  const { member, team, catalog, setAll, request } = ctx;
  const gems = lookup(catalog).gems;
  return card('Trang bị và ngọc', [button('Mặc bộ mạnh nhất', () => setAll('best', ['gear'], member.id, `${member.name} đã mặc bộ mạnh nhất`)), button('Nâng tối đa', () => setAll('max', ['gear'], member.id, 'Đã cường hóa và đính ngọc hết mức'))],
    h('div', { className: 'gear' }, member.worn.map((entry, slot) => h('button', {
      type: 'button', className: `good q${entry?.item.color ?? 0}`,
      onclick: () => (entry ? gearDialog({ catalog, member, entry, slot, team, request }) : pickGear({ catalog, member, slot, team, request })),
    }, h('span', { className: 'slot' }, entry ? picture(entry.item, entry) : '+'), h('span', { className: 'good-text' }, h('b', {}, entry?.item.name ?? GEAR_SLOTS[slot]),
      h('small', {}, entry ? `${entry.gems.filter((g) => gems.has(g)).length} trên ${entry.item.sockets} ngọc` : 'Đang trống'))))),
    h('p', { className: 'hint' }, `Bấm vào một ô để đổi món, cường hóa, phẩm chất và ngọc. Trong game cường hóa tối đa bằng cấp nhân vật, hiện là ${team.character.level}.`));
}

// ---- Thiên phú ----

export function talentsCard(ctx) {
  const { member, team, catalog, save } = ctx;
  const { talents } = catalog.power;
  const { families } = lookup(catalog);
  const stepIn = (id) => families.get(id)?.steps.findIndex((s) => s.id === id) ?? -1;
  const own = new Map(team.members.filter((m) => m.steps.length).map((m) => [families.get(m.id), stepIn(m.id)]));
  const lacks = ({ needs, kekkei }) => [
    ...needs.filter((n) => (own.get(families.get(n)) ?? -1) < stepIn(n) || !families.has(n)).map((n) => ninjaName(catalog, n)),
    ...(member.kekkei.level < kekkei ? [`huyết kế cấp ${kekkei}`] : []),
  ];
  const known = member.talents.filter((t) => talents[t.id]);
  const off = known.filter((t) => !t.on).length;
  return card(`Thiên phú${known.length ? `: ${known.length - off} trên ${known.length} đang bật` : ''}`,
    off > 0 && button('Bật hết', () => save('POST', `/power/${member.id}/talents`, {}, (d) => (d.off ? `Còn ${d.off} thiên phú chưa bật được, vì máy này không có hình của nhẫn giả cần có` : `Mọi thiên phú của ${member.name} đã bật`))),
    known.length ? h('div', { className: 'lines' }, known.map(({ id, on }) => {
      const talent = talents[id];
      return h('div', { className: on ? 'talent' : 'talent off' }, h('b', {}, talent.name), !on && h('small', { className: 'lack' }, `Thiếu ${lacks(talent).join(', ')}`), h('small', {}, talent.text));
    })) : h('p', { className: 'hint' }, 'Người này không có thiên phú nào.'),
    off > 0 && h('p', { className: 'hint' }, 'Bấm Bật hết sẽ thêm những nhẫn giả còn thiếu, nâng họ tới bậc cần có và nâng huyết kế.'));
}

// ---- Biến hình ----

function formsDialog({ catalog, team, request }) {
  const { forms } = catalog.power.transform;
  const chosen = new Set(team.power.transform.evolved);
  const list = h('div', { className: 'faces' });
  const title = h('p', { className: 'hint' });
  const draw = (text = '') => {
    title.textContent = `Đang chọn ${chosen.size} trên ${forms.length} hình. Hình đã tiến hóa thì dùng mãi, không tốn thẻ, và cộng nhiều hơn.`;
    list.replaceChildren(...forms.filter((f) => fold(f.name).includes(fold(text.trim()))).map((f) => h('label', { className: 'user' },
      h('img', { className: 'face', src: `/admin/portraits/head/${f.appr}.svg`, alt: '', loading: 'lazy' }), h('span', { className: 'user-text' }, h('b', {}, f.name), h('small', {}, `Từ cấp biến hình ${f.level}`)),
      h('input', { type: 'checkbox', checked: chosen.has(f.appr), onchange: (e) => { chosen[e.target.checked ? 'add' : 'delete'](f.appr); draw(search.value); } }))));
  };
  const search = h('input', { type: 'search', placeholder: 'Tìm hình', 'aria-label': 'Tìm hình', oninput: () => draw(search.value) });
  draw();
  openDialog((close) => [
    h('h2', {}, 'Những hình đã tiến hóa'),
    h('div', { className: 'filters' }, search, button('Chọn hết', () => { for (const f of forms) chosen.add(f.appr); draw(search.value); }), button('Bỏ hết', () => { chosen.clear(); draw(search.value); })),
    title, list, h('div', { className: 'row end' }, button('Hủy', close), h('button', { type: 'submit', className: 'primary' }, 'Lưu')),
  ], () => request('PUT', '/power', { transform: { evolved: [...chosen] } }, 'Đã lưu các hình tiến hóa'), { wide: true });
}

export function transformCard(ctx) {
  const { team, catalog, save } = ctx;
  const { transform } = catalog.power;
  const now = team.power.transform;
  const nameOf = (f) => `${f.name}${now.evolved.includes(f.appr) ? ' (đã tiến hóa)' : ''}`;
  return card('Biến hình', [button('Hình tiến hóa', () => formsDialog(ctx)), maxButton(ctx, 'transform', 'Biến hình'), zeroButton(ctx, 'transform', 'Biến hình')],
    amountRow({ name: 'Cấp', note: `Tối đa ${transform.maxLevel}`, value: now.level, min: 1, max: transform.maxLevel, keep: 'transform', onsave: (level) => save('PUT', '/power', { transform: { level } }, `Biến hình cấp ${level}`) }),
    h('label', { className: 'field' }, h('span', {}, 'Đang mang hình'), choice({ label: 'Đang mang hình', value: now.form, keep: 'form', options: [[0, 'Hình của mình'], ...transform.forms.map((f) => [f.appr, nameOf(f)])], onsave: (form) => save('PUT', '/power', { form }, form ? 'Đã đổi hình' : 'Đã trở về hình của mình') })),
    h('p', { className: 'hint' }, `Đã tiến hóa ${now.evolved.length} trên ${transform.forms.length} hình. Đổi hình ở đây không cần đủ cấp hay thẻ.`));
}
