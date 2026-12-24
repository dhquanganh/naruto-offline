import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { loadConfig } from '../src/config/env.js';

process.env.NODE_ENV = 'test';
export const PASSWORD = 'mat-khau-dai-1';

/** Chạy app thật trên cổng ngẫu nhiên, với database riêng bị xóa khi xong. */
export async function startTestServer() {
  const base = process.env.TEST_MONGODB_SERVER ?? 'mongodb://127.0.0.1:27017';
  await connectDb(`${base}/naruto_offline_test_${process.pid}`);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-test-'));
  const servers = [];

  // Mỗi lần gọi tạo một app mới, tức là bộ đếm giới hạn tốc độ cũng mới.
  async function start(overrides = {}, game = null) {
    const config = { ...loadConfig({}), captureUnknown: true, gameFilesDir: dir, captureDir: path.join(dir, 'captures'), ...overrides };
    const server = await new Promise((resolve, reject) => {
      const s = createApp(config, game).listen(0, '127.0.0.1', (err) => (err ? reject(err) : resolve(s)));
    });
    servers.push(server);
    const url = `http://127.0.0.1:${server.address().port}`;

    async function api(method, route, { body, token, headers } = {}) {
      const res = await fetch(`${url}/api/v1${route}`, {
        method,
        headers: {
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(token && { authorization: `Bearer ${token}` }),
          ...headers,
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
    }
    const form = (route, fields, headers = {}) =>
      fetch(url + route, { method: 'POST', redirect: 'manual', headers: { origin: url, ...headers }, body: new URLSearchParams(fields) });
    const signUp = async (username) => (await api('POST', '/auth/register', { body: { username, password: PASSWORD } })).body;

    return { url, dir, api, form, signUp };
  }

  async function stop() {
    for (const s of servers) {
      s.closeAllConnections();
      await new Promise((resolve) => s.close(resolve));
    }
    await mongoose.connection.dropDatabase();
    await disconnectDb();
    await rm(dir, { recursive: true, force: true });
  }

  return { start, stop };
}
