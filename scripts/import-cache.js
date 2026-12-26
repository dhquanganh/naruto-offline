// npm run import-cache -- "<thư mục launcher>\cache\global_cache\Cache"
// Lấy file game từ cache Chromium của launcher ra game-files/. Không ghi đè file đã có.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { loadConfig, loadDotEnv } from '../src/config/env.js';

const GAME_HOST = /(^|\.)narutoinfinity\.online$/;
/** Thư mục mới của server gốc. Client ở đó đã sang bản khác, nên chỉ lấy hình và tiếng, không lấy mã hay bảng dữ liệu. */
const NEW_ROOT = 'cdn';
const NEW_FILES = /^Resource\/(?:(?!ui\/).+|ui\/.+\.(?:png|jpg))$/;
/** Launcher từng trỏ vào server này, nên cache có thể lẫn hình do server tự dựng. Server gốc không gửi dòng này. */
const SENT_BY_US = /x-dns-prefetch-control/i;
const BLOCK_SIZE = { 1: 36, 2: 256, 3: 1024, 4: 4096 }; // theo loại địa chỉ
const HEADER = 8192;
const ENTRY = 256;

/** Định dạng "blockfile" của Chromium: data_1 chứa các mục, nội dung nằm ở data_* hoặc file f_*. body(): đọc nội dung, null nếu không còn nguyên vẹn. */
async function* readCache(dir) {
  const blocks = await Promise.all([0, 1, 2, 3].map((i) => readFile(path.join(dir, `data_${i}`))));

  async function read(address, size) {
    const type = (address >>> 28) & 7;
    if (!(address & 0x80000000)) return null;
    if (type === 0) {
      const name = `f_${(address & 0x0fffffff).toString(16).padStart(6, '0')}`;
      return readFile(path.join(dir, name)).then((b) => b.subarray(0, size), () => null);
    }
    const file = blocks[(address >>> 16) & 0xff];
    if (!BLOCK_SIZE[type] || !file) return null;
    const start = HEADER + (address & 0xffff) * BLOCK_SIZE[type];
    return file.subarray(start, start + size);
  }

  const entries = blocks[1];
  for (let o = HEADER; o + ENTRY <= entries.length; o += ENTRY) {
    const keyLength = entries.readInt32LE(o + 32);
    const longKey = entries.readUInt32LE(o + 36);
    const [headSize, bodySize] = [entries.readInt32LE(o + 40), entries.readInt32LE(o + 44)];
    if (keyLength <= 0 || keyLength > 4096 || headSize <= 0 || bodySize <= 0) continue;
    const key = longKey ? await read(longKey, keyLength) : entries.subarray(o + 96, o + 96 + Math.min(keyLength, ENTRY - 96));
    const url = key?.toString('latin1').split(' ').at(-1);
    if (!url || !URL.canParse(url)) continue;
    const head = (await read(entries.readUInt32LE(o + 56), headSize))?.toString('latin1') ?? '';
    if (!/HTTP\/1\.\d 200/.test(head)) continue;
    const address = entries.readUInt32LE(o + 60);
    const body = async () => {
      const raw = await read(address, bodySize);
      if (raw?.length !== bodySize) return null;
      try {
        return /content-encoding:\s*gzip/i.test(head) ? gunzipSync(raw) : raw;
      } catch {
        return null;
      }
    };
    yield { url: new URL(url), head, body };
  }
}

/** Đường dẫn trong thư mục game của một địa chỉ, null nếu không phải file game. */
function gameFileOf({ hostname, pathname }, gameRoot) {
  // URL đã được chuẩn hóa nên không còn "..", và chỉ nhận chữ thường gặp, nên file luôn nằm trong thư mục game.
  if (!GAME_HOST.test(hostname) || !/^[\w\-./]+$/.test(pathname) || pathname.includes('..')) return null;
  const [, root, ...rest] = pathname.split('/');
  const file = rest.join('/');
  return root === gameRoot || (root === NEW_ROOT && NEW_FILES.test(file)) ? file : null;
}

/** Chép file game trong cache ra gameFilesDir. Trả về số file thêm mới và số file đã có sẵn. */
export async function importCache(dir, { gameFilesDir, gameRoot }) {
  let added = 0;
  let kept = 0;
  for await (const { url, head, body } of readCache(dir)) {
    const file = SENT_BY_US.test(head) ? null : gameFileOf(url, gameRoot);
    if (!file) continue;
    const target = path.join(gameFilesDir, gameRoot, file);
    if (existsSync(target)) {
      kept += 1;
      continue;
    }
    const content = await body();
    if (!content?.length) continue;
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, content);
    added += 1;
  }
  return { added, kept };
}

/** Thêm những file launcher gốc đã tải về mà ở đây chưa có. Chưa có cache, hay cache đang bị khóa, thì bỏ qua. */
export async function addFromLauncher(launcherDir, config) {
  const dir = path.join(launcherDir, 'cache', 'global_cache', 'Cache');
  if (!existsSync(dir)) return;
  try {
    const { added } = await importCache(dir, config);
    if (added) console.log(`Thêm ${added} file từ cache của launcher.`);
  } catch (err) {
    console.warn(`Không đọc được cache của launcher (${err.code ?? err.message}). Hãy đóng launcher rồi chạy lại nếu game thiếu hình.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('Cách dùng: npm run import-cache -- "<thư mục launcher>/cache/global_cache/Cache"');
    process.exit(1);
  }
  loadDotEnv();
  try {
    const { added, kept } = await importCache(dir, loadConfig());
    console.log(`Thêm ${added} file, bỏ qua ${kept} file đã có.`);
  } catch (err) {
    console.error(err.code === 'ENOENT' ? `Không tìm thấy ${err.path}. Đây có phải thư mục Cache không?` : err);
    process.exitCode = 1;
  }
}
