import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { pingDb } from './config/db.js';
import { ROOT } from './config/env.js';
import { loadSession } from './middlewares/auth.js';
import { captureUnknown } from './middlewares/capture-unknown.js';
import { errorHandler, notFound } from './middlewares/errors.js';
import { fixedFiles } from './middlewares/fixed-files.js';
import { missingArt } from './middlewares/missing-art.js';
import { personalFiles } from './middlewares/personal-files.js';
import { createLimiters } from './middlewares/rate-limit.js';
import { requestLog } from './middlewares/request-log.js';
import { checkHost, securityHeaders } from './middlewares/security.js';
import { apiRoutes } from './routes/api.routes.js';
import { webRoutes } from './routes/web.routes.js';

/** game: GameServer đang chạy, hoặc null nếu chưa có file game. */
export function createApp(config, game = null) {
  const app = express();
  const limiters = createLimiters();
  app.set('config', config);
  app.set('game', game);
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT, 'src/views'));
  app.disable('x-powered-by');

  app.use(requestLog, securityHeaders, checkHost(config.allowedHosts));

  // File tĩnh đứng trước phần đăng nhập và giới hạn tốc độ, vì game tải hàng trăm file một lúc.
  app.use('/_app', express.static(path.join(ROOT, 'src/public')));
  app.use(personalFiles(game));
  app.use(fixedFiles(config.gameFilesDir));
  app.use(express.static(config.gameFilesDir, { index: false }));
  app.use(missingArt(config.gameFilesDir, game ?? undefined));

  app.get('/healthz', (req, res) => {
    const db = pingDb();
    res.status(db ? 200 : 503).json({ ok: db });
  });

  app.use(cookieParser(), loadSession);
  app.use('/api/v1', apiRoutes(limiters));
  app.use(webRoutes(limiters));

  if (config.captureUnknown) app.use(limiters.general, captureUnknown(config.captureDir));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
