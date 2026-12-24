import * as User from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { revokeAllSessions } from './session.service.js';

/** Bỏ dấu và chữ hoa, để tìm "anh dao" cũng ra "Anh Đào". */
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** search: một phần tên đăng nhập hoặc tên nhân vật, rỗng là lấy tất cả. */
export function listUsers({ search, page, limit }) {
  const wanted = fold(search);
  const found = User.listWithCharacters().filter((u) => fold(`${u.username} ${u.character?.name ?? ''}`).includes(wanted));
  return { users: found.slice((page - 1) * limit, page * limit), total: found.length };
}

export function getUser(id) {
  const user = User.findById(id);
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
  return user;
}

/** Khóa, mở khóa hoặc đổi quyền. Khóa thì mọi phiên đăng nhập trên web cũng bị hủy. */
export function updateUser(id, { disabled, role }) {
  getUser(id);
  if (role !== undefined) User.setRole(id, role);
  if (disabled !== undefined) User.setDisabled(id, disabled);
  if (disabled) revokeAllSessions(id);
  return getUser(id);
}

/** Xóa tài khoản cùng nhân vật và mọi thứ của nó. */
export function deleteUser(id) {
  getUser(id);
  User.remove(id);
}
