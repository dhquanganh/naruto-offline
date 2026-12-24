import { createApp } from './app.js';
import { connectDb, disconnectDb } from './config/db.js';
import { loadConfig, loadDotEnv } from './config/env.js';

const LISTEN_ERRORS = {
  EADDRINUSE: (c) => `Cổng ${c.port} đang bị chương trình khác dùng (trên Windows thường là IIS, Skype hoặc XAMPP).`,
  EACCES: (c) => `Không có quyền mở cổng ${c.port}. Hãy chạy cửa sổ lệnh bằng quyền quản trị.`,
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

const server = createApp(config).listen(config.port, config.host, (err) => {
  if (err) fail(LISTEN_ERRORS[err.code]?.(config) ?? `Không khởi động được: ${err.message}`);
  console.log(`Server chạy tại http://${config.host}:${server.address().port}`);
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close(async () => {
    await disconnectDb();
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
