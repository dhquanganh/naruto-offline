/*
 * Chạy server bên trong client đóng gói, do client/server-process.js mở. Hai bên nói chuyện bằng từng dòng chữ:
 *   ra stdout:  READY {"port":...}   server đã chạy
 *               ADMIN <địa chỉ>      trả lời lệnh admin
 *               ERROR <lời báo>      có lỗi; trước READY nghĩa là không chạy được
 *   vào stdin:  admin                xin địa chỉ vào thẳng trang quản lý
 * Client đóng stdin, hoặc bị tắt ngang, thì server lưu dữ liệu rồi tự thoát.
 */
import { createInterface } from 'node:readline';
import { loadConfig } from '../src/config/env.js';
import { StartError, startServer, stopOnExit } from '../src/start-server.js';
import { adminLink } from './admin-link.js';

const say = (word, text) => process.stdout.write(`${word} ${String(text).replace(/\s*\n\s*/g, ' ')}\n`);
const explain = (err) => (err instanceof StartError || err.isConfigError ? err.message : `Lỗi lạ: ${err.message}`);

async function answer(command, port) {
  if (command !== 'admin') return;
  try {
    say('ADMIN', await adminLink(port));
  } catch (err) {
    console.error(err);
    say('ERROR', explain(err));
  }
}

try {
  const { port, hasGame, stop } = await startServer(loadConfig());
  if (!hasGame) {
    await stop();
    throw new StartError('Thư mục server/game-files thiếu file game. Hãy đóng gói lại client.');
  }
  stopOnExit(stop);
  createInterface({ input: process.stdin }).on('line', (line) => answer(line.trim(), port)).on('close', () => stop().then(() => process.exit(0)));
  say('READY', JSON.stringify({ port }));
} catch (err) {
  console.error(err);
  say('ERROR', explain(err));
  process.exitCode = 1;
  process.stdin.destroy();
}
