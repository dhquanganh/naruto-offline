// npm run user -- set-role <tên> <user|admin>
// npm run user -- reset-password <tên>
// npm run user -- full-ninja <tên>
import { randomBytes } from 'node:crypto';
import { closeDb, openDb } from '../src/config/db.js';
import { loadConfig, loadDotEnv } from '../src/config/env.js';
import { ArtLibrary } from '../src/game/data/art.js';
import { loadGameData } from '../src/game/data/tables.js';
import { resourceDirOf } from '../src/game/game-server.js';
import { Recruitable } from '../src/game/recruitable.js';
import * as User from '../src/models/user.model.js';
import { setPassword } from '../src/services/auth.service.js';
import { findByOwner, giveAllNinjas } from '../src/services/character.service.js';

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
  'full-ninja': async (user, _, config) => {
    const character = findByOwner(user.id);
    if (!character) throw new Error(`Tài khoản ${user.username} chưa có nhân vật. Hãy vào game đặt tên nhân vật rồi chạy lại.`);
    const resourceDir = resourceDirOf(config);
    const recruitable = new Recruitable(await loadGameData(resourceDir), new ArtLibrary(resourceDir));
    const added = giveAllNinjas(character, recruitable);
    console.log(`${character.name} có thêm ${added} nhẫn giả, tổng cộng ${recruitable.list.length}. Nếu đang mở game thì thoát ra vào lại để thấy.`);
  },
};

const [command, username, arg] = process.argv.slice(2);
if (!Object.hasOwn(COMMANDS, command ?? '') || !username) {
  console.error('Cách dùng:\n  npm run user -- set-role <tên> <user|admin>\n  npm run user -- reset-password <tên>\n  npm run user -- full-ninja <tên>');
  process.exit(1);
}

try {
  loadDotEnv();
  const config = loadConfig();
  openDb(config.dbFile);
  const user = User.findByUsername(username.toLowerCase());
  if (!user) throw new Error(`Không có tài khoản ${username}`);
  await COMMANDS[command](user, arg, config);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  closeDb();
}
