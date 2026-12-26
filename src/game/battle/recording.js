import { deflateSync, inflateSync } from 'node:zlib';
import * as replayModel from '../../models/replay.model.js';
import { BinaryWriter } from '../codec.js';
import { encodeStart, encodeTurn } from './encode.js';

/*
 * Ghi lại một trận thành đúng những gói tin mà client nhận khi trận diễn ra, để phát lại nguyên vẹn dù sau này đội hình đã đổi.
 * Client nhận ra bên của mình theo mã nhân vật, nên trong bản ghi hai bên mang mã giả; lúc phát mới thay bằng mã của người xem.
 */
const [RED, BLUE] = ['<bên đỏ của bản ghi>', '<bên xanh của bản ghi>'];
const LENGTH = 4;

const pack = (packets) => deflateSync(Buffer.concat(packets.flatMap((p) => {
  const size = Buffer.alloc(LENGTH);
  size.writeUInt32LE(p.length);
  return [size, p];
})));
function unpack(data) {
  const all = inflateSync(data);
  const packets = [];
  for (let at = 0; at < all.length;) {
    const end = at + LENGTH + all.readUInt32LE(at);
    packets.push(all.subarray(at + LENGTH, end));
    at = end;
  }
  return packets;
}

/** Thay mọi chỗ ghi chữ from bằng chữ to, kể cả độ dài ghi đứng trước nó. */
function replaced(packet, from, to) {
  const [old, next] = [from, to].map((text) => new BinaryWriter().str(text).end());
  const parts = [];
  let start = 0;
  for (let at = packet.indexOf(old); at >= 0; at = packet.indexOf(old, start)) {
    parts.push(packet.subarray(start, at), next);
    start = at + old.length;
  }
  return Buffer.concat([...parts, packet.subarray(start)]);
}

/** Bản ghi của một trận đang đánh. red, blue: chủ hai đội, xem playerOf trong rivals.js. */
export class Recording {
  constructor(battle, { red, blue, effects, background }) {
    Object.assign(this, { battle, red, blue });
    this.packets = [encodeStart(battle, { player: { ...red, guid: RED }, rival: { ...blue, guid: BLUE }, effects, background })];
  }

  /** Gọi sau mỗi lượt. attacker: người ra đòn trong lượt đó. */
  add(turn, attacker) {
    this.packets.push(encodeTurn(this.battle, turn, attacker, true, true, false));
  }

  /** Máy cầm hai bên đánh nốt trận. */
  playOut() {
    const { battle } = this;
    battle.letMachinePlay();
    while (battle.result === null) {
      const attacker = battle.redActs ? battle.red : battle.blue;
      this.add(battle.nextTurn(), attacker);
    }
    return this;
  }

  /** Cất vào database, trả về mã để xem lại. */
  save(owner, madeAt) {
    return replayModel.save({ owner, madeAt, red: this.red.guid, blue: this.blue.guid, packets: pack(this.packets) });
  }
}

/** Các gói tin để phát lại cho một người xem, null nếu không còn bản ghi. Người xem là một bên trong trận thì vẫn đứng ở bên đó. */
export function packetsFor(id, viewer) {
  const row = replayModel.find(id);
  if (!row) return null;
  const [start, ...rest] = unpack(row.packets);
  const red = row.blue === viewer ? row.red : viewer; // người ngoài thì đứng xem ở bên đỏ
  return [replaced(replaced(start, RED, red), BLUE, row.blue), ...rest];
}
