import { SESSION_COOKIE } from '../middlewares/auth.js';
import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';
import { loginSchema, parse, registerSchema } from '../utils/validators.js';

/*
 * Launcher đọc chữ trên MỌI trang nó tải xong:
 *   - có "OK200" thì mở /launcher/login.php
 *   - có "FAIL"  thì mở /startpage.php
 * Vì vậy không trang nào khác được chứa hai chuỗi này, nếu không launcher sẽ chuyển trang liên tục.
 */
export function handshake(req, res) {
  res.type('text').send('OK200');
}

/** Tạo phiên đăng nhập mới và gắn cookie cho trình duyệt. */
export function startSession(req, res, user) {
  const { sessionTtlMs, cookieSecure } = req.app.get('config');
  const { token, expiresAt } = sessionService.createSession(user, { ttlMs: sessionTtlMs, userAgent: req.get('user-agent'), ip: req.ip });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cookieSecure, expires: expiresAt });
}

const FORMS = {
  login: { view: 'login', title: 'Đăng nhập', schema: loginSchema, submit: authService.login },
  register: { view: 'register', title: 'Đăng ký', schema: registerSchema, submit: authService.register },
};

export const showForm = (name) => (req, res) => {
  if (req.user) return res.redirect('/play');
  const { view, title } = FORMS[name];
  res.render(view, { title, error: null, username: '' });
};

export const submitForm = (name) => async (req, res) => {
  const { view, title, schema, submit } = FORMS[name];
  let user;
  try {
    user = await submit(parse(schema, req.body));
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    const username = String(req.body?.username ?? '').toLowerCase().slice(0, 20);
    return res.status(err.status).render(view, { title, error: err.message, username });
  }
  startSession(req, res, user);
  res.redirect(303, '/play');
};

export function logout(req, res) {
  if (req.session) sessionService.revokeSession(req.user.id, req.session.id);
  res.clearCookie(SESSION_COOKIE);
  res.redirect(303, '/launcher/login.php');
}

export function play(req, res) {
  const { gameRoot } = req.app.get('config');
  const game = req.app.get('game');
  const { username } = req.user;
  if (!game) return res.render('play', { title: 'Vào game', username, gameRoot, swfUrl: null, flashvars: '' });

  // Đúng bộ tham số mà Client.swf đọc lúc khởi động.
  const flashvars = new URLSearchParams({
    serverip: req.hostname,
    serverport: game.port,
    gamepath: `/${gameRoot}/`,
    respath: `/${gameRoot}/Resource/`,
    username,
    token: game.tickets.issue(req.user.id),
    source: 'default',
    servername: 'Offline',
    time: 0,
    fcm: 0,
    regdate: 0,
    phoneprize: 2,
    isdebug: '',
    policyfileport: 0,
  });
  res.set('Cache-Control', 'no-store'); // mỗi lần mở trang cần một vé mới
  // Khi mất kết nối, game tự tải lại trang bằng địa chỉ "javascript:", nên riêng trang này phải cho phép.
  res.set('Content-Security-Policy', `${res.get('Content-Security-Policy')};script-src 'self' 'unsafe-inline'`);
  return res.render('play', { title: 'Vào game', username, gameRoot, swfUrl: `/${gameRoot}/Game/Client.swf`, flashvars: String(flashvars) });
}
