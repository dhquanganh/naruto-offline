// Chạy bằng admin.bat: mở trang quản lý trong trình duyệt, đã đăng nhập sẵn. Server chưa chạy thì mở luôn.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeDb, openDb } from '../src/config/db.js';
import * as User from '../src/models/user.model.js';
import { register } from '../src/services/auth.service.js';
import { createSession } from '../src/services/session.service.js';
import { StartError, startServer, stopOnExit } from '../src/start-server.js';
import { alreadyRunning, prepareConfig } from './running.js';

const ADMIN = 'admin';
const KEY_TTL_MS = 5 * 60_000;

/**
 * Tài khoản dùng để vào trang quản lý: tài khoản tên "admin", không có thì người có quyền quản lý đầu tiên.
 * Ai chạy được file này thì cũng đọc được database, nên cấp quyền ở đây không mở thêm cửa nào.
 */
async function getAdmin() {
  const named = User.findByUsername(ADMIN);
  const user = named && !named.disabled ? named : User.findAdmin();
  if (!user) {
    if (named) throw new StartError(`Tài khoản ${ADMIN} đang bị khóa và không còn ai khác có quyền quản lý.`);
    const password = randomBytes(9).toString('base64url');
    const created = await register({ username: ADMIN, password });
    User.setRole(created.id, 'admin');
    console.log(`Đã tạo tài khoản quản lý:\n  Tên đăng nhập: ${ADMIN}\n  Mật khẩu:      ${password}\nHãy ghi lại, hoặc đổi mật khẩu trong mục Tài khoản.`);
    return created;
  }
  if (user.role !== 'admin') {
    User.setRole(user.id, 'admin');
    console.log(`Đã cấp quyền quản lý cho tài khoản ${user.username}.`);
  }
  return user;
}

function openBrowser(url) {
  const [command, ...args] = { win32: ['rundll32', 'url.dll,FileProtocolHandler', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  const child = spawn(command, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`Không tự mở được trình duyệt. Hãy mở địa chỉ này trong 5 phút tới:\n  ${url}`));
  child.unref();
}

async function main() {
  const config = prepareConfig();
  const running = await alreadyRunning(config);
  if (!running) stopOnExit((await startServer(config)).stop);
  else {
    const { status } = await fetch(`http://127.0.0.1:${config.port}/admin/login`);
    if (status === 404) throw new StartError('Server đang chạy là bản cũ, chưa có trang quản lý. Hãy đóng cửa sổ server và launcher rồi chạy lại.');
    openDb(config.dbFile);
  }

  const admin = await getAdmin();
  const { token } = createSession(admin, { ttlMs: KEY_TTL_MS, userAgent: 'admin.bat' });
  const port = config.port === 80 ? '' : `:${config.port}`;
  openBrowser(`http://localhost${port}/admin/enter?key=${token}`);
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
