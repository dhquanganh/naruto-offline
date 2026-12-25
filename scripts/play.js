// Chạy bằng play.bat: chuẩn bị mọi thứ, mở server, mở client riêng, và tắt server khi đóng client.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT } from '../src/config/env.js';
import { StartError, startServer, stopOnExit } from '../src/start-server.js';
import { chooseAccounts } from './accounts.js';
import { copyGameFolder, findGameFolder, missingFiles } from './game-files.js';
import { restoreLauncher } from './hosts.js';
import { importCache } from './import-cache.js';
import { ask, getLauncher } from './launcher.js';
import { alreadyRunning, prepareConfig } from './running.js';
import { BUILD, EXE, PACKAGE, downloadElectron, hasShell, placeShell } from './shell.js';

/** Chỉ có phần vỏ: server, file game và tài khoản dùng ngay của dự án. Bản đầy đủ để chép sang máy khác thì ở PACKAGE. */
const CLIENT = path.join(BUILD, 'client');

const isDir = (p) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;

// ---- File game ----

async function prepareGameFiles(config, launcherDirOf) {
  const gameDir = path.join(config.gameFilesDir, config.gameRoot);
  if (!missingFiles(gameDir).length) return;
  console.log('\nLần đầu chạy: chuẩn bị file game.');

  const copyFrom = async (folder) => {
    console.log(`Đang chép ${folder} ...`);
    await copyGameFolder(folder, gameDir);
  };
  const launcherDir = await launcherDirOf();
  // Cả những chỗ hay bị chép nhầm, như game-files/swf_cache hay game-files/cdn_rus/cdn_rus.
  const places = [path.join(gameDir, config.gameRoot), path.join(config.gameFilesDir, 'swf_cache'), ROOT, path.dirname(ROOT), launcherDir, path.dirname(launcherDir)];
  for (const place of places) {
    const folder = findGameFolder(place, config.gameRoot);
    if (folder && folder !== gameDir && missingFiles(gameDir).length) await copyFrom(folder);
  }

  const cacheDir = path.join(launcherDir, 'cache', 'global_cache', 'Cache');
  const addFromCache = async () => {
    if (!isDir(cacheDir)) return;
    console.log('Đang lấy thêm file từ cache của launcher ...');
    try {
      const { added } = await importCache(cacheDir, config);
      console.log(`Thêm ${added} file.`);
    } catch (err) {
      console.warn(`Không đọc được cache (${err.code ?? err.message}). Hãy đóng launcher rồi chạy lại nếu game thiếu hình.`);
    }
  };
  await addFromCache();

  while (missingFiles(gameDir).length) {
    console.log(`\nCòn thiếu:\n${missingFiles(gameDir).map((f) => `  - ${f}`).join('\n')}`);
    const answer = await ask(`Kéo thư mục ${config.gameRoot} (trong swf_cache) thả vào cửa sổ này rồi bấm Enter:\n> `);
    if (!answer) throw new StartError('Chưa đủ file game nên chưa vào game được.');
    const folder = isDir(answer) && findGameFolder(answer, config.gameRoot);
    if (folder) await copyFrom(folder);
    else console.log(`Thư mục này không có Game và Resource bên trong, hãy thử lại.`);
  }
  console.log('Đã đủ file game.');
}

// ---- Chạy ----

/** Còn cửa sổ nào của client không. Bản đóng gói mở riêng cũng tính, vì cùng tên file. */
const isOpen = () => process.platform === 'win32' && spawnSync('tasklist', ['/FI', `IMAGENAME eq ${EXE}`, '/NH'], { encoding: 'utf8' }).stdout?.toLowerCase().includes(EXE.toLowerCase());

/** fresh: server vừa mở, cửa sổ nào còn sót từ lần trước thì phải vào lại. */
const clientArgs = ({ port }, fresh) => [`--naruto-server=127.0.0.1:${port}`, `--naruto-project=${ROOT}`, `--naruto-node=${process.execPath}`, ...(fresh ? ['--naruto-fresh'] : [])];

async function runClient(exe, config) {
  const child = spawn(exe, clientArgs(config, true), { cwd: path.dirname(exe), stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', (err) => reject(new StartError(`Không mở được game: ${err.message}`)));
  });
  // Đang có sẵn một cửa sổ thì file vừa chạy chỉ gọi cửa sổ đó lên rồi thoát ngay.
  while (isOpen()) await sleep(2000);
}

async function main() {
  const config = prepareConfig();
  const launcherDir = async () => path.dirname(await getLauncher());
  await prepareGameFiles(config, launcherDir);
  restoreLauncher();

  if (await alreadyRunning(config)) {
    console.log('\nServer đang chạy sẵn ở cửa sổ khác. Nếu vừa thêm file game, hãy đóng cửa sổ đó rồi chạy lại.');
    const exe = hasShell(CLIENT) ? path.join(CLIENT, EXE) : await placeShell(CLIENT, { electronZip: downloadElectron, launcherDir });
    spawn(exe, clientArgs(config, false), { cwd: CLIENT, stdio: 'ignore', detached: true }).unref();
    return;
  }
  const exe = await placeShell(CLIENT, { electronZip: downloadElectron, launcherDir });
  await chooseAccounts({ own: config.dbFile, packed: path.join(PACKAGE, 'server', 'data', 'game.db'), hasPlayed: existsSync(path.join(PACKAGE, 'nhat-ky.txt')), ask });
  const { stop } = await startServer(config);
  stopOnExit(stop);
  console.log('\nĐang mở game. Giữ cửa sổ này mở khi chơi, nó sẽ tự đóng khi bạn thoát game.');
  try {
    await runClient(exe, config);
  } finally {
    await stop();
  }
}

try {
  await main();
  process.exit(0);
} catch (err) {
  console.error(`\n${err instanceof StartError || err.isConfigError ? err.message : err.stack}`);
  process.exit(1);
}
