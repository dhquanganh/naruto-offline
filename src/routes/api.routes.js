import express, { Router } from 'express';
import * as admin from '../controllers/admin.controller.js';
import * as auth from '../controllers/auth.controller.js';
import * as character from '../controllers/character.controller.js';
import { requireAuth, requireRole } from '../middlewares/auth.js';
import { notFound } from '../middlewares/errors.js';
import { checkOrigin } from '../middlewares/security.js';

export function apiRoutes(limiters) {
  const router = Router();
  router.use(limiters.general, checkOrigin, express.json({ limit: '100kb' }));

  router.post('/auth/register', limiters.register, auth.register);
  router.post('/auth/login', limiters.login, auth.login);

  // Từ đây trở xuống đều phải đăng nhập.
  router.use(requireAuth);
  router.get('/auth/me', auth.me);
  router.post('/auth/change-password', limiters.changePassword, auth.changePassword);
  router.post('/auth/logout', auth.logout);
  router.post('/auth/logout-all', auth.logoutAll);
  router.get('/auth/sessions', auth.listSessions);
  router.delete('/auth/sessions/:id', auth.revokeSession);

  router.route('/characters').get(character.list).post(character.create);
  router.route('/characters/:id').get(character.get).delete(character.remove);

  router.use('/admin', requireRole('admin'));
  router.get('/admin/users', admin.listUsers);
  router.patch('/admin/users/:id', admin.setDisabled);

  router.use(notFound);
  return router;
}
