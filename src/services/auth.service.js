import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { hashPassword, verifyPassword, wasteTime } from '../utils/password.js';
import { revokeAllSessions } from './session.service.js';

export async function register({ username, password }) {
  try {
    return await User.create({ username, passwordHash: await hashPassword(password) });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, 'USERNAME_TAKEN', 'Tên đăng nhập đã có người dùng');
    throw err;
  }
}

export async function login({ username, password }) {
  const user = await User.findOne({ username }).select('+passwordHash');
  if (!user) await wasteTime(password);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError(401, 'BAD_CREDENTIALS', 'Sai tên đăng nhập hoặc mật khẩu');
  }
  if (user.disabled) throw new HttpError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị khóa');
  return user;
}

/** Đổi mật khẩu và đăng xuất mọi thiết bị khác. */
export async function changePassword(userId, { currentPassword, newPassword }, currentSessionId) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(400, 'BAD_PASSWORD', 'Mật khẩu hiện tại không đúng');
  }
  user.passwordHash = await hashPassword(newPassword);
  await user.save();
  await revokeAllSessions(userId, { exceptId: currentSessionId });
}
