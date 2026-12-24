import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { loadConfig, loadDotEnv } from './config/env.js';
import { GameServer, resourceDirOf } from './game/game-server.js';
import { redact, saveCapture } from './middlewares/capture-unknown.js';

const LISTEN_ERRORS = {
  EADDRINUSE: (port) => `Cổng ${port} đang bị chương trình khác dùng (trên Windows thường là IIS, Skype hoặc XAMPP).`,
  EACCES: (port) => `Không có quyền mở cổng ${port}. Hãy chạy cửa sổ lệnh bằng quyền quản trị.`,
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

loadDotEnv();
let config;
try {
  config = loadConfig();
} catch (err) {
  fail(err.message);
}

await connectDb(config.mongodbUri).catch((err) => fail(`Không kết nối được MongoDB: ${err.message}`));

if (!['127.0.0.1', 'localhost', '::1'].includes(config.host) && !config.cookieSecure) {
  console.warn('CẢNH BÁO: server mở ra ngoài máy này qua HTTP, mật khẩu có thể bị nghe lén trên mạng.');
}

async function startGame() {
  try {
    const game = await GameServer.load({
      resourceDir: resourceDirOf(config),
      allowedHosts: config.allowedHosts,
      onUnknown: ({ cmd, data }) => {
        if (!config.captureUnknown) return;
        saveCapture(config.captureDir, { cmd, data: redact(data) }).catch((err) => console.error('Không ghi được captures', err));
      },
    });
    await game.listen(config.gamePort, config.host);
    console.log(`Game chạy ở cổng ${game.port}`);
    return game;
  } catch (err) {
    if (LISTEN_ERRORS[err.code]) return fail(LISTEN_ERRORS[err.code](config.gamePort));
    if (err.code !== 'ENOENT') throw err;
    console.warn(`Chưa có file game (thiếu ${err.path}). Chỉ chạy phần tài khoản.`);
    return null;
  }
}

const game = await startGame();
const server = createApp(config, game).listen(config.port, config.host, (err) => {
  if (err) fail(LISTEN_ERRORS[err.code]?.(config.port) ?? `Không khởi động được: ${err.message}`);
  console.log(`Mở launcher, hoặc trình duyệt tại http://${config.host}:${server.address().port}`);
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    await game?.close();
    await disconnectDb();
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
