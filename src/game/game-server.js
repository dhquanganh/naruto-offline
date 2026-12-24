import net from 'node:net';
import path from 'node:path';
import { FrameReader, encodeFrame } from './codec.js';
import { S2C } from './commands.js';
import { loadMap } from './data/maps.js';
import { ArtLibrary } from './data/art.js';
import { loadGameData } from './data/tables.js';
import { PLACES } from './data/world.js';
import { strengthen } from './formulas.js';
import { createItemWriter } from './item-messages.js';
import { Recruitable } from './recruitable.js';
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
  #connections = new Map();

  constructor({ data, art, places, allowedHosts, onUnknown = () => {} }) {
    this.data = data;
    this.art = art;
    this.recruitable = new Recruitable(data, art);
    this.itemMsg = createItemWriter(data);
    this.places = places;
    this.allowedHosts = allowedHosts;
    this.onUnknown = onUnknown;
    this.tickets = new TicketStore();
    this.startedAt = Date.now();
    this.server = net.createServer((socket) => this.#accept(socket));
  }

  static async load({ resourceDir, ...options }) {
    const data = await loadGameData(resourceDir);
    const withData = (m) => {
      const monster = data.monsters.get(m.monsterId);
      if (!monster) throw new Error(`Bảng dữ liệu không có quái ${m.monsterId}`);
      return { ...m, data: strengthen(monster, m.power ?? 1) };
    };
    const places = await Promise.all(
      Object.entries(PLACES).map(async ([key, place]) => {
        const map = await loadMap(resourceDir, place.res);
        return [key, { ...place, key, map, boss: place.boss && withData(place.boss) }];
      }),
    );
    return new GameServer({ data, art: new ArtLibrary(resourceDir), places: new Map(places), ...options });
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

  /** Dừng server. Vị trí của người đang chơi được lưu ngay, trước khi database đóng. */
  async close() {
    const closed = new Promise((resolve) => this.server.close(resolve));
    for (const [socket, session] of this.#connections) {
      session.dispose();
      socket.destroy();
    }
    await closed;
  }

  /** Một tài khoản chỉ chơi ở một nơi: nơi mới đẩy nơi cũ ra. */
  replaceSession(session) {
    const old = this.#sessions.get(session.userId);
    this.#sessions.set(session.userId, session);
    if (old) {
      old.dispose();
      old.send([S2C.KICK, { why: KICK_OTHER_LOGIN }]);
      old.close();
    }
  }

  #accept(socket) {
    socket.setNoDelay(true);
    const reader = new FrameReader();
    const session = new PlayerSession({
      game: this,
      send: (cmd, payload) => socket.writable && socket.write(encodeFrame(cmd, payload)),
      close: () => socket.end(),
    });
    this.#connections.set(socket, session);
    const loginTimer = setTimeout(() => session.userId || socket.destroy(), LOGIN_TIMEOUT_MS);
    let first = true;

    socket.on('data', (chunk) => {
      if (first && chunk.subarray(0, POLICY_REQUEST.length).equals(POLICY_REQUEST)) {
        socket.end(policyFile(this.allowedHosts, this.port));
        return;
      }
      first = false;
      try {
        for (const frame of reader.push(chunk)) this.#dispatch(session, frame);
      } catch (err) {
        console.error('Ngắt kết nối game:', err);
        socket.destroy();
      }
    });
    socket.on('error', () => {}); // 'close' luôn theo sau
    socket.on('close', () => {
      clearTimeout(loginTimer);
      this.#connections.delete(socket);
      if (this.#sessions.get(session.userId) === session) this.#sessions.delete(session.userId);
      session.dispose();
    });
  }

  #dispatch(session, { cmd, body }) {
    const data = body.length ? JSON.parse(body.toString('utf8')) : {};
    if (!session.handle(cmd, data ?? {})) this.onUnknown({ cmd, data });
  }
}

export const resourceDirOf = (config) => path.join(config.gameFilesDir, config.gameRoot, 'Resource');
