import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { HttpError } from '../utils/http-error.js';

const MINUTE = 60_000;

const limiter = (options) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new HttpError(429, 'TOO_MANY_REQUESTS', 'Thao tác quá nhanh, hãy thử lại sau')),
    ...options,
  });

/** Bộ đếm nằm trong RAM, mỗi app một bộ. */
export const createLimiters = () => ({
  general: limiter({ windowMs: MINUTE, limit: 300 }),
  register: limiter({ windowMs: 60 * MINUTE, limit: 20 }),
  // Chỉ đếm lần sai, theo từng cặp IP + tài khoản.
  login: limiter({
    windowMs: 15 * MINUTE,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.username ?? '').trim().toLowerCase().slice(0, 32)}`,
  }),
  changePassword: limiter({
    windowMs: 15 * MINUTE,
    limit: 10,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => req.user.id,
  }),
});
