import { existsSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { PLACES } from '../src/game/data/world.js';

/** Thiếu một trong các file này thì không vào được game. */
const REQUIRED = [
  'Game/Client.swf',
  'Game/bins/dll/ClientAppDLL.swf',
  'Game/bins/module/runtime/ModuleManagerModule.swf',
  'version/index.bin',
  'Resource/ui/newshare/CompressXML.swf',
  'Resource/ui/dialog/chuangjian/chuangjian.swf',
  'Resource/ui/dialog/chuangjian/liupaixuanze.swf',
  // Làng và các khu vực của nhiệm vụ (world.js).
  ...new Set(Object.values(PLACES).map(({ res }) => `Resource/map/${res}/${res}.swf`)),
];

export const missingFiles = (gameDir) => REQUIRED.filter((f) => !existsSync(path.join(gameDir, f)));

/** Tìm thư mục cdn_rus trong thư mục người dùng đưa, kể cả khi họ đưa thư mục cha. */
export function findGameFolder(dir, gameRoot) {
  const candidates = [dir, path.join(dir, gameRoot), path.join(dir, 'swf_cache', gameRoot)];
  return candidates.find((c) => existsSync(path.join(c, 'Game')) && existsSync(path.join(c, 'Resource'))) ?? null;
}

/** Bản trong thư mục này được ưu tiên hơn bản lấy từ cache, nên ghi đè. Bỏ qua mã nguồn đã dịch ngược. */
export function copyGameFolder(from, to) {
  const scripts = path.join(from, 'Game/bins/dll/scripts');
  return cp(from, to, { recursive: true, force: true, filter: (src) => src !== scripts });
}
