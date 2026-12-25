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
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';
import { ROOT } from '../src/config/env.js';
import { StartError } from '../src/start-server.js';
import { missingFiles } from './game-files.js';
import { ask, getLauncher } from './launcher.js';
import { prepareConfig } from './running.js';
import { unzip } from './unzip.js';

const ELECTRON = {
  version: '11.5.0',
  url: 'https://github.com/electron/electron/releases/download/v11.5.0/electron-v11.5.0-win32-x64.zip',
  sha256: 'bf444cebb0936206f8eacf1cd32a2910eefd3ed945183a5c471f1aa08666ed2b',
};
const BUILD = path.join(ROOT, 'build');
const EXE = 'Naruto Offline.exe';
const FLASH = 'pepflashplayer.dll';
const ICON = 'Page_icon.ico'; // hình của launcher
const SERVER_SCRIPTS = ['admin-link.js', 'embedded.js'];
const LOCALES = /^locales\/(?!en-US|vi)/; // bản dịch giao diện trình duyệt, chỉ giữ hai thứ tiếng
const GIGABYTE = 1024 ** 3;
const SPACE_NEEDED = 1.5 * GIGABYTE;
const megabytes = (bytes) => `${Math.round(bytes / 1024 ** 2)} MB`;

// ---- Từng phần ----

async function hashOf(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Tải Electron về build/, lần sau dùng lại. Sai mã kiểm thì bỏ, không dùng. */
async function downloadElectron(folder) {
  const target = path.join(folder, path.basename(ELECTRON.url));
  if (existsSync(target) && (await hashOf(target)) === ELECTRON.sha256) return target;
  console.log(`Đang tải Electron ${ELECTRON.version} (khoảng 75 MB) ...`);
  await mkdir(folder, { recursive: true });
  const part = `${target}.part`;
  try {
    const res = await fetch(ELECTRON.url);
    if (!res.ok) throw new Error(`máy chủ trả lời ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
  } catch (err) {
    throw new StartError(`Không tải được Electron (${err.cause?.code ?? err.message}). Hãy kiểm tra mạng rồi chạy lại, hoặc tự tải file này bỏ vào ${folder}:\n  ${ELECTRON.url}`);
  }
  if ((await hashOf(part)) !== ELECTRON.sha256) {
    await rm(part);
    throw new StartError('File Electron tải về không đúng mã kiểm nên đã xóa. Hãy chạy lại.');
  }
  await rename(part, target);
  return target;
}

/** Tìm một file trong thư mục launcher, kể cả trong các thư mục con trực tiếp. */
async function findIn(dir, name) {
  const folders = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));
  return [dir, ...folders].map((d) => path.join(d, name)).find((f) => existsSync(f)) ?? null;
}

async function placeElectron(out, zip) {
  const stamp = path.join(out, 'version'); // Electron tự kèm file này
  if (existsSync(path.join(out, EXE)) && existsSync(stamp) && (await readFile(stamp, 'utf8')).trim().replace(/^v/, '') === ELECTRON.version) return;
  console.log('Đang giải nén Electron ...');
  await unzip(zip, out, (name) => !LOCALES.test(name) && name !== 'resources/default_app.asar');
  await rename(path.join(out, 'electron.exe'), path.join(out, EXE));
}

async function placeClient(out, launcherDir) {
  const app = path.join(out, 'resources', 'app');
  await rm(app, { recursive: true, force: true });
  await cp(path.join(ROOT, 'client'), app, { recursive: true });
  const icon = await findIn(launcherDir, ICON);
  if (icon) await copyFile(icon, path.join(app, 'icon.ico'));
  const flash = await findIn(launcherDir, FLASH);
  if (!flash) throw new StartError(`Không thấy ${FLASH} trong ${launcherDir}. File này đi kèm launcher, hãy tải lại launcher.`);
  await mkdir(path.join(out, 'flash'), { recursive: true });
  await copyFile(flash, path.join(out, 'flash', FLASH));
}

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

/** Bản sao trọn vẹn của database, kể cả khi server đang chạy. */
async function copyDatabase(from, to) {
  await mkdir(path.dirname(to), { recursive: true });
  const db = new DatabaseSync(from, { readOnly: true });
  try {
    db.prepare('VACUUM INTO ?').run(to);
  } finally {
    db.close();
  }
}

// ---- Cả gói ----

/** electronZip, nodeExe: file cho Windows; wantsAccounts(): có chép tài khoản và nhân vật sang không, chỉ hỏi khi bản đóng gói chưa có. */
export async function pack({ out, config, launcherDir, electronZip, nodeExe, wantsAccounts }) {
  await mkdir(out, { recursive: true });
  await placeElectron(out, electronZip);
  await placeClient(out, launcherDir);
  await placeServer(out, nodeExe);
  console.log('Đang chép file game, lần đầu mất vài phút ...');
  const { copied, bytes } = await syncFolder(path.join(config.gameFilesDir, config.gameRoot), path.join(out, 'server', 'game-files', config.gameRoot));
  console.log(`File game: ${megabytes(bytes)}, vừa chép ${copied} file.`);
  const db = path.join(out, 'server', 'data', 'game.db');
  if (!existsSync(db) && existsSync(config.dbFile) && (await wantsAccounts())) await copyDatabase(config.dbFile, db);
  return path.join(out, EXE);
}

async function main() {
  if (process.platform !== 'win32') throw new StartError('Chỉ đóng gói được trên Windows, vì cần node.exe và Flash của launcher.');
  if (process.arch !== 'x64') throw new StartError('Cần Node.js bản 64-bit (x64) để đóng gói.');
  const config = prepareConfig();
  const missing = missingFiles(path.join(config.gameFilesDir, config.gameRoot));
  if (missing.length) throw new StartError(`Chưa đủ file game:\n${missing.map((f) => `  - ${f}`).join('\n')}\nHãy chạy play.bat và vào game được một lần rồi đóng gói lại.`);
  const { bavail, bsize } = await statfs(ROOT);
  if (bavail * bsize < SPACE_NEEDED) throw new StartError(`Ổ đĩa chỉ còn ${megabytes(bavail * bsize)}, cần trống khoảng ${megabytes(SPACE_NEEDED)}.`);

  const out = path.join(BUILD, 'NarutoOffline');
  const exe = await pack({
    out, config, launcherDir: path.dirname(await getLauncher()), electronZip: await downloadElectron(BUILD), nodeExe: process.execPath,
    wantsAccounts: async () => !/^(k|n)/i.test(await ask('\nChép cả tài khoản và nhân vật đang có sang bản đóng gói? Đưa cho người khác thì nên chọn không.\n(Enter = có, k = không)\n> ')),
  });
  await writeFile(path.join(out, 'server', 'game-files', 'DOC-TRUOC.txt'), 'File game và Flash có bản quyền của nhà phát hành. Chỉ dùng riêng, đừng đăng lên mạng.\r\n');
  console.log(`\nXong. Chép cả thư mục này sang máy khác rồi bấm đúp "${EXE}":\n  ${out}`);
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
