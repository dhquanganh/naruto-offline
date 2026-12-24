import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

z.config(z.locales.vi());

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const schema = z.object({
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().min(0).max(65535).default(80),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//).default('mongodb://127.0.0.1:27017/naruto_offline'),
  ALLOWED_HOSTS: z
    .string()
    .default('www.narutoinfinity.online,narutoinfinity.online,localhost,127.0.0.1')
    .transform((s) => s.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)),
  SESSION_TTL_HOURS: z.coerce.number().positive().max(24 * 365).default(168),
  COOKIE_SECURE: z.stringbool().default(false),
  GAME_ROOT: z.string().regex(/^[\w-]+$/, 'chỉ là tên một thư mục nằm trong game-files/').default('cdn_rus'),
  GAME_PORT: z.coerce.number().int().min(0).max(65535).default(9010),
  CAPTURE_UNKNOWN: z.stringbool().default(false),
});

export function loadConfig(env = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Cấu hình .env không hợp lệ:\n${lines.join('\n')}`);
  }
  const e = result.data;
  return {
    host: e.HOST,
    port: e.PORT,
    mongodbUri: e.MONGODB_URI,
    allowedHosts: e.ALLOWED_HOSTS,
    sessionTtlMs: e.SESSION_TTL_HOURS * 3600 * 1000,
    cookieSecure: e.COOKIE_SECURE,
    gameRoot: e.GAME_ROOT,
    gamePort: e.GAME_PORT,
    captureUnknown: e.CAPTURE_UNKNOWN,
    gameFilesDir: path.join(ROOT, 'game-files'),
    captureDir: path.join(ROOT, 'captures'),
  };
}

export function loadDotEnv() {
  try {
    process.loadEnvFile(path.join(ROOT, '.env'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}
