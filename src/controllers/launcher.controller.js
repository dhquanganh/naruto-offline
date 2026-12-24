import { access } from 'node:fs/promises';
import path from 'node:path';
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
  const { sessionTtlMs, cookieSecure } = req.app.get('config');
  const { token, expiresAt } = await sessionService.createSession(user, {
    ttlMs: sessionTtlMs,
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cookieSecure, expires: expiresAt });
  res.redirect(303, '/play');
};

export async function logout(req, res) {
  if (req.session) await sessionService.revokeSession(req.user._id, req.session._id);
  res.clearCookie(SESSION_COOKIE);
  res.redirect(303, '/launcher/login.php');
}

export async function play(req, res) {
  const { gameSwf, gameFilesDir } = req.app.get('config');
  const ready = gameSwf !== '' && (await access(path.join(gameFilesDir, gameSwf)).then(() => true, () => false));
  res.render('play', { title: 'Vào game', username: req.user.username, gameSwf, swfUrl: ready ? encodeURI(`/${gameSwf}`) : null });
}
