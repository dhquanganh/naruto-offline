import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config/env.js';

/*
 * Launcher gốc không bị sửa file nào. Trước đây play.bat thêm một dòng vào file hosts của Windows để launcher vào server trên máy này;
 * giờ đã có client riêng nên gỡ dòng đó, launcher gốc trở lại đúng như lúc mới cài.
 */
const HOSTS = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts');
const OUR_LINE = /^[ \t]*127\.0\.0\.1(?:[ \t]+(?:www\.)?narutoinfinity\.online)+[ \t]*\r?$/m;

/** File hosts còn trỏ launcher gốc về máy này không. */
export function pointsHere(file = HOSTS) {
  try {
    return OUR_LINE.test(readFileSync(file, 'latin1'));
  } catch {
    return false;
  }
}

/** Không gỡ được thì vẫn chơi bình thường, chỉ có launcher gốc là chưa vào được server thật. */
export function restoreLauncher() {
  if (process.platform !== 'win32' || !pointsHere()) return;
  console.log('\nTrả launcher gốc về như ban đầu: gỡ dòng mà play.bat bản cũ đã thêm vào file hosts.\nWindows sẽ hỏi quyền quản trị, hãy chọn Yes.');
  const script = path.join(ROOT, 'scripts', 'remove-hosts.ps1').replaceAll("'", "''");
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${script}"'`], { stdio: 'ignore' });
  if (pointsHere()) console.log(`Chưa gỡ được. Lần sau chạy play.bat sẽ hỏi lại, hoặc bạn tự xóa dòng có "narutoinfinity.online" trong:\n  ${HOSTS}`);
  else console.log('Xong. Từ giờ launcher gốc vào lại server thật.');
}
