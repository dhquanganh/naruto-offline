import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT } from '../src/config/env.js';
import { StartError } from '../src/start-server.js';

const LAUNCHER_EXE = 'NarutoInfinityClient.exe';
const LAUNCHER_FILE = path.join(ROOT, 'launcher-path.txt');

const isFile = (p) => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;

let input = null; // mở khi cần hỏi lần đầu, dùng chung cho mọi câu hỏi

export async function ask(question) {
  input ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  process.stdout.write(question);
  const { value = '' } = await input.next(); // cửa sổ bị đóng thì coi như bỏ qua
  return value.trim().replace(/^"(.*)"$/, '$1'); // kéo thả file vào cửa sổ lệnh thường kèm dấu "
}

const launcherIn = (p) => [p, path.join(p, LAUNCHER_EXE)].find((c) => isFile(c) && c.toLowerCase().endsWith('.exe'));

/** Tìm quanh thư mục dự án: chính nó, thư mục cha và các thư mục bên cạnh. */
function detectLauncher() {
  const parent = path.dirname(ROOT);
  const siblings = readdirSync(parent, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(parent, d.name));
  return [ROOT, parent, ...siblings].map((d) => path.join(d, LAUNCHER_EXE)).find(isFile);
}

const savedLauncher = () => (isFile(LAUNCHER_FILE) && launcherIn(readFileSync(LAUNCHER_FILE, 'utf8').trim())) || null;

/** Launcher ở chỗ đã nhớ hoặc quanh đây, không hỏi. Không thấy thì trả về null. */
export const findLauncher = () => savedLauncher() ?? detectLauncher() ?? null;

/** File .exe của launcher: chỗ đã nhớ, tự tìm quanh đây, không thấy thì hỏi. */
export async function getLauncher() {
  const saved = savedLauncher();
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
