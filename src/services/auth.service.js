import { isUniqueViolation } from '../config/db.js';
import * as User from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { hashPassword, verifyPassword, wasteTime } from '../utils/password.js';
import { revokeAllSessions } from './session.service.js';

export async function register({ username, password }) {
  const passwordHash = await hashPassword(password);
  try {
    return User.create({ username, passwordHash });
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'USERNAME_TAKEN', 'Tên đăng nhập đã có người dùng');
    throw err;
  }
}

export async function login({ username, password }) {
  const user = User.findByUsername(username);
  if (!user) await wasteTime(password);
  if (!user || !(await verifyPassword(password, User.getPasswordHash(user.id)))) {
    throw new HttpError(401, 'BAD_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu');
  }
  if (user.disabled) throw new HttpError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị khóa');
  return user;
}

/** Đặt mật khẩu mới và đăng xuất mọi thiết bị, trừ phiên được giữ lại. */
export async function setPassword(userId, password, keepSessionId) {
  User.setPasswordHash(userId, await hashPassword(password));
  revokeAllSessions(userId, keepSessionId);
}

export async function changePassword(userId, { currentPassword, newPassword }, currentSessionId) {
  if (!(await verifyPassword(currentPassword, User.getPasswordHash(userId)))) {
    throw new HttpError(400, 'BAD_PASSWORD', 'Mật khẩu hiện tại không đúng');
  }
  await setPassword(userId, newPassword, currentSessionId);
}
