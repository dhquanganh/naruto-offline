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

  router.get('/characters', character.list);
  router.delete('/characters/:id', character.remove);

  router.use('/admin', requireRole('admin'));
  router.get('/admin/catalog', admin.catalog);
  router.route('/admin/items/:item/picture').put(admin.changePicture).delete(admin.resetPicture);
  router.get('/admin/events', admin.listEvents);
  router.post('/admin/events/:key/preview', admin.previewEvent);
  router.route('/admin/events/:key').put(admin.saveEvent).delete(admin.resetEvent);
  router.route('/admin/buffs').get(admin.listBuffs).post(admin.createBuff);
  router.route('/admin/buffs/:buff').put(admin.updateBuff).delete(admin.removeBuff);
  router.post('/admin/buffs/:buff/give', admin.giveBuff);
  router.route('/admin/users').get(admin.listUsers).post(admin.createUser);
  router.route('/admin/users/:id').get(admin.showUser).patch(admin.updateUser).delete(admin.deleteUser);
  router.put('/admin/users/:id/password', admin.resetPassword);
  router.post('/admin/users/:id/kick', admin.kick);

  router.route('/admin/users/:id/character').post(admin.createCharacter).patch(admin.updateCharacter).delete(admin.deleteCharacter);
  router.put('/admin/users/:id/identity', admin.updateIdentity);
  router.put('/admin/users/:id/skills', admin.updateSkills);
  router.put('/admin/users/:id/quest', admin.updateQuest);
  router.put('/admin/users/:id/elites', admin.updateElites);

  router.post('/admin/users/:id/items', admin.addItem);
  router.route('/admin/users/:id/items/:entry').patch(admin.updateItem).delete(admin.removeItem);

  router.post('/admin/users/:id/ninjas', admin.addNinjas);
  router.post('/admin/users/:id/ninjas/max', admin.maxRanks);
  router.route('/admin/users/:id/ninjas/:entry').patch(admin.changeNinja).delete(admin.removeNinja);
  router.put('/admin/users/:id/formation', admin.updateFormation);

  router.route('/admin/users/:id/power').put(admin.updateShared).post(admin.updateAll);
  router.put('/admin/users/:id/power/:entry', admin.updateFighter);
  router.post('/admin/users/:id/power/:entry/talents', admin.unlockTalents);
  router.post('/admin/users/:id/pets', admin.addPet);
  router.route('/admin/users/:id/pets/:entry').patch(admin.updatePet).delete(admin.removePet);
  router.post('/admin/users/:id/boosts', admin.addBoost);
  router.delete('/admin/users/:id/boosts/:entry', admin.removeBoost);

  router.use(notFound);
  return router;
}
