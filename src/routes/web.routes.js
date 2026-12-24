import express, { Router } from 'express';
import * as launcher from '../controllers/launcher.controller.js';
import { requireAuthPage } from '../middlewares/auth.js';
import { checkOrigin } from '../middlewares/security.js';

/** Các địa chỉ launcher gốc gọi tới, cùng trang đăng nhập và trang chơi. */
export function webRoutes(limiters) {
  const router = Router();
  const form = [limiters.general, checkOrigin, express.urlencoded({ extended: false, limit: '10kb' })];

  router.get(['/launcher/auth', '/launcher/auth.php'], launcher.handshake);
  router.get('/launcher/login.php', launcher.showForm('login'));
  router.post('/launcher/login.php', form, limiters.login, launcher.submitForm('login'));
  router.get('/register', launcher.showForm('register'));
  router.post('/register', form, limiters.register, launcher.submitForm('register'));
  router.post('/logout', form, launcher.logout);
  router.get('/play', requireAuthPage, launcher.play);
  router.get(['/', '/startpage.php'], (req, res) => res.redirect('/launcher/login.php'));
  return router;
}
