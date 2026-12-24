// Chạy bằng play.bat: chuẩn bị mọi thứ, mở server, mở launcher, và tắt server khi đóng launcher.
import { spawn, spawnSync } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { ROOT, loadConfig, loadDotEnv } from '../src/config/env.js';
import { StartError, startServer, stopOnExit } from '../src/start-server.js';
import { copyGameFolder, findGameFolder, missingFiles } from './game-files.js';
import { importCache } from './import-cache.js';

const LAUNCHER_EXE = 'NarutoInfinityClient.exe';
const LAUNCHER_FILE = path.join(ROOT, 'launcher-path.txt');
const GAME_DOMAIN = 'www.narutoinfinity.online'; // launcher luôn gọi tên miền này
const WINDOWS = process.platform === 'win32';

const isFile = (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;
const isDir = (p) => statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false;

let input = null; // mở khi cần hỏi lần đầu, dùng chung cho mọi câu hỏi

async function ask(question) {
  input ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  process.stdout.write(question);
  const { value = '' } = await input.next(); // cửa sổ bị đóng thì coi như bỏ qua
  return value.trim().replace(/^"(.*)"$/, '$1'); // kéo thả file vào cửa sổ lệnh thường kèm dấu "
}

// ---- Launcher ----

const launcherIn = (p) => [p, path.join(p, LAUNCHER_EXE)].find((c) => isFile(c) && c.toLowerCase().endsWith('.exe'));

/** Tìm quanh thư mục dự án: chính nó, thư mục cha và các thư mục bên cạnh. */
function detectLauncher() {
  const parent = path.dirname(ROOT);
  const siblings = readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(parent, d.name));
  return [ROOT, parent, ...siblings].map((d) => path.join(d, LAUNCHER_EXE)).find(isFile);
}

async function getLauncher() {
  const saved = isFile(LAUNCHER_FILE) && launcherIn(readFileSync(LAUNCHER_FILE, 'utf8').trim());
  if (saved) return saved;
  let found = detectLauncher();
  while (!found) {
    const answer = await ask(`\nKéo file ${LAUNCHER_EXE} thả vào cửa sổ này rồi bấm Enter:\n> `);
    if (!answer) throw new StartError('Chưa chọn launcher.');
    found = launcherIn(answer);
    if (!found) console.log('Không phải file launcher, hãy thử lại.');
  }
  writeFileSync(LAUNCHER_FILE, found);
  console.log(`Launcher: ${found}`);
  return found;
}

// ---- File game ----

async function prepareGameFiles(config, launcher) {
  const gameDir = path.join(config.gameFilesDir, config.gameRoot);
  if (!missingFiles(gameDir).length) return;
  console.log('\nLần đầu chạy: chuẩn bị file game.');

  const copyFrom = async (folder) => {
    console.log(`Đang chép ${folder} ...`);
    await copyGameFolder(folder, gameDir);
  };
  const launcherDir = path.dirname(launcher);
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

// ---- File hosts ----

const pointsHere = async () => {
  try {
    return (await lookup(GAME_DOMAIN, { family: 4 })).address === '127.0.0.1';
  } catch {
    return false;
  }
};

async function prepareHosts() {
  if (await pointsHere()) return;
  console.log(`\nWindows chưa trỏ ${GAME_DOMAIN} về máy này, nên launcher sẽ vào server thật.`);
  const manual = `Tự thêm dòng này vào file hosts (xem README) rồi chạy lại:\n  127.0.0.1 ${GAME_DOMAIN}`;
  if (!WINDOWS) throw new StartError(manual);
  const answer = await ask('Thêm một dòng vào file hosts để sửa? Windows sẽ hỏi quyền quản trị. (Enter = có, k = không)\n> ');
  if (/^(k|n)/i.test(answer)) throw new StartError(manual);
  const script = path.join(ROOT, 'scripts', 'add-hosts.ps1').replaceAll("'", "''");
  spawnSync(
    'powershell.exe',
    ['-NoProfile', '-Command', `Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${script}"'`],
    { stdio: 'inherit' },
  );
  for (let i = 0; i < 10; i += 1) {
    if (await pointsHere()) return;
    await sleep(500);
  }
  throw new StartError(`Chưa sửa được file hosts. ${manual}`);
}

// ---- Chạy ----

const alreadyRunning = async (config) => {
  try {
    const res = await fetch(`http://127.0.0.1:${config.port}/healthz`, { signal: AbortSignal.timeout(1500) });
    return (await res.json()).ok === true;
  } catch {
    return false;
  }
};

const isRunning = (exe) =>
  WINDOWS && spawnSync('tasklist', ['/FI', `IMAGENAME eq ${path.basename(exe)}`, '/NH'], { encoding: 'utf8' }).stdout?.toLowerCase().includes(path.basename(exe).toLowerCase());

async function runLauncher(exe) {
  const child = spawn(exe, [], { cwd: path.dirname(exe), stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', (err) => reject(new StartError(`Không mở được launcher: ${err.message}`)));
  });
  // "Xóa cache" trong launcher làm nó tự mở lại, nên phải chắc là không còn cửa sổ nào.
  do await sleep(2000);
  while (isRunning(exe));
}

async function main() {
  const envFile = path.join(ROOT, '.env');
  if (!existsSync(envFile)) copyFileSync(path.join(ROOT, '.env.example'), envFile);
  loadDotEnv();
  const config = loadConfig();
  const launcher = await getLauncher();
  await prepareGameFiles(config, launcher);
  await prepareHosts();

  if (await alreadyRunning(config)) {
    console.log('\nServer đang chạy sẵn ở cửa sổ khác. Nếu vừa thêm file game, hãy đóng cửa sổ đó rồi chạy lại.');
    spawn(launcher, [], { cwd: path.dirname(launcher), stdio: 'ignore', detached: true }).unref();
    return;
  }
  const { stop } = await startServer(config);
  stopOnExit(stop);
  console.log('\nĐang mở game. Giữ cửa sổ này mở khi chơi, nó sẽ tự đóng khi bạn thoát launcher.');
  try {
    await runLauncher(launcher);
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
