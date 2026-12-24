import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig, loadDotEnv } from '../src/config/env.js';

/** Đọc cấu hình; lần đầu chạy thì tạo .env từ mẫu. */
export function prepareConfig() {
  const envFile = path.join(ROOT, '.env');
  if (!existsSync(envFile)) copyFileSync(path.join(ROOT, '.env.example'), envFile);
  loadDotEnv();
  return loadConfig();
}

/** Server đã chạy ở cửa sổ khác chưa. */
export async function alreadyRunning({ port }) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1500) });
    return (await res.json()).ok === true;
  } catch {
    return false;
  }
}
