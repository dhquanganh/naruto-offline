import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { Session } from '../models/session.model.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export async function createSession(user, { ttlMs, userAgent = '', ip = '' }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMs);
  await Session.create({ tokenHash: hashToken(token), user: user._id, userAgent: userAgent.slice(0, 200), ip, expiresAt });
  return { token, expiresAt };
}

/** Trả về phiên kèm user, hoặc null nếu token sai, hết hạn hay tài khoản bị khóa. */
export async function findSession(token) {
  const session = await Session.findOne({
    tokenHash: hashToken(token),
    // Index TTL của MongoDB xóa trễ tới một phút, nên vẫn phải tự kiểm tra hạn.
    expiresAt: mongoose.trusted({ $gt: new Date() }),
  }).populate('user');
  return session?.user && !session.user.disabled ? session : null;
}

export const listSessions = (userId) => Session.find({ user: userId }).sort({ createdAt: -1 });

export async function revokeSession(userId, sessionId) {
  const { deletedCount } = await Session.deleteOne({ _id: sessionId, user: userId });
  return deletedCount === 1;
}

export const revokeAllSessions = (userId, { exceptId } = {}) =>
  Session.deleteMany({ user: userId, ...(exceptId && { _id: mongoose.trusted({ $ne: exceptId }) }) });
