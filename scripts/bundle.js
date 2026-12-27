/*
 * Gói dữ liệu đã mã hóa: file game và Flash của launcher, để máy mới chỉ cần clone rồi bấm play.bat.
 * Gói nằm ở nhánh du-lieu trên GitHub, bundle.json ghi nó gồm những phần nào. Khóa KHÔNG nằm trong repo: ai có repo mà không có khóa thì chỉ thấy dữ liệu vô nghĩa.
 *   Từng phần   nonce 12 byte, nội dung mã hóa AES-256-GCM, mã kiểm 16 byte
 *   Bên trong   các file nối nhau, mỗi file là: độ dài đầu mục (4 byte), đầu mục JSON { name, size }, nội dung
 */
import { spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../src/config/env.js';
import { StartError } from '../src/start-server.js';
import { getLauncher } from './launcher.js';
import { BUILD, FLASH, ICON } from './shell.js';

export const BRANCH = 'du-lieu';
const HOST = `https://raw.githubusercontent.com/dhquanganh/naruto-offline/${BRANCH}`;
const MANIFEST = path.join(import.meta.dirname, 'bundle.json');
const KEY_FILE = path.join(ROOT, 'khoa-du-lieu.txt');
const WORK = path.join(BUILD, 'du-lieu'); // các phần đã tải, và dấu cho biết đang làm dở
const FLASH_DIR = path.join(BUILD, 'launcher'); // Flash và icon lấy từ gói
const UNFINISHED = 'dang-lam.txt';
const PART_SIZE = 45 * 1024 ** 2; // GitHub cảnh báo file trên 50 MB và từ chối file trên 100 MB
const [NONCE, TAG] = [12, 16];
const PROOF = 'naruto-offline';
const megabytes = (bytes) => `${Math.round(bytes / 1024 ** 2)} MB`;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

// ---- Khóa ----

/** Chuỗi 43 ký tự do người dùng đưa -> 32 byte, null nếu không đúng dạng. */
export function parseKey(text) {
  const clean = String(text).trim();
  return /^[\w-]{43}$/.test(clean) ? Buffer.from(clean, 'base64url') : null;
}

/** label gắn mỗi phần với đúng gói và đúng thứ tự, nên không tráo được. */
function seal(key, label, data) {
  const nonce = randomBytes(NONCE);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(Buffer.from(label));
  return Buffer.concat([nonce, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
}

function open(key, label, sealed) {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, NONCE), { authTagLength: TAG }).setAAD(Buffer.from(label)).setAuthTag(sealed.subarray(-TAG));
  return Buffer.concat([decipher.update(sealed.subarray(NONCE, -TAG)), decipher.final()]);
}

const labelOf = ({ id, parts }, i) => `${id}/${i + 1}/${parts.length}`;

export function fits(key, manifest) {
  try {
    return open(key, `${manifest.id}/proof`, Buffer.from(manifest.proof, 'base64')).toString() === PROOF;
  } catch {
    return false;
  }
}

// ---- Đóng gói ----

async function* filesIn(dir, prefix) {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.isDirectory()) yield* filesIn(path.join(dir, entry.name), `${prefix}/${entry.name}`);
    else yield { name: `${prefix}/${entry.name}`, file: path.join(dir, entry.name) };
  }
}

/** Ghi các phần vào out và trả về nội dung của bundle.json. */
export async function makeBundle({ gameDir, launcherDir, out, key, partSize = PART_SIZE }) {
  await mkdir(out, { recursive: true });
  const id = randomBytes(8).toString('hex');
  const plain = [];
  let [waiting, size, total] = [[], 0, 0];
  const cut = async () => {
    const all = Buffer.concat(waiting);
    const file = path.join(out, `${plain.length}.tmp`);
    await writeFile(file, all.subarray(0, partSize));
    plain.push(file);
    waiting = [all.subarray(partSize)];
    size = waiting[0].length;
  };
  const add = async (name, body) => {
    const head = Buffer.from(JSON.stringify({ name, size: body.length }));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(head.length);
    waiting.push(length, head, body);
    size += 4 + head.length + body.length;
    total += body.length;
    while (size >= partSize) await cut();
  };
  for (const name of [FLASH, ICON]) await add(`launcher/${name}`, await readFile(path.join(launcherDir, name)));
  for await (const { name, file } of filesIn(gameDir, 'game')) await add(name, await readFile(file));
  if (size) await cut();
  const manifest = { id, proof: seal(key, `${id}/proof`, Buffer.from(PROOF)).toString('base64'), size: total, parts: plain.map((_, i) => ({ name: `${id}-${String(i + 1).padStart(2, '0')}.bin` })) };
  for (const [i, part] of manifest.parts.entries()) {
    const sealed = seal(key, labelOf(manifest, i), await readFile(plain[i]));
    await writeFile(path.join(out, part.name), sealed);
    await rm(plain[i]);
    Object.assign(part, { size: sealed.length, sha256: sha256(sealed) });
  }
  return manifest;
}

// ---- Mở gói ----

/** git clone thường kéo về cả nhánh dữ liệu, khi đó lấy ngay từ máy chứ không tải lại. */
function fromGit({ name, size }) {
  const { status, stdout } = spawnSync('git', ['cat-file', 'blob', `origin/${BRANCH}:${name}`], { cwd: ROOT, maxBuffer: size + 1024, windowsHide: true });
  return status === 0 ? stdout : null;
}

