import { deflateSync } from 'node:zlib';

/*
 * Khung gói tin của client (số nguyên little-endian):
 *   client -> server: int16 mã, int16 độ dài (tính cả 4 byte đầu), nội dung
 *   server -> client: int16 mã, int16 độ dài (tính cả 5 byte đầu), int8 nén, nội dung
 */
const CLIENT_HEADER = 4;
const SERVER_HEADER = 5;
const MAX_LENGTH = 0x7fff; // client đọc độ dài bằng số có dấu
const COMPRESS_FROM = 512;

export function encodeFrame(cmd, payload = {}) {
  let body = Buffer.isBuffer(payload) ? payload : Buffer.from(JSON.stringify(payload));
  const compress = body.length >= COMPRESS_FROM;
  if (compress) body = deflateSync(body);
  const length = body.length + SERVER_HEADER;
  if (length > MAX_LENGTH) throw new Error(`Gói ${cmd} quá lớn: ${length} byte`);
  const head = Buffer.alloc(SERVER_HEADER);
  head.writeInt16LE(cmd, 0);
  head.writeInt16LE(length, 2);
  head.writeInt8(compress ? 1 : 0, 4);
  return Buffer.concat([head, body]);
}

/** Ghép các mẩu TCP thành từng gói hoàn chỉnh. */
export class FrameReader {
  #pending = Buffer.alloc(0);

  push(chunk) {
    let data = this.#pending.length ? Buffer.concat([this.#pending, chunk]) : chunk;
    const frames = [];
    while (data.length >= CLIENT_HEADER) {
      const length = data.readInt16LE(2);
      if (length < CLIENT_HEADER) throw new Error(`Độ dài gói không hợp lệ: ${length}`);
      if (data.length < length) break;
      frames.push({ cmd: data.readInt16LE(0), body: data.subarray(CLIENT_HEADER, length) });
      data = data.subarray(length);
    }
    this.#pending = Buffer.from(data);
    return frames;
  }
}

/** Client giữ mọi số nguyên bằng 32 bit. */
export const INT_MAX = 2 ** 31 - 1;
/** Máu nhiều hơn mức đó thì gửi máu đã chia cho 10, 100...: trả về số phải chia. */
export function hpUnit(maxHp) {
  let unit = 1;
  while (maxHp / unit > INT_MAX) unit *= 10;
  return unit;
}

/** Ghi dữ liệu nhị phân theo đúng kiểu mà client đọc. */
export class BinaryWriter {
  #parts = [];

  #fixed(size, write) {
    const b = Buffer.alloc(size);
    write(b);
    this.#parts.push(b);
    return this;
  }

  /** Số quá lớn thì gửi số lớn nhất mà client đọc được. */
  int(v) { return this.#fixed(4, (b) => b.writeInt32LE(Math.max(-INT_MAX, Math.min(INT_MAX, Math.trunc(v))))); }
  ushort(v) { return this.#fixed(2, (b) => b.writeUInt16LE(v)); }
  byte(v) { return this.#fixed(1, (b) => b.writeInt8(v)); }
  bool(v) { return this.byte(v ? 1 : 0); }
  float(v) { return this.#fixed(4, (b) => b.writeFloatLE(v)); }

  str(v) {
    const b = Buffer.from(String(v));
    this.int(b.length);
    this.#parts.push(b);
    return this;
  }

  ints(...values) {
    for (const v of values) this.int(v);
    return this;
  }

  /** Số phần tử, rồi từng phần tử. */
  list(items, write) {
    this.int(items.length);
    for (const item of items) write(this, item);
    return this;
  }

  end() { return Buffer.concat(this.#parts); }
}
