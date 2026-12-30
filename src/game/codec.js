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
  #buffer = Buffer.allocUnsafe(256);
  #size = 0;

  /** Chừa chỗ cho chừng này byte, trả về vị trí bắt đầu ghi. Hết chỗ thì đổi sang vùng nhớ gấp đôi. */
  #take(bytes) {
    const at = this.#size;
    this.#size += bytes;
    if (this.#size > this.#buffer.length) {
      const bigger = Buffer.allocUnsafe(Math.max(this.#size, this.#buffer.length * 2));
      this.#buffer.copy(bigger, 0, 0, at);
      this.#buffer = bigger;
    }
    return at;
  }

  /** Số quá lớn thì gửi số lớn nhất mà client đọc được. */
  int(v) {
    const at = this.#take(4);
    this.#buffer.writeInt32LE(Math.max(-INT_MAX, Math.min(INT_MAX, Math.trunc(v))), at);
    return this;
  }
  ushort(v) {
    const at = this.#take(2);
    this.#buffer.writeUInt16LE(v, at);
    return this;
  }
  byte(v) {
    const at = this.#take(1);
    this.#buffer.writeInt8(v, at);
    return this;
  }
  bool(v) { return this.byte(v ? 1 : 0); }
  float(v) {
    const at = this.#take(4);
    this.#buffer.writeFloatLE(v, at);
    return this;
  }

  str(v) {
    const text = String(v);
    const bytes = Buffer.byteLength(text);
    this.int(bytes);
    const at = this.#take(bytes);
    this.#buffer.write(text, at);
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

  end() { return Buffer.from(this.#buffer.subarray(0, this.#size)); }
}
