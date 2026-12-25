import { randomBytes } from 'node:crypto';
import * as User from '../src/models/user.model.js';
import { register } from '../src/services/auth.service.js';
import { createSession } from '../src/services/session.service.js';
import { StartError } from '../src/start-server.js';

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

/** Địa chỉ vào thẳng trang quản lý mà không cần gõ mật khẩu, dùng được một lần trong năm phút. Database phải đang mở. */
export async function adminLink(port) {
  const { token } = createSession(await getAdmin(), { ttlMs: KEY_TTL_MS, userAgent: 'admin.bat' });
  return `http://localhost${port === 80 ? '' : `:${port}`}/admin/enter?key=${token}`;
}
