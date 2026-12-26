import { crc32, deflateSync, inflateSync } from 'node:zlib';

/* Đọc và ghi PNG 8 bit không đan dòng, dạng của mọi icon và ảnh thẻ trong game. */

export const GRAY = 0;
const RGB = 2;
const INDEXED = 3;
export const RGBA = 6;
const CHANNELS = { [GRAY]: 1, [RGB]: 3, [INDEXED]: 1, [RGBA]: 4 };

/** Ghi một ảnh PNG. pixels: các dòng nối liền nhau, mỗi kênh một byte. */
export function encodePng(width, height, type, pixels) {
  const stride = width * CHANNELS[type];
  const rows = Buffer.alloc((stride + 1) * height); // byte đầu mỗi dòng là kiểu lọc, 0 là không lọc
  for (let y = 0; y < height; y += 1) pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (name, body) => {
    const data = Buffer.concat([Buffer.from(name, 'latin1'), body]);
    const out = Buffer.alloc(data.length + 8);
    out.writeUInt32BE(body.length, 0);
    data.copy(out, 4);
    out.writeUInt32BE(crc32(data), data.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, type], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Bỏ bộ lọc từng dòng mà PNG dùng để nén tốt hơn. */
function unfilter(raw, stride, height, step) {
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const at = y * stride + x;
      const left = x >= step ? out[at - step] : 0;
      const up = y ? out[at - stride] : 0;
      const corner = x >= step && y ? out[at - stride - step] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const near = a <= b && a <= c ? left : b <= c ? up : corner;
      out[at] = raw[y * (stride + 1) + 1 + x] + [0, left, up, (left + up) >> 1, near][filter];
    }
  }
  return out;
}

/** Trả về { width, height, rgba }. */
export function decodePng(file) {
  const [width, height, type] = [file.readUInt32BE(16), file.readUInt32BE(20), file[25]];
  const step = CHANNELS[type];
  if (file[24] !== 8 || !step || file[28]) throw new Error('chỉ đọc được PNG 8 bit không đan dòng');
  const parts = {};
  for (let o = 8; o + 8 <= file.length;) {
    const size = file.readUInt32BE(o);
    (parts[file.toString('latin1', o + 4, o + 8)] ??= []).push(file.subarray(o + 8, o + 8 + size));
    o += size + 12;
  }
  const pixels = unfilter(inflateSync(Buffer.concat(parts.IDAT)), width * step, height, step);
  if (type === RGBA) return { width, height, rgba: pixels };
  const [palette] = parts.PLTE ?? [];
  const [opacity] = parts.tRNS ?? [];
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i += 1) {
    if (type === GRAY) rgba.fill(pixels[i], i * 4, i * 4 + 3);
    else if (type === RGB) pixels.copy(rgba, i * 4, i * 3, i * 3 + 3);
    else {
      palette.copy(rgba, i * 4, pixels[i] * 3, pixels[i] * 3 + 3);
      rgba[i * 4 + 3] = opacity?.[pixels[i]] ?? 255;
    }
  }
  return { width, height, rgba };
}
