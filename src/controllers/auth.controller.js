import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';
import { changePasswordSchema, idParamSchema, loginSchema, parse, registerSchema } from '../utils/validators.js';

async function sendNewSession(req, res, user, status) {
  const { token, expiresAt } = await sessionService.createSession(user, {
    ttlMs: req.app.get('config').sessionTtlMs,
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });
  res.status(status).json({ token, expiresAt, user: user.toPublic() });
}

export async function register(req, res) {
  const user = await authService.register(parse(registerSchema, req.body));
  await sendNewSession(req, res, user, 201);
}

export async function login(req, res) {
  const user = await authService.login(parse(loginSchema, req.body));
  await sendNewSession(req, res, user, 200);
}

export function me(req, res) {
  res.json({ user: req.user.toPublic() });
}

export async function changePassword(req, res) {
  await authService.changePassword(req.user._id, parse(changePasswordSchema, req.body), req.session._id);
  res.status(204).end();
}

export async function logout(req, res) {
  await sessionService.revokeSession(req.user._id, req.session._id);
  res.status(204).end();
}

export async function logoutAll(req, res) {
  await sessionService.revokeAllSessions(req.user._id);
  res.status(204).end();
}

export async function listSessions(req, res) {
  const sessions = await sessionService.listSessions(req.user._id);
  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      current: s.id === req.session.id,
    })),
  });
}

export async function revokeSession(req, res) {
  const { id } = parse(idParamSchema, req.params);
  if (!(await sessionService.revokeSession(req.user._id, id))) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'Không tìm thấy phiên đăng nhập');
  }
  res.status(204).end();
}
