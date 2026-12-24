import { createHash, randomBytes } from 'node:crypto';
import * as Session from '../models/session.model.js';
import * as User from '../models/user.model.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export function createSession(user, { ttlMs, userAgent = '', ip = '' }) {
  Session.removeExpired();
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMs);
  Session.create({ tokenHash: hashToken(token), userId: user.id, userAgent: userAgent.slice(0, 200), ip, expiresAt });
  return { token, expiresAt };
}

/** Trả về { session, user }, hoặc null nếu token sai, hết hạn hay tài khoản bị khóa. */
export function findSession(token) {
  const session = Session.findValid(hashToken(token));
  const user = session && User.findById(session.userId);
  return user && !user.disabled ? { session, user } : null;
}

export const listSessions = Session.listByUser;
export const revokeSession = Session.remove;
export const revokeAllSessions = Session.removeAll;
