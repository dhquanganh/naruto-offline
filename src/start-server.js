import { createApp } from './app.js';
import { closeDb, openDb } from './config/db.js';
import { GameServer, resourceDirOf } from './game/game-server.js';
import { redact, saveCapture } from './middlewares/capture-unknown.js';

/** Lỗi lúc khởi động mà người dùng tự xử lý được: chỉ cần in message. */
export class StartError extends Error {}

const LISTEN_ERRORS = {
  EADDRINUSE: (port) => `Cổng ${port} đang bị chương trình khác dùng (trên Windows thường là IIS, Skype, XAMPP hoặc một cửa sổ server khác).`,
  EACCES: (port) => `Không có quyền mở cổng ${port}. Hãy chạy bằng quyền quản trị.`,
};
const listenError = (err, port) => (LISTEN_ERRORS[err.code] ? new StartError(LISTEN_ERRORS[err.code](port)) : err);

async function startGame(config) {
  let game;
  try {
    game = await GameServer.load({
      resourceDir: resourceDirOf(config),
      allowedHosts: config.allowedHosts,
      onUnknown: ({ cmd, data }) => {
        if (!config.captureUnknown) return;
        saveCapture(config.captureDir, { cmd, data: redact(data) }).catch((err) => console.error('Không ghi được captures', err));
      },
    });
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    console.warn(`Chưa đủ file game (thiếu ${err.path}). Chỉ chạy phần tài khoản.`);
    return null;
  }
  await game.listen(config.gamePort, config.host).catch((err) => {
    throw listenError(err, config.gamePort);
  });
  game.tournament.watch();
  game.dictionary.warmUp();
  console.log(`Game chạy ở cổng ${game.port}`);
  return game;
}

const startWeb = (config, game) =>
  new Promise((resolve, reject) => {
    const server = createApp(config, game).listen(config.port, config.host, (err) => {
      if (err) reject(listenError(err, config.port));
      else resolve(server);
    });
  });

/** Mở database, server game và trang web. Trả về hàm stop() để tắt gọn gàng. */
export async function startServer(config) {
  if (!['127.0.0.1', 'localhost', '::1'].includes(config.host) && !config.cookieSecure) {
    console.warn('CẢNH BÁO: server mở ra ngoài máy này qua HTTP, mật khẩu có thể bị nghe lén trên mạng.');
  }
  try {
    openDb(config.dbFile);
  } catch (err) {
    throw new StartError(`Không mở được database ${config.dbFile}: ${err.message}`);
  }
  let game = null;
  let web;
  try {
    game = await startGame(config);
    web = await startWeb(config, game);
  } catch (err) {
    await game?.close();
    closeDb();
    throw err;
  }

  let stopped = null;
  const stop = () => {
    stopped ??= (async () => {
      const closed = new Promise((resolve) => web.close(resolve));
      web.closeAllConnections();
      await closed;
      await game?.close();
      closeDb();
    })();
    return stopped;
  };
  return { port: web.address().port, hasGame: game !== null, stop };
}

/** Tắt server khi bấm Ctrl+C hoặc đóng cửa sổ lệnh. */
export function stopOnExit(stop) {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop().then(() => process.exit(0)));
}
