import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';

/* Giải nén file .zip thường, đủ dùng cho bản phát hành của Electron: không mã hóa, không chia tập, dưới 4 GB. */
const [END, CENTRAL, LOCAL] = [0x06054b50, 0x02014b50, 0x04034b50];
const END_SIZE = 22;
const MAX_COMMENT = 65_535;
const [STORED, DEFLATED] = [0, 8];

async function readAt(file, position, length) {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await file.read(buffer, 0, length, position);
  return buffer.subarray(0, bytesRead);
}

/** Danh sách file trong zip, đọc từ mục lục ở cuối. */
async function entriesOf(file) {
  const { size } = await file.stat();
  const tail = await readAt(file, Math.max(0, size - END_SIZE - MAX_COMMENT), Math.min(size, END_SIZE + MAX_COMMENT));
  const at = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (at < 0 || tail.readUInt32LE(at) !== END) throw new Error('Không phải file zip, hoặc file bị thiếu phần cuối');
  const list = await readAt(file, tail.readUInt32LE(at + 16), tail.readUInt32LE(at + 12));
  const entries = [];
  for (let o = 0; o + 46 <= list.length && list.readUInt32LE(o) === CENTRAL;) {
    const [nameLength, extraLength, commentLength] = [list.readUInt16LE(o + 28), list.readUInt16LE(o + 30), list.readUInt16LE(o + 32)];
    entries.push({ name: list.toString('utf8', o + 46, o + 46 + nameLength), method: list.readUInt16LE(o + 10), packed: list.readUInt32LE(o + 20), size: list.readUInt32LE(o + 24), offset: list.readUInt32LE(o + 42) });
    o += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Giải nén vào dir. want(name): có lấy file này không. Trả về số file đã ghi. */
export async function unzip(zipFile, dir, want = () => true) {
  const root = path.resolve(dir);
  const file = await open(zipFile);
  let count = 0;
  try {
    for (const { name, method, packed, size, offset } of await entriesOf(file)) {
      if (name.endsWith('/') || !want(name)) continue;
      const target = path.resolve(root, name);
      if (!target.startsWith(root + path.sep)) throw new Error(`File zip có đường dẫn lạ: ${name}`);
      if (method !== STORED && method !== DEFLATED) throw new Error(`Không giải nén được ${name}: kiểu nén ${method}`);
      const head = await readAt(file, offset, 30);
      if (head.readUInt32LE(0) !== LOCAL) throw new Error(`File zip bị hỏng ở ${name}`);
      await mkdir(path.dirname(target), { recursive: true });
      let written = 0;
      const start = offset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const counter = new Transform({ transform(chunk, _, done) { written += chunk.length; done(null, chunk); } });
      // end nhỏ hơn start thì createReadStream báo lỗi, nên file rỗng phải ghi riêng.
      if (packed) await pipeline([createReadStream(zipFile, { start, end: start + packed - 1 }), ...(method === DEFLATED ? [createInflateRaw()] : []), counter, createWriteStream(target)]);
      else await (await open(target, 'w')).close();
      if (written !== size) throw new Error(`Giải nén ${name} bị thiếu, file zip có thể bị hỏng`);
      count += 1;
    }
  } finally {
    await file.close();
  }
  return count;
}
