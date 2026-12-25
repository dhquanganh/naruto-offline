// Chạy bằng admin.bat: mở trang quản lý trong trình duyệt, đã đăng nhập sẵn. Server chưa chạy thì mở luôn.
// Menu của client cũng gọi file này, kèm --no-server: chạy ẩn nên không được tự mở thêm server.
import { spawn } from 'node:child_process';
import { closeDb, openDb } from '../src/config/db.js';
import { StartError, startServer, stopOnExit } from '../src/start-server.js';
import { adminLink } from './admin-link.js';
import { alreadyRunning, prepareConfig } from './running.js';

function openBrowser(url) {
  const [command, ...args] = { win32: ['rundll32', 'url.dll,FileProtocolHandler', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`Không tự mở được trình duyệt. Hãy mở địa chỉ này trong 5 phút tới:\n  ${url}`));
  child.unref();
}

async function main() {
  const config = prepareConfig();
  const running = await alreadyRunning(config);
  if (!running && process.argv.includes('--no-server')) throw new StartError('Server đã tắt.');
  if (!running) stopOnExit((await startServer(config)).stop);
  else {
    const { status } = await fetch(`http://127.0.0.1:${config.port}/admin/login`);
    if (status === 404) throw new StartError('Server đang chạy là bản cũ, chưa có trang quản lý. Hãy đóng game và cửa sổ server rồi chạy lại.');
    openDb(config.dbFile);
  }

  openBrowser(await adminLink(config.port));
  console.log('\nĐang mở trang quản lý trong trình duyệt.');

  if (running) {
    closeDb();
    return;
  }
  console.log('Giữ cửa sổ này mở khi dùng. Đóng cửa sổ là tắt server.\nMuốn chơi cùng lúc thì bấm đúp play.bat như thường.');
}

try {
  await main();
} catch (err) {
  console.error(`\n${err instanceof StartError || err.isConfigError ? err.message : err.stack}`);
  process.exit(1);
}
