import { appendFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const SECRET_KEY = /pass|pwd|token|secret|session|sid|sign|cookie|auth/i;
const KEPT_HEADERS = ['content-type', 'user-agent', 'x-requested-with', 'x-flash-version'];

export function redact(value, key = '') {
  if (SECRET_KEY.test(key)) return '[đã ẩn]';
  if (Array.isArray(value)) return value.map((v) => redact(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  }
  return value;
}

/** Đọc body theo đúng dạng của nó: form, JSON, chữ thường hoặc nhị phân (base64). */
export function describeBody(buffer, contentType = '') {
  if (!buffer?.length) return null;
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    /* không phải chữ */
  }
  if (text === undefined || /[\x00-\x08\x0e-\x1f]/.test(text)) {
    return { type: 'binary', size: buffer.length, base64: buffer.toString('base64') };
  }
  if (contentType.includes('x-www-form-urlencoded')) {
    return { type: 'form', data: redact(Object.fromEntries(new URLSearchParams(text))) };
  }
  try {
    return { type: 'json', data: redact(JSON.parse(text)) };
  } catch {
    return { type: 'text', data: text };
  }
}

export async function saveCapture(dir, entry) {
  const record = { time: new Date().toISOString(), ...entry };
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${record.time.slice(0, 10)}.jsonl`);
  const size = await stat(file).then((s) => s.size, () => 0);
  if (size < MAX_FILE_BYTES) await appendFile(file, `${JSON.stringify(record)}\n`);
}

/**
 * Chốt cuối: ghi lại những gì game gọi mà server chưa có, để biết cần viết tiếp phần nào.
 */
export const captureUnknown = (dir) => [
  express.raw({ type: () => true, limit: '1mb' }),
  async (req, res, next) => {
    await saveCapture(dir, {
      method: req.method,
      path: req.path,
      query: redact({ ...req.query }),
      headers: Object.fromEntries(KEPT_HEADERS.filter((h) => req.get(h)).map((h) => [h, req.get(h)])),
      body: describeBody(req.body, req.get('content-type')),
    });
    next();
  },
];
