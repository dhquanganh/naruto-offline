import { encodeArtAck, encodeResult, encodeSkillAck } from './battle/encode.js';
import { packetsFor } from './battle/recording.js';
import { S2C } from './commands.js';
import { award } from './messages.js';

const RESULT_FROM_END = 12; // kết quả nằm ở số nguyên thứ ba tính từ cuối gói, xem writeResult trong encode.js

/**
 * Phát lại một trận đã ghi ngay trong game, bằng đúng màn hình trận đấu. Client cứ diễn xong một lượt thì xin lượt kế như lúc đánh thật, nên lớp này đứng vào
 * chỗ của một trận đấu tập (session.duel) và chỉ đưa lần lượt từng gói. Không ai được thưởng hay mất gì.
 */
class Replay {
  constructor(session, packets) {
    Object.assign(this, { packets, at: 0 });
    Object.assign(session, { battle: { result: null }, duel: this });
    session.send([S2C.BATTLE_DATA, packets[0]]);
  }

  loaded() {}

  next(session) {
    this.at += 1;
    const packet = this.packets[this.at];
    if (this.at === this.packets.length - 1) this.#end(session, packet);
    else session.send([S2C.BATTLE_DATA, packet]);
  }

  /** Không có gói phần thưởng thì client kẹt ở màn hình K.O. */
  #end(session, packet) {
    session.send(award({}, [], session.game.itemMsg));
    session.send([S2C.BATTLE_DATA, packet]);
    this.leave(session);
  }

  /** Bấm Bỏ qua: tới thẳng kết quả. */
  skip(session) {
    const last = this.packets.at(-1);
    this.#end(session, encodeResult(last.readInt32LE(last.length - RESULT_FROM_END)));
  }

  leave(session) { Object.assign(session, { battle: null, duel: null }); }

  // Chỉ xem nên các nút chiêu không có tác dụng.
  useSkill(session) { session.send([S2C.BATTLE_DATA, encodeSkillAck(null)]); }
  useArt(session) { session.send([S2C.BATTLE_DATA, encodeArtAck(null)]); }
  setAuto() {}
}

/** Mở một bản ghi cho người chơi này xem. Trả về lý do nếu lúc này không xem được. */
export function watch(session, id) {
  if (!session?.position) return 'Hãy vào game trước rồi bấm xem lại.';
  if (session.battle || session.story?.drama || session.duels?.asked || session.duels?.asking) return 'Bạn đang bận, xong việc rồi hãy xem lại.';
  const packets = packetsFor(id, session.character.id);
  if (!packets) return 'Trận này không có bản ghi, hoặc đã cũ nên bị xóa.';
  void new Replay(session, packets);
  return null;
}
