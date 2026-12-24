// npm run user -- set-role <tên> <user|admin>
// npm run user -- reset-password <tên>
import { randomBytes } from 'node:crypto';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { loadConfig, loadDotEnv } from '../src/config/env.js';
import { ROLES, User } from '../src/models/user.model.js';
import { revokeAllSessions } from '../src/services/session.service.js';
import { hashPassword } from '../src/utils/password.js';

const COMMANDS = {
  async 'set-role'(user, role) {
    if (!ROLES.includes(role)) throw new Error(`Quyền phải là một trong: ${ROLES.join(', ')}`);
    user.role = role;
    await user.save();
    console.log(`${user.username} giờ có quyền ${role}`);
  },
  async 'reset-password'(user) {
    const password = randomBytes(12).toString('base64url');
    user.passwordHash = await hashPassword(password);
    await user.save();
    await revokeAllSessions(user._id);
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
  await connectDb(loadConfig().mongodbUri);
  const user = await User.findOne({ username: username.toLowerCase() });
  if (!user) throw new Error(`Không có tài khoản ${username}`);
  await COMMANDS[command](user, arg);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
