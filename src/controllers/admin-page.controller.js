import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';
import { enterKeySchema, loginSchema, parse, effectParamSchema, portraitParamSchema } from '../utils/validators.js';
import { startSession } from './launcher.controller.js';

const VIEW = { title: 'Đăng nhập quản lý', action: '/admin/login', admin: true };

export function showLogin(req, res) {
  if (req.user?.role === 'admin') return res.redirect('/admin');
  const error = req.user ? `Tài khoản ${req.user.username} không có quyền quản lý. Hãy đăng nhập bằng tài khoản admin.` : null;
  return res.render('login', { ...VIEW, error, username: '' });
}

export async function login(req, res) {
  try {
    const user = await authService.login(parse(loginSchema, req.body));
    if (user.role !== 'admin') throw new HttpError(403, 'NOT_ADMIN', 'Tài khoản này không có quyền quản lý. Bấm đúp admin.bat để cấp quyền cho tài khoản admin.');
    startSession(req, res, user);
    return res.redirect(303, '/admin');
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    return res.status(err.status).render('login', { ...VIEW, error: err.message, username: String(req.body?.username ?? '').toLowerCase().slice(0, 20) });
  }
}

/** Vào thẳng bằng chìa khóa dùng một lần do admin.bat tạo ra, xem scripts/admin.js. */
export function enter(req, res) {
  const { key } = parse(enterKeySchema, req.query);
  const found = sessionService.findSession(key);
  if (found?.user.role !== 'admin') return res.redirect('/admin/login');
  sessionService.revokeSession(found.user.id, found.session.id);
  startSession(req, res, found.user);
  return res.redirect('/admin');
}

export function page(req, res) {
  res.set('Cache-Control', 'no-store');
  res.render('admin', { title: 'Quản lý Naruto Offline', username: req.user.username, userId: req.user.id });
}

export function portrait(req, res, next) {
  const { size, file } = parse(portraitParamSchema, req.params);
  const svg = req.app.get('game')?.portraits.get(Number.parseInt(file, 10), size);
  if (!svg) return next();
  return res.type('svg').set('Cache-Control', 'public, max-age=86400').send(svg);
}

/** Ảnh động xem trước của một hiệu ứng có sẵn. */
export function effect(req, res, next) {
  const { file } = parse(effectParamSchema, req.params);
  const svg = req.app.get('game')?.effects.preview(Number.parseInt(file, 10));
  if (!svg) return next();
  return res.type('svg').set('Cache-Control', 'public, max-age=86400').send(svg);
}
