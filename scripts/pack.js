/*
 * Chạy bằng dong-goi.bat: gom mọi thứ thành một thư mục chép sang máy Windows nào cũng chơi được, không cần launcher, cache hay Node.js.
 *   Naruto Offline.exe, *.dll   Electron 11, bản cuối còn chạy được Flash
 *   resources/app/              cửa sổ game, từ thư mục client
 *   flash/                      Flash lấy từ launcher
 *   server/                     mã server, node.exe, game-files, data
 *   cai-dat.txt                 do client tự tạo ở lần chạy đầu
 * Chạy lại thì chỉ cập nhật phần mã và những file game còn thiếu, tài khoản trong bản đóng gói được giữ nguyên.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readdir, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../src/config/env.js';
import { StartError } from '../src/start-server.js';
import { copyDatabase } from './accounts.js';
import { missingFiles } from './game-files.js';
import { addFromLauncher } from './import-cache.js';
import { ask, findLauncher, getLauncher } from './launcher.js';
import { prepareConfig } from './running.js';
import { BUILD, EXE, PACKAGE, downloadElectron, placeShell } from './shell.js';

const SERVER_SCRIPTS = ['admin-link.js', 'embedded.js'];
const GIGABYTE = 1024 ** 3;
const SPACE_NEEDED = 1.5 * GIGABYTE;
const megabytes = (bytes) => `${Math.round(bytes / 1024 ** 2)} MB`;

// ---- Từng phần ----

async function placeServer(out, nodeExe) {
  const server = path.join(out, 'server');
  for (const part of ['src', 'scripts', 'node_modules']) await rm(path.join(server, part), { recursive: true, force: true });
  await mkdir(path.join(server, 'scripts'), { recursive: true });
  await Promise.all([
    cp(path.join(ROOT, 'src'), path.join(server, 'src'), { recursive: true }),
    cp(path.join(ROOT, 'node_modules'), path.join(server, 'node_modules'), { recursive: true, dereference: true }),
    copyFile(path.join(ROOT, 'package.json'), path.join(server, 'package.json')),
    copyFile(nodeExe, path.join(server, 'node.exe')),
    ...SERVER_SCRIPTS.map((name) => copyFile(path.join(ROOT, 'scripts', name), path.join(server, 'scripts', name))),
  ]);
}

/** Chép những file mới hoặc đã đổi, nên lần sau nhanh. Trả về { copied, bytes }. */
async function syncFolder(from, to) {
  let copied = 0;
  let bytes = 0;
  const folders = ['.'];
  while (folders.length) {
    const folder = folders.pop();
    await mkdir(path.join(to, folder), { recursive: true });
    for (const entry of await readdir(path.join(from, folder), { withFileTypes: true })) {
      const name = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        folders.push(name);
        continue;
      }
      const [source, old] = await Promise.all([stat(path.join(from, name)), stat(path.join(to, name)).catch(() => null)]);
      bytes += source.size;
      if (old?.size === source.size && old.mtimeMs >= source.mtimeMs) continue;
      await copyFile(path.join(from, name), path.join(to, name));
      copied += 1;
    }
  }
  return { copied, bytes };
}

// ---- Cả gói ----

/** electronZip(), launcherDir(): xem placeShell; nodeExe: node.exe cho Windows; wantsAccounts(): có chép tài khoản và nhân vật sang không, chỉ hỏi khi bản đóng gói chưa có. */
export async function pack({ out, config, launcherDir, electronZip, nodeExe, wantsAccounts }) {
  const exe = await placeShell(out, { electronZip, launcherDir });
  await placeServer(out, nodeExe);
  console.log('Đang chép file game, lần đầu mất vài phút ...');
  const { copied, bytes } = await syncFolder(path.join(config.gameFilesDir, config.gameRoot), path.join(out, 'server', 'game-files', config.gameRoot));
  console.log(`File game: ${megabytes(bytes)}, vừa chép ${copied} file.`);
  const db = path.join(out, 'server', 'data', 'game.db');
  if (!existsSync(db) && existsSync(config.dbFile) && (await wantsAccounts())) await copyDatabase(config.dbFile, db);
  return exe;
}

async function main() {
  if (process.platform !== 'win32') throw new StartError('Chỉ đóng gói được trên Windows, vì cần node.exe và Flash của launcher.');
  if (process.arch !== 'x64') throw new StartError('Cần Node.js bản 64-bit (x64) để đóng gói.');
  const config = prepareConfig();
  const missing = missingFiles(path.join(config.gameFilesDir, config.gameRoot));
  if (missing.length) throw new StartError(`Chưa đủ file game:\n${missing.map((f) => `  - ${f}`).join('\n')}\nHãy chạy play.bat và vào game được một lần rồi đóng gói lại.`);
  const { bavail, bsize } = await statfs(ROOT);
  if (bavail * bsize < SPACE_NEEDED) throw new StartError(`Ổ đĩa chỉ còn ${megabytes(bavail * bsize)}, cần trống khoảng ${megabytes(SPACE_NEEDED)}.`);

  const launcher = findLauncher();
  if (launcher) await addFromLauncher(path.dirname(launcher), config);
  const exe = await pack({
    out: PACKAGE, config, launcherDir: async () => path.dirname(await getLauncher()), electronZip: downloadElectron, nodeExe: process.execPath,
    wantsAccounts: async () => !/^(k|n)/i.test(await ask('\nChép cả tài khoản và nhân vật đang có sang bản đóng gói? Đưa cho người khác thì nên chọn không.\n(Enter = có, k = không)\n> ')),
  });
  await writeFile(path.join(PACKAGE, 'server', 'game-files', 'DOC-TRUOC.txt'), 'File game và Flash có bản quyền của nhà phát hành. Chỉ dùng riêng, đừng đăng lên mạng.\r\n');
  console.log(`\nXong. Chép cả thư mục này sang máy khác rồi bấm đúp "${EXE}":\n  ${PACKAGE}`);
  spawn('explorer.exe', ['/select,', exe], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    await main();
    process.exit(0);
  } catch (err) {
    const isLocked = ['EBUSY', 'EPERM', 'EACCES'].includes(err.code) && err.path?.startsWith(BUILD);
    const reason = isLocked ? `Không ghi được ${err.path}. Hãy đóng ${EXE} đang mở rồi chạy lại.` : err instanceof StartError || err.isConfigError ? err.message : err.stack;
    console.error(`\n${reason}`);
    process.exit(1);
  }
}
