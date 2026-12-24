import helmet from 'helmet';
import { HttpError } from '../utils/http-error.js';
import { SESSION_COOKIE } from './auth.js';

/** Header bảo mật, chỉnh cho launcher: Chromium 79, HTTP thường, có Flash. */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      objectSrc: ["'self'"], // mặc định của helmet là 'none', sẽ chặn Flash
      imgSrc: ["'self'", 'data:'],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  // Launcher chỉ gọi HTTP, ở đó hai header này vô tác dụng.
  strictTransportSecurity: false,
  crossOriginOpenerPolicy: false,
  // Chromium coi yêu cầu của Flash là từ nguồn lạ, nên header này làm nó chặn hết file game (màn hình đen).
  crossOriginResourcePolicy: false,
  // Mặc định 'no-referrer' khiến trình duyệt gửi "Origin: null", và checkOrigin sẽ chặn nhầm form của chính mình.
  referrerPolicy: { policy: 'same-origin' },
});

/** Chỉ nhận đúng tên miền đã khai báo, chống DNS rebinding. */
export const checkHost = (allowedHosts) => (req, res, next) => {
  if (!allowedHosts.includes(req.hostname?.toLowerCase())) {
    throw new HttpError(421, 'BAD_HOST', 'Tên miền không được phép');
  }
  next();
};

/** Chống CSRF: yêu cầu thay đổi dữ liệu phải xuất phát từ chính trang này. */
export function checkOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const source = req.get('origin') ?? req.get('referer');
  const sameOrigin = source && URL.canParse(source) && new URL(source).host === req.get('host');
  // Công cụ không phải trình duyệt không gửi Origin và cũng không có cookie.
  if (sameOrigin || (!source && !req.cookies[SESSION_COOKIE])) return next();
  throw new HttpError(403, 'BAD_ORIGIN', 'Yêu cầu đến từ trang khác nên bị chặn');
}
