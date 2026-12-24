// npm run user -- set-role <tên> <user|admin>
// npm run user -- reset-password <tên>
import { randomBytes } from 'node:crypto';
import { closeDb, openDb } from '../src/config/db.js';
import { loadConfig, loadDotEnv } from '../src/config/env.js';
import * as User from '../src/models/user.model.js';
import { setPassword } from '../src/services/auth.service.js';

const COMMANDS = {
  'set-role': (user, role) => {
    if (!User.ROLES.includes(role)) throw new Error(`Quyền phải là một trong: ${User.ROLES.join(', ')}`);
    User.setRole(user.id, role);
    console.log(`${user.username} giờ có quyền ${role}`);
  },
  'reset-password': async (user) => {
    const password = randomBytes(12).toString('base64url');
    await setPassword(user.id, password);
    console.log(`Mật khẩu mới của ${user.username}: ${password}`);
  },
};

const [command, username, arg] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? '') || !username) {
  console.error('Cách dùng:\n  npm run user -- set-role <tên> <user|admin>\n  npm run user -- reset-password <tên>');
  process.exit(1);
}

try {
  loadDotEnv();
  openDb(loadConfig().dbFile);
  const user = User.findByUsername(username.toLowerCase());
  if (!user) throw new Error(`Không có tài khoản ${username}`);
  await COMMANDS[command](user, arg);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  closeDb();
}
