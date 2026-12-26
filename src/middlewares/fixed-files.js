import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fixMainInterface } from '../game/art/interface.js';

const MAIN_INTERFACE = /^\/[\w-]+\/Resource\/ui\/dialog\/MainUi\/mainui\.swf$/;

/** File game có lỗi vốn sẵn thì gửi bản đã sửa, file trong game-files/ giữ nguyên. Đứng trước phần file tĩnh. */
export function fixedFiles(gameFilesDir) {
  let last = {};
  return async (req, res, next) => {
    if (req.method !== 'GET' || !MAIN_INTERFACE.test(req.path)) return next();
    const file = path.join(gameFilesDir, req.path);
    const { mtimeMs } = await stat(file).catch(() => ({}));
    if (!mtimeMs) return next();
    if (last.file !== file || last.mtimeMs !== mtimeMs) {
      try {
        last = { file, mtimeMs, body: fixMainInterface(await readFile(file)) };
      } catch {
        return next(); // file lạ thì gửi nguyên bản
      }
    }
    return res.set('Cache-Control', 'no-store').type('swf').send(last.body);
  };
}
