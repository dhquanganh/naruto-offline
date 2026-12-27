import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, cp, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ROOT } from '../src/config/env.js';
import { StartError } from '../src/start-server.js';
import { unzip } from './unzip.js';

/* Vỏ của client riêng: Electron, cửa sổ game trong thư mục client, và Flash lấy từ launcher. play.js và pack.js dùng chung. */

const ELECTRON = {
  version: '11.5.0',
  url: 'https://github.com/electron/electron/releases/download/v11.5.0/electron-v11.5.0-win32-x64.zip',
  sha256: 'bf444cebb0936206f8eacf1cd32a2910eefd3ed945183a5c471f1aa08666ed2b',
};
export const BUILD = path.join(ROOT, 'build');
export const PACKAGE = path.join(BUILD, 'NarutoOffline'); // do dong-goi.bat tạo
export const EXE = 'Naruto Offline.exe';
export const FLASH = 'pepflashplayer.dll';
export const ICON = 'Page_icon.ico'; // hình của launcher
const LOCALES = /^locales\/(?!en-US|vi)/; // bản dịch giao diện trình duyệt, chỉ giữ hai thứ tiếng

async function hashOf(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Tải Electron về build/, lần sau dùng lại. Sai mã kiểm thì bỏ, không dùng. */
export async function downloadElectron(folder = BUILD) {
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

async function placeElectron(out, electronZip) {
  const stamp = path.join(out, 'version'); // Electron tự kèm file này
  if (existsSync(path.join(out, EXE)) && existsSync(stamp) && (await readFile(stamp, 'utf8')).trim().replace(/^v/, '') === ELECTRON.version) return;
  const zip = await electronZip();
  console.log('Đang giải nén Electron ...');
  await unzip(zip, out, (name) => !LOCALES.test(name) && name !== 'resources/default_app.asar');
  await rename(path.join(out, 'electron.exe'), path.join(out, EXE));
}

/** Mã của cửa sổ game, chép lại mỗi lần để luôn khớp với bản đang có. */
async function placeWindow(out) {
  const app = path.join(out, 'resources', 'app');
  await mkdir(app, { recursive: true });
  await cp(path.join(ROOT, 'client'), app, { recursive: true });
}

async function placeFlash(out, launcherDir) {
  const icon = await findIn(launcherDir, ICON);
  if (icon) await copyFile(icon, path.join(out, 'resources', 'app', 'icon.ico'));
  const flash = await findIn(launcherDir, FLASH);
  if (!flash) throw new StartError(`Không thấy ${FLASH} trong ${launcherDir}. File này đi kèm launcher, hãy tải lại launcher.`);
  await mkdir(path.join(out, 'flash'), { recursive: true });
  await copyFile(flash, path.join(out, 'flash', FLASH));
}

/** Đã có đủ Electron và Flash chưa. */
export const hasShell = (out) => [EXE, path.join('flash', FLASH)].every((name) => existsSync(path.join(out, name)));

/** electronZip, launcherDir: hàm trả về file zip và thư mục launcher, chỉ gọi khi còn thiếu. Trả về đường dẫn file .exe. */
export async function placeShell(out, { electronZip, launcherDir }) {
  await mkdir(out, { recursive: true });
  const isNew = !hasShell(out);
  const from = isNew && (await launcherDir());
  await placeElectron(out, electronZip);
  await placeWindow(out);
  if (isNew) await placeFlash(out, from);
  return path.join(out, EXE);
}
