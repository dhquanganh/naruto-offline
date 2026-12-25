import { GUILD_HALL } from './data/guilds.js';
import { cellCenter } from './data/maps.js';
import { TOWN } from './data/world.js';
import * as msg from './messages.js';

const FIRST_UID = 100_000; // số nhỏ hơn dành cho chính người chơi, NPC và quái
const STEP_MS = 2500;
const WALK_CHANCE = 0.35;
const WALK_MOST = 5; // số ô mỗi lần dạo
const HOME_RANGE = 14; // các bot quanh quẩn gần chỗ vào làng
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Những người đứng chung một nơi thì nhìn thấy nhau: làng, tổng đàn của cùng một bang, bản đồ boss thế giới. Các nơi khác mỗi người một bản riêng.
 * strollers: số bot đi dạo trong làng cho đỡ vắng.
 */
export class Crowd {
  #people = new Map(); // phiên -> { uid, room }
  #strollers = null;
  #timer = null;
  #serial = FIRST_UID;

  constructor(game, { random = Math.random, strollers = 6 } = {}) {
    Object.assign(this, { game, random, count: strollers });
  }

  #roomOf({ place, guild }) {
    if (place?.key === TOWN || place?.event) return place.key;
    if (place?.key === GUILD_HALL) return `${GUILD_HALL}:${guild?.mine?.id}`;
    return null;
  }

  // ---- Ai đang ở cùng nơi ----

  roomOf = (session) => this.#people.get(session)?.room ?? null;
  #near = (session) => [...this.#people].filter(([other, { room }]) => other !== session && room === this.roomOf(session));
  #bots = (room) => (room === TOWN ? this.#town : []);

  /** Người mang mã uid đang ở cùng nơi: { session } là người thật, { bot } là bot; null nếu không có. */
  find(session, uid) {
    const person = this.#near(session).find(([, p]) => p.uid === uid)?.[0];
    if (person) return { session: person };
    const stroller = this.#bots(this.roomOf(session)).find((s) => s.uid === uid);
    return stroller ? { bot: stroller.bot } : null;
  }

  #appear = (session, { uid }) => msg.playerAppear(uid, { ...session.appearance, name: session.character.name, level: session.character.level, busy: Boolean(session.battle) }, session.position);

  enter(session) {
    this.leave(session);
    const room = this.#roomOf(session);
    if (!room || !session.character?.id) return;
    const me = { uid: (this.#serial += 1), room };
    this.#people.set(session, me);
    for (const [other] of this.#near(session)) if (!other.alone) other.send(this.#appear(session, me));
    this.#show(session);
    this.#schedule();
  }

  /** Cho một người thấy mọi người quanh mình. */
  #show(session) {
    if (session.alone) return;
    for (const [other, person] of this.#near(session)) session.send(this.#appear(other, person));
    for (const { uid, bot, at } of this.#bots(this.roomOf(session))) session.send(msg.playerAppear(uid, bot, cellCenter(...at)));
  }

  /** Đổi bản đồ mà không báo thì client để nguyên người của bản đồ cũ. */
  leave(session) {
    const me = this.#people.get(session);
    if (!me) return;
    const near = this.#near(session);
    for (const [other, { uid }] of near) {
      session.send(msg.playerDisappear(uid));
      other.send(msg.playerDisappear(me.uid));
    }
    for (const { uid } of this.#bots(me.room)) session.send(msg.playerDisappear(uid));
    this.#people.delete(session);
    this.#schedule();
  }

  #tell(session, packetOf) {
    const me = this.#people.get(session);
    if (me) for (const [other] of this.#near(session)) if (!other.alone) other.send(packetOf(me.uid));
  }

  moved = (session) => this.#tell(session, (uid) => msg.playerMove(uid, session.position));
  jumped = (session) => this.#tell(session, (uid) => msg.adjustPlayer(uid, session.position));
  /** Đổi hình, lên cấp, vào hay rời trận đấu. */
  changed = (session) => this.#tell(session, (uid) => msg.playerChanged(uid, { ...session.appearance, name: session.character.name, level: session.character.level, busy: Boolean(session.battle) }, session.position));

  /** Nút ẩn người chơi khác: client tự xóa hình lúc ẩn, còn lúc hiện lại thì phải gửi lại từ đầu. */
  hide(session, alone) {
    if (session.alone === alone) return;
    session.alone = alone;
    this.#show(session);
  }

  // ---- Bot đi dạo ----

  /** Dựng khi có người vào làng lần đầu. */
  get #town() {
    if (this.#strollers) return this.#strollers;
    const { map, spawn } = this.game.places.get(TOWN);
    const near = [...map.connected(map.nearest(spawn))].map((cell) => cell.split(',').map(Number)).filter(([x, y]) => Math.hypot(x - spawn[0], y - spawn[1]) <= HOME_RANGE);
    const pick = (list) => list[Math.floor(this.random() * list.length)];
    const ranks = new Set();
    while (ranks.size < this.count) ranks.add(1 + Math.floor(this.random() * this.game.arenaBots.size));
    this.#strollers = [...ranks].map((rank) => {
      const { name, level, appr } = this.game.arenaBots.get(rank);
      return { uid: (this.#serial += 1), at: pick(near), bot: { rank, name, level, appr } };
    });
    return this.#strollers;
  }

  #schedule() {
    const watched = this.count > 0 && [...this.#people.values()].some(({ room }) => room === TOWN);
    if (watched && !this.#timer) this.#timer = setInterval(() => this.stroll(), STEP_MS).unref();
    if (!watched) this.stop();
  }

  stop() {
    clearInterval(this.#timer);
    this.#timer = null;
  }

  stroll() {
    const { map } = this.game.places.get(TOWN);
    const watchers = [...this.#people].filter(([session, { room }]) => room === TOWN && !session.alone).map(([session]) => session);
    for (const stroller of this.#town) {
      if (this.random() >= WALK_CHANCE) continue;
      const [dx, dy] = SIDES[Math.floor(this.random() * SIDES.length)];
      const steps = 1 + Math.floor(this.random() * WALK_MOST);
      let [x, y] = stroller.at;
      const free = (cx, cy) => { const at = cellCenter(cx, cy); return map.canStand(at.x, at.y); };
      for (let i = 0; i < steps && free(x + dx, y + dy); i += 1) [x, y] = [x + dx, y + dy];
      if (x === stroller.at[0] && y === stroller.at[1]) continue;
      stroller.at = [x, y];
      for (const session of watchers) session.send(msg.playerMove(stroller.uid, cellCenter(x, y)));
    }
  }
}
