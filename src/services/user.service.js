import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { revokeAllSessions } from './session.service.js';

export async function listUsers({ page, limit }) {
  const [users, total] = await Promise.all([
    User.find().sort({ _id: 1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(),
  ]);
  return { users, total };
}

export async function setDisabled(id, disabled) {
  const user = await User.findByIdAndUpdate(id, { disabled }, { returnDocument: 'after' });
  if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản');
  if (disabled) await revokeAllSessions(user._id);
  return user;
}
