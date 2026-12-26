import { GUILD_HALL } from './data/guilds.js';
import { TOWN } from './data/world.js';
import * as msg from './messages.js';

const FIRST_UID = 100_000; // số nhỏ hơn dành cho chính người chơi, NPC và quái
/** Đang đi thì client báo chỗ đứng mỗi nửa giây; im lặng lâu hơn thế là đã dừng. */
const STOPPED_MS = 700;
/** Bảng thông tin của client có hai hàng bùa, 0 và 1. Ở hàng khác thì bùa không có icon. */
const NOWHERE = 2;

/**
 * Những người đứng chung một nơi thì nhìn thấy nhau: làng, tổng đàn của cùng một bang, bản đồ boss thế giới. Các nơi khác mỗi người một bản riêng.
 */
export class Crowd {
  #people = new Map(); // phiên -> { uid, room, goal: nơi người khác đang thấy mình đi tới, timer }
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

  /**
   * Một người dưới mắt người xem. Client của người xem chưa có tên của một buff vừa tạo thì bảng thông tin sẽ ghi "null", nên giấu nó khỏi bảng cho tới khi họ
   * vào lại game; hình trên đầu vẫn hiện.
   */
  #seenBy(viewer, session) {
    const { boosts, ...look } = session.appearance;
    const named = (id) => session.game.buffs.isNamedFor(viewer.userId, id);
    return {
      ...look, name: session.character.name, level: session.character.level, busy: Boolean(session.battle),
      boosts: boosts.map((row) => (named(row.boost.id) ? row : { ...row, boost: { ...row.boost, location: NOWHERE } })),
    };
  }
  #appear = (viewer, session, { uid }) => msg.playerAppear(uid, this.#seenBy(viewer, session), session.position);

  enter(session) {
    this.leave(session);
    const room = this.#roomOf(session);
    if (!room || !session.character?.id) return;
    const me = { uid: (this.#serial += 1), room };
    this.#people.set(session, me);
    for (const [other] of this.#near(session)) if (!other.alone) other.send(this.#appear(other, session, me));
    this.#show(session);
  }

  /** Cho một người thấy mọi người quanh mình. */
  #show(session) {
    if (session.alone) return;
    for (const [other, person] of this.#near(session)) session.send(this.#appear(session, other, person));
  }

  /** Đổi bản đồ mà không báo thì client để nguyên người của bản đồ cũ. */
  leave(session) {
    const me = this.#people.get(session);
    if (!me) return;
    clearTimeout(me.timer);
    const near = this.#near(session);
    for (const [other, { uid }] of near) {
      session.send(msg.playerDisappear(uid));
      other.send(msg.playerDisappear(me.uid));
    }
    this.#people.delete(session);
  }

  #tell(session, packetOf) {
    const me = this.#people.get(session);
    if (me) for (const [other] of this.#near(session)) if (!other.alone) other.send(packetOf(me.uid, other));
  }

  /** Đang bước sang ô bên cạnh: người khác cho mình đi tới đúng ô đó. */
  walks(session) {
    const me = this.#people.get(session);
    if (!me) return;
    clearTimeout(me.timer);
    me.goal = session.position;
    this.#tell(session, (uid) => msg.playerMove(uid, session.position));
  }

  /**
   * Client báo chỗ đang đứng, cả giữa đường lẫn lúc dừng. Giữa đường mà báo lại cho người khác thì họ thấy mình giật lùi, nên chỉ báo khi đã dừng hẳn ở chỗ
   * khác với nơi họ đang thấy mình đi tới.
   */
  stands(session) {
    const me = this.#people.get(session);
    if (!me) return;
    clearTimeout(me.timer);
    me.timer = setTimeout(() => {
      const { x, y } = session.position ?? {};
      if (this.#people.get(session) === me && x !== undefined && (me.goal?.x !== x || me.goal?.y !== y)) this.walks(session);
    }, STOPPED_MS);
    me.timer.unref();
  }

  jumped = (session) => this.#tell(session, (uid) => msg.adjustPlayer(uid, session.position));
  /** Đổi hình, lên cấp, vào hay rời trận đấu. */
  changed = (session) => this.#tell(session, (uid, viewer) => msg.playerChanged(uid, this.#seenBy(viewer, session), session.position));

  /** Nút ẩn người chơi khác: client tự xóa hình lúc ẩn, còn lúc hiện lại thì phải gửi lại từ đầu. */
  hide(session, alone) {
    if (session.alone === alone) return;
    session.alone = alone;
    this.#show(session);
  }
}
