import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';
import { changePasswordSchema, idParamSchema, loginSchema, parse, registerSchema } from '../utils/validators.js';

function sendNewSession(req, res, user, status) {
  const { token, expiresAt } = sessionService.createSession(user, {
    ttlMs: req.app.get('config').sessionTtlMs,
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });
  res.status(status).json({ token, expiresAt, user: user });
}

export async function register(req, res) {
  const user = await authService.register(parse(registerSchema, req.body));
  sendNewSession(req, res, user, 201);
}

export async function login(req, res) {
  const user = await authService.login(parse(loginSchema, req.body));
  sendNewSession(req, res, user, 200);
}

export function me(req, res) {
  res.json({ user: req.user });
}

export async function changePassword(req, res) {
  await authService.changePassword(req.user.id, parse(changePasswordSchema, req.body), req.session.id);
  res.status(204).end();
}

export function logout(req, res) {
  sessionService.revokeSession(req.user.id, req.session.id);
  res.status(204).end();
}

export function logoutAll(req, res) {
  sessionService.revokeAllSessions(req.user.id);
  res.status(204).end();
}

export function listSessions(req, res) {
  const sessions = sessionService.listSessions(req.user.id);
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

export function revokeSession(req, res) {
  const { id } = parse(idParamSchema, req.params);
  if (!sessionService.revokeSession(req.user.id, id)) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'Không tìm thấy phiên đăng nhập');
  }
  res.status(204).end();
}
