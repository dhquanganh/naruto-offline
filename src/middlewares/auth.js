import { findSession } from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';

export const SESSION_COOKIE = 'sid';

/** Gắn req.user và req.session nếu có token hợp lệ (header Bearer hoặc cookie). Không chặn khách. */
export async function loadSession(req, res, next) {
  const bearer = req.get('authorization')?.match(/^Bearer ([\w-]+)$/i)?.[1];
  const token = bearer ?? req.cookies[SESSION_COOKIE];
  if (typeof token === 'string' && token) {
    const session = await findSession(token);
    if (session) {
      req.session = session;
      req.user = session.user;
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) throw new HttpError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
  next();
}

export const requireRole = (role) => (req, res, next) => {
  if (req.user?.role !== role) throw new HttpError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện việc này');
  next();
};

/** Dùng cho trang web: khách bị chuyển về trang đăng nhập thay vì nhận lỗi. */
export function requireAuthPage(req, res, next) {
  if (!req.user) return res.redirect('/launcher/login.php');
  next();
}
