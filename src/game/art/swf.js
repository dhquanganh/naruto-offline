import { deflateSync, inflateSync } from 'node:zlib';

/* Đọc và ghi file SWF ở mức thẻ, vừa đủ để thay hình trong một file có sẵn. */

export const TAG = {
  END: 0, SHOW_FRAME: 1, SHAPE: 2, JPEG: 6, JPEG2: 21, SHAPE2: 22, PLACE: 26, SHAPE3: 32, JPEG3: 35, LOSSLESS2: 36, EDIT_TEXT: 37, SPRITE: 39,
  FRAME_LABEL: 43, SYMBOL_CLASS: 76, SHAPE4: 83,
};
const LONG = 0x3f;
const HEADER = 8;

function readTags(body, start) {
  const tags = [];
  for (let o = start; o + 2 <= body.length;) {
    const head = body.readUInt16LE(o);
    let length = head & LONG;
    o += 2;
    if (length === LONG) {
      length = body.readUInt32LE(o);
      o += 4;
    }
    tags.push({ code: head >> 6, body: body.subarray(o, o + length) });
    o += length;
    if (head >> 6 === TAG.END) break;
  }
  return tags;
}

export function parseSwf(file) {
  const signature = file.toString('latin1', 0, 3);
  if (signature !== 'CWS' && signature !== 'FWS') throw new Error('không phải file SWF');
  const body = signature === 'CWS' ? inflateSync(file.subarray(HEADER)) : file.subarray(HEADER);
  const rectBytes = Math.ceil((5 + 4 * (body[0] >> 3)) / 8);
  const start = rectBytes + 4; // khung hình, tốc độ, số khung
  return { version: file[3], head: body.subarray(0, start), tags: readTags(body, start) };
}

export function buildSwf({ version, head, tags }) {
  const parts = [head];
  for (const { code, body } of tags) {
    const header = Buffer.alloc(6);
    header.writeUInt16LE((code << 6) | LONG, 0);
    header.writeUInt32LE(body.length, 2);
    parts.push(header, body);
  }
  const body = Buffer.concat(parts);
  const file = Buffer.alloc(HEADER);
  file.write('CWS', 'latin1');
  file[3] = version;
  file.writeUInt32LE(body.length + HEADER, 4);
  return Buffer.concat([file, deflateSync(body)]);
}

/** Tên lớp -> mã đối tượng. */
export function symbolsOf(tags) {
  const symbols = new Map();
  for (const { code, body } of tags) {
    if (code !== TAG.SYMBOL_CLASS) continue;
    for (let i = 0, o = 2; i < body.readUInt16LE(0); i += 1) {
      const end = body.indexOf(0, o + 2);
      symbols.set(body.toString('utf8', o + 2, end), body.readUInt16LE(o));
      o = end + 1;
    }
  }
  return symbols;
}

/** Diễn biến của một đoạn phim: { places: [{ frame, id }], labels: [{ frame, name }] }. */
export function timelineOf(sprite) {
  const places = [];
  const labels = [];
  let frame = 1;
  for (const { code, body } of readTags(sprite.body, 4)) {
    if (code === TAG.SHOW_FRAME) frame += 1;
    else if (code === TAG.FRAME_LABEL) labels.push({ frame, name: body.toString('utf8', 0, body.indexOf(0)) });
    else if (code === TAG.PLACE && body[0] & 2) places.push({ frame, id: body.readUInt16LE(3) });
  }
  return { places, labels };
}

class BitWriter {
  #bits = [];

  unsigned(value, size) {
    for (let i = size - 1; i >= 0; i -= 1) this.#bits.push((value >>> i) & 1);
    return this;
  }
  signed = (value, size) => this.unsigned(value < 0 ? value + 2 ** size : value, size);

