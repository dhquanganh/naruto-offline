import net from 'node:net';
import path from 'node:path';
import { FrameReader, encodeFrame } from './codec.js';
import { S2C } from './commands.js';
import { loadMap } from './data/maps.js';
import { loadGameData } from './data/tables.js';
import { MAPS } from './data/world.js';
import { PlayerSession } from './player-session.js';
import { TicketStore } from './tickets.js';

const POLICY_REQUEST = Buffer.from('<policy-file-request/>\0');
const LOGIN_TIMEOUT_MS = 30_000;
const KICK_OTHER_LOGIN = 1;

/** Flash Player hỏi file này trên chính cổng game trước khi cho mở socket. */
const policyFile = (hosts, port) =>
  `<?xml version="1.0"?><cross-domain-policy>${hosts
    .map((h) => `<allow-access-from domain="${h}" to-ports="${port}" secure="false"/>`)
    .join('')}</cross-domain-policy>\0`;

export class GameServer {
  #sessions = new Map();
  #sockets = new Set();

  constructor({ data, maps, allowedHosts, onUnknown = () => {} }) {
    this.data = data;
    this.maps = maps;
    this.allowedHosts = allowedHosts;
    this.onUnknown = onUnknown;
    this.tickets = new TicketStore();
    this.startedAt = Date.now();
    this.server = net.createServer((socket) => this.#accept(socket));
  }

  static async load({ resourceDir, ...options }) {
    const [data, ...maps] = await Promise.all([
      loadGameData(resourceDir),
      ...Object.entries(MAPS).map(async ([id, world]) => [Number(id), { id: Number(id), ...world, map: await loadMap(resourceDir, world.res) }]),
    ]);
    return new GameServer({ data, maps: new Map(maps), ...options });
  }

  listen(port, host) {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, host, () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        resolve(this.port);
      });
    });
  }

  async close() {
    const closed = new Promise((resolve) => this.server.close(resolve));
    for (const s of this.#sockets) s.destroy();
    await closed;
    // Chờ các phiên lưu xong vị trí nhân vật.
    await Promise.all([...this.#closing]);
  }

  #closing = new Set();

  /** Một tài khoản chỉ chơi ở một nơi: nơi mới đẩy nơi cũ ra. */
  replaceSession(session) {
    const old = this.#sessions.get(session.userId);
    this.#sessions.set(session.userId, session);
    if (old) {
      old.send([S2C.KICK, { why: KICK_OTHER_LOGIN }]);
      old.close();
    }
  }

  #accept(socket) {
    this.#sockets.add(socket);
    socket.setNoDelay(true);
    const reader = new FrameReader();
    const session = new PlayerSession({
      game: this,
      send: (cmd, payload) => socket.writable && socket.write(encodeFrame(cmd, payload)),
      close: () => socket.end(),
    });
    const loginTimer = setTimeout(() => session.userId || socket.destroy(), LOGIN_TIMEOUT_MS);
    let queue = Promise.resolve();
    let first = true;

    socket.on('data', (chunk) => {
      if (first && chunk.subarray(0, POLICY_REQUEST.length).equals(POLICY_REQUEST)) {
        socket.end(policyFile(this.allowedHosts, this.port));
        return;
      }
      first = false;
      // Xử lý lần lượt: gói sau chờ gói trước ghi database xong.
      try {
        for (const frame of reader.push(chunk)) queue = queue.then(() => this.#dispatch(session, frame, socket));
      } catch (err) {
        console.warn(`Ngắt kết nối game: ${err.message}`);
        socket.destroy();
      }
    });
    socket.on('error', () => {}); // 'close' luôn theo sau
    socket.on('close', () => {
      clearTimeout(loginTimer);
      this.#sockets.delete(socket);
      if (this.#sessions.get(session.userId) === session) this.#sessions.delete(session.userId);
      const done = queue.then(() => session.dispose()).catch((err) => console.error('Lỗi khi lưu nhân vật', err));
      this.#closing.add(done);
      done.finally(() => this.#closing.delete(done));
    });
  }

  async #dispatch(session, { cmd, body }, socket) {
    if (socket.destroyed) return;
    try {
      const data = body.length ? JSON.parse(body.toString('utf8')) : {};
      if (!(await session.handle(cmd, data ?? {}))) this.onUnknown({ cmd, data });
    } catch (err) {
      console.error(`Lỗi khi xử lý gói ${cmd}:`, err);
      socket.destroy();
    }
  }
}

export const resourceDirOf = (config) => path.join(config.gameFilesDir, config.gameRoot, 'Resource');
