import { GUILD_HALL } from './data/guilds.js';
import { TOWN } from './data/world.js';
import * as msg from './messages.js';

const FIRST_UID = 100_000; // số nhỏ hơn dành cho chính người chơi, NPC và quái

/**
 * Những người đứng chung một nơi thì nhìn thấy nhau: làng, tổng đàn của cùng một bang, bản đồ boss thế giới. Các nơi khác mỗi người một bản riêng.
 */
export class Crowd {
  #people = new Map(); // phiên -> { uid, room }
  #serial = FIRST_UID;

  #roomOf({ place, guild }) {
    if (place?.key === TOWN || place?.event) return place.key;
    if (place?.key === GUILD_HALL) return `${GUILD_HALL}:${guild?.mine?.id}`;
    return null;
  }

  // ---- Ai đang ở cùng nơi ----

  roomOf = (session) => this.#people.get(session)?.room ?? null;
  #near = (session) => [...this.#people].filter(([other, { room }]) => other !== session && room === this.roomOf(session));

  /** Phiên của người mang mã uid đang ở cùng nơi, null nếu không có. */
  find = (session, uid) => this.#near(session).find(([, p]) => p.uid === uid)?.[0] ?? null;

  #appear = (session, { uid }) => msg.playerAppear(uid, { ...session.appearance, name: session.character.name, level: session.character.level, busy: Boolean(session.battle) }, session.position);

  enter(session) {
    this.leave(session);
    const room = this.#roomOf(session);
    if (!room || !session.character?.id) return;
    const me = { uid: (this.#serial += 1), room };
    this.#people.set(session, me);
    for (const [other] of this.#near(session)) if (!other.alone) other.send(this.#appear(session, me));
    this.#show(session);
  }

  /** Cho một người thấy mọi người quanh mình. */
  #show(session) {
    if (session.alone) return;
    for (const [other, person] of this.#near(session)) session.send(this.#appear(other, person));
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
    this.#people.delete(session);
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
}
