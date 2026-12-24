import * as User from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { revokeAllSessions } from './session.service.js';

export const listUsers = ({ page, limit }) => ({
  users: User.list({ limit, offset: (page - 1) * limit }),
  total: User.count(),
});

export function setDisabled(id, disabled) {
  const user = User.setDisabled(id, disabled);
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
  if (disabled) revokeAllSessions(id);
  return user;
}