async function fromGitHub({ name }) {
  const res = await fetch(`${HOST}/${name}`);
  if (!res.ok) throw new Error(`máy chủ trả lời ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function getPart(part, work, sources) {
  const file = path.join(work, part.name);
  if (existsSync(file)) {
    const saved = await readFile(file);
    if (sha256(saved) === part.sha256) return saved;
  }
  let reason = 'sai mã kiểm';
  for (const source of sources) {
    const data = await Promise.resolve().then(() => source(part)).catch((err) => { reason = err.cause?.code ?? err.message; return null; });
    if (!data || sha256(data) !== part.sha256) continue;
    await writeFile(`${file}.part`, data);
    await rename(`${file}.part`, file);
    return data;
  }
  throw new StartError(`Không lấy được ${part.name} của gói dữ liệu (${reason}). Hãy kiểm tra mạng rồi chạy lại, phần đã tải được giữ nguyên.`);
}

/** roots: { game, launcher } là nơi đặt từng loại file. File đã có sẵn cùng kích thước thì giữ nguyên. Trả về số file vừa ghi. */
export async function openBundle({ manifest, key, roots, work = WORK, sources = [fromGit, fromGitHub], log = console.log }) {
  await mkdir(work, { recursive: true });
  await writeFile(path.join(work, UNFINISHED), manifest.id);
  let rest = Buffer.alloc(0);
  let written = 0;
  const place = async ({ name }, body) => {
    const [root, ...folders] = name.split('/');
    const file = roots[root] && path.join(roots[root], ...folders);
    if (!file || !path.resolve(file).startsWith(path.resolve(roots[root]) + path.sep)) throw new StartError(`Gói dữ liệu có tên file lạ: ${name}`);
    if (statSync(file, { throwIfNoEntry: false })?.size === body.length) return;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    written += 1;
  };
  for (const [i, part] of manifest.parts.entries()) {
    log(`Gói dữ liệu: phần ${i + 1}/${manifest.parts.length} (${megabytes(part.size)}) ...`);
    rest = Buffer.concat([rest, open(key, labelOf(manifest, i), await getPart(part, work, sources))]);
    let at = 0;
    while (at + 4 <= rest.length) {
      const body = at + 4 + rest.readUInt32LE(at);
      if (body > rest.length) break;
      const head = JSON.parse(rest.subarray(at + 4, body).toString());
      if (body + head.size > rest.length) break;
      await place(head, rest.subarray(body, body + head.size));
      at = body + head.size;
    }
    rest = Buffer.from(rest.subarray(at));
  }
  if (rest.length) throw new StartError('Gói dữ liệu bị cụt.');
  await rm(work, { recursive: true });
  return written;
}

// ---- Dùng trong play.js và pack.js ----

const hasFlash = () => existsSync(path.join(FLASH_DIR, FLASH));
/** Lần trước đang giải mã thì bị tắt. */
export const isUnfinished = () => existsSync(path.join(WORK, UNFINISHED));
/** Thư mục có Flash: lấy từ gói dữ liệu, không có thì là thư mục của launcher. */
export const flashDir = async () => (hasFlash() ? FLASH_DIR : path.dirname(await getLauncher()));

/** Chuẩn bị máy mới bằng gói dữ liệu. Trả về false nếu không có gói hay người dùng không có khóa, khi đó làm theo cách cũ. */
export async function restoreBundle({ gameDir, ask, mayAsk }) {
  if (!existsSync(MANIFEST)) return false;
  const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  let key = existsSync(KEY_FILE) ? parseKey(readFileSync(KEY_FILE, 'utf8')) : null;
  if (key && !fits(key, manifest)) {
    console.log(`Khóa trong ${path.basename(KEY_FILE)} không mở được gói dữ liệu này.`);
    key = null;
  }
  while (!key && mayAsk) {
    const answer = await ask('\nDán khóa của gói dữ liệu rồi bấm Enter (bỏ trống nếu không có khóa, muốn lấy từ launcher):\n> ');
    if (!answer) return false;
    key = parseKey(answer);
    if (key && fits(key, manifest)) await writeFile(KEY_FILE, `${answer}\n`);
    else {
      key = null;
      console.log('Khóa không đúng, hãy thử lại.');
    }
  }
  if (!key) return false;
  console.log(`\nLấy file game từ gói dữ liệu đã mã hóa (${megabytes(manifest.size)}), chỉ làm một lần.`);
  const written = await openBundle({ manifest, key, roots: { game: gameDir, launcher: FLASH_DIR } });
  console.log(`Xong, đã ghi ${written} file.`);
  return true;
}

/** npm run bundle -- "<thư mục launcher>": tạo gói mới từ game-files của máy này vào build/goi-moi. */
async function main() {
  const [launcherDir = await flashDir(), gameDir = path.join(ROOT, 'game-files', 'cdn_rus'), out = path.join(BUILD, 'goi-moi')] = process.argv.slice(2);
  const text = existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8').trim() : randomBytes(32).toString('base64url');
  const key = parseKey(text);
  if (!key) throw new StartError(`Khóa trong ${KEY_FILE} không đúng dạng.`);
  if (!existsSync(KEY_FILE)) await writeFile(KEY_FILE, `${text}\n`, { mode: 0o600 });
  await rm(out, { recursive: true, force: true });
  const manifest = await makeBundle({ gameDir, launcherDir, out, key });
  await writeFile(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Đã tạo ${manifest.parts.length} phần, ${megabytes(manifest.size)}, trong ${out}\nĐẩy các phần lên nhánh ${BRANCH}, commit scripts/bundle.json, và giữ kỹ ${KEY_FILE}: mất khóa thì không mở lại được.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    await main();
    process.exit(0);
  } catch (err) {
    console.error(`\n${err instanceof StartError ? err.message : err.stack}`);
    process.exit(1);
  }
}
