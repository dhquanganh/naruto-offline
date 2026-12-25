import { api } from '../api.js';
import { closeUser } from '../app.js';
import { confirmDanger, h, toast } from '../dom.js';
import { selfId } from '../self.js';

const randomPassword = () => {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => letters[n % letters.length]).join('');
};

export function accountTab({ detail, change, fail }) {
  const { user } = detail;
  const isSelf = user.id === selfId;
  const view = { el: h('div', { className: 'stack form' }) };

  view.update = ({ user: now, character, status }) => {
    const password = h('input', { required: true, minLength: 8, maxLength: 128, autocomplete: 'off', 'aria-label': 'Mật khẩu mới', placeholder: 'Mật khẩu mới, ít nhất 8 ký tự' });
    const role = h('select', { disabled: isSelf, 'aria-label': 'Quyền', onchange: () => change('PATCH', '', { role: role.value }, 'Đã đổi quyền').catch(fail) },
      h('option', { value: 'user' }, 'Người chơi'), h('option', { value: 'admin' }, 'Quản lý'));
    role.value = now.role;
    const toggle = h('button', { type: 'button', disabled: isSelf, onclick: () => change('PATCH', '', { disabled: !now.disabled }, now.disabled ? 'Đã mở khóa' : 'Đã khóa tài khoản').catch(fail) }, now.disabled ? 'Mở khóa' : 'Khóa tài khoản');

    view.el.replaceChildren(
      h('section', { className: 'section' },
        h('h2', {}, `Tài khoản ${now.username}`),
        h('p', { className: 'hint' }, `Tạo ngày ${new Date(now.createdAt).toLocaleDateString('vi')}.${isSelf ? ' Đây là tài khoản bạn đang dùng nên không tự khóa, xóa hoặc đổi quyền được.' : ''}`),
        h('div', { className: 'row' }, h('span', {}, 'Quyền'), role, toggle,
          status !== 'offline' && h('button', { type: 'button', onclick: () => change('POST', '/kick', {}, 'Đã cho thoát game').catch(fail) }, 'Cho thoát game'))),
      h('form', {
        className: 'section',
        onsubmit: (e) => {
          e.preventDefault();
          change('PUT', '/password', { password: password.value }, `Mật khẩu mới của ${now.username} là ${password.value}`).catch(fail);
        },
      },
      h('h2', {}, 'Đặt mật khẩu mới'),
      h('p', { className: 'hint' }, 'Không xem lại được mật khẩu cũ vì server chỉ lưu bản mã hóa. Đổi xong thì các thiết bị khác phải đăng nhập lại.'),
      h('div', { className: 'row' }, password, h('button', { type: 'button', onclick: () => { password.value = randomPassword(); } }, 'Tạo ngẫu nhiên'), h('button', { type: 'submit', className: 'primary' }, 'Đổi mật khẩu'))),
      h('section', { className: 'section' },
        h('h2', {}, 'Xóa'),
        h('p', { className: 'hint' }, 'Xóa rồi không lấy lại được. Muốn chắc ăn, hãy chép thư mục data ra chỗ khác trước.'),
        h('div', { className: 'row' },
          character && h('button', {
            type: 'button', className: 'danger',
            onclick: () => confirmDanger('Xóa nhân vật?', `Nhân vật ${character.name} (cấp ${character.level}) cùng mọi vật phẩm và nhẫn giả sẽ mất hẳn. Tài khoản vẫn còn để tạo nhân vật mới.`, 'Xóa nhân vật', () => change('DELETE', '/character', undefined, 'Đã xóa nhân vật')),
          }, 'Xóa nhân vật'),
          !isSelf && h('button', {
            type: 'button', className: 'danger',
            onclick: () => confirmDanger('Xóa tài khoản?', `Tài khoản ${now.username} và nhân vật của nó sẽ mất hẳn.`, 'Xóa tài khoản', async () => {
              await api('DELETE', `/users/${user.id}`);
              toast(`Đã xóa tài khoản ${now.username}`);
              await closeUser();
            }),
          }, 'Xóa tài khoản'))),
    );
  };
  view.update(detail);
  return view;
}