  end() {
    const out = Buffer.alloc(Math.ceil(this.#bits.length / 8));
    this.#bits.forEach((bit, i) => { out[i >> 3] |= bit << (7 - (i & 7)); });
    return out;
  }
}
const sizeOf = (...values) => 1 + Math.max(...values.map((v) => 32 - Math.clz32(v < 0 ? ~v : v)));

const TWIPS = 20;
const SMOOTH_BITMAP = 0x41;

const ROUND_SIDES = 32;
/** Đa giác nhiều cạnh nội tiếp khung ảnh, nhìn như hình tròn. */
const circle = (x, y, width, height) => Array.from({ length: ROUND_SIDES }, (_, i) => {
  const turn = (2 * Math.PI * i) / ROUND_SIDES;
  return [x + (width / 2) * (1 + Math.cos(turn)), y + (height / 2) * (1 + Math.sin(turn))];
});

/** Một hình mang ảnh bitmap, chữ nhật hoặc tròn (round). place: { x, y, angle }, gốc tọa độ là chân nhân vật, x và y là góc trái trên của ảnh. */
export function bitmapShape(id, bitmapId, { width, height }, { x, y, dx = 0, dy = 0, angle = 0, round = false }) {
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const at = (px, py) => [Math.round((px * cos - py * sin + dx) * TWIPS), Math.round((px * sin + py * cos + dy) * TWIPS)];
  const origin = at(x, y);
  const corners = (round ? circle(x, y, width, height) : [[x, y], [x + width, y], [x + width, y + height], [x, y + height]]).map(([px, py]) => at(px, py));
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);

  const bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const boundSize = sizeOf(...bounds);
  const rect = new BitWriter().unsigned(boundSize, 5);
  for (const v of bounds) rect.signed(v, boundSize);

  const fixed = (v) => Math.round(v * TWIPS * 65_536);
  const scale = [fixed(cos), fixed(cos)];
  const skew = [fixed(sin), fixed(-sin)];
  const matrix = new BitWriter();
  for (const pair of [scale, skew]) {
    const size = sizeOf(...pair);
    matrix.unsigned(1, 1).unsigned(size, 5).signed(pair[0], size).signed(pair[1], size);
  }
  const originSize = sizeOf(...origin);
  matrix.unsigned(originSize, 5).signed(origin[0], originSize).signed(origin[1], originSize);
  const moveSize = sizeOf(...corners[0]);

  const path = new BitWriter().unsigned(1, 4).unsigned(0, 4); // số bit cho kiểu tô và kiểu nét
  path.unsigned(0b000101, 6).unsigned(moveSize, 5).signed(corners[0][0], moveSize).signed(corners[0][1], moveSize).unsigned(1, 1);
  corners.forEach(([fromX, fromY], i) => {
    const [toX, toY] = corners[(i + 1) % corners.length];
    const size = Math.max(2, sizeOf(toX - fromX, toY - fromY));
    path.unsigned(0b11, 2).unsigned(size - 2, 4).unsigned(1, 1).signed(toX - fromX, size).signed(toY - fromY, size);
  });
  path.unsigned(0, 6);

  const u16 = (v) => Buffer.from([v & 0xff, v >> 8]);
  return {
    code: TAG.SHAPE,
    body: Buffer.concat([u16(id), rect.end(), Buffer.from([1, SMOOTH_BITMAP]), u16(bitmapId), matrix.end(), Buffer.from([0]), path.end()]),
  };
}

const PALETTE = 3;
/** Thẻ DefineBitsLossless2: { width, height, colors, step, row, data }. step: số byte một điểm ảnh; row: số byte một hàng, bảng màu thì hàng chẵn 4 byte. */
function readBitmap(body) {
  const [format, width, height] = [body[2], body.readUInt16LE(3), body.readUInt16LE(5)];
  const indexed = format === PALETTE;
  const data = inflateSync(body.subarray(indexed ? 8 : 7));
  const colors = indexed ? data.subarray(0, (body[7] + 1) * 4) : Buffer.alloc(0);
  return { format, width, height, colors, step: indexed ? 1 : 4, row: indexed ? (width + 3) & ~3 : width * 4, data: data.subarray(colors.length) };
}

/** Cắt viền trong suốt chung của nhiều ảnh cùng cỡ. box: khung còn lại, tính từ giữa ảnh. bodies: thân thẻ của từng ảnh đã cắt. */
export function cropBitmap(tags) {
  const images = tags.map(readBitmap);
  let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
  for (const { width, height, colors, step, row, data } of images) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const at = y * row + x * step;
        if (!(step === 1 ? colors[data[at] * 4 + 3] : data[at])) continue; // bảng màu ghi độ đục ở cuối, ảnh màu đầy đủ ghi ở đầu
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) throw new Error('ảnh trống');
  const [width, height] = [right - left + 1, bottom - top + 1];
  const bodies = images.map(({ format, colors, step, row, data }) => {
    const newRow = step === 1 ? (width + 3) & ~3 : width * step;
    const pixels = Buffer.alloc(newRow * height);
    for (let y = 0; y < height; y += 1) data.copy(pixels, y * newRow, (top + y) * row + left * step, (top + y) * row + (right + 1) * step);
    const head = Buffer.alloc(step === 1 ? 8 : 7);
    head[2] = format;
    head.writeUInt16LE(width, 3);
    head.writeUInt16LE(height, 5);
    if (step === 1) head[7] = colors.length / 4 - 1;
    return Buffer.concat([head, deflateSync(Buffer.concat([colors, pixels]))]);
  });
  return { box: { x: left - images[0].width / 2, y: top - images[0].height / 2, width, height }, bodies };
}
