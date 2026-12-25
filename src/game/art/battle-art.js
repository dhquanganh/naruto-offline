import { TAG, bitmapShape, buildSwf, cropBitmap, parseSwf, symbolsOf, timelineOf } from './swf.js';

/*
 * Launcher của người chơi thiếu hai file chiến đấu cơ bản của một số nhân vật (Konan, Killer Bee...):
 *   d04.swf    đứng
 *   fight.swf  đỡ, né, gục, chuẩn bị, chạy, đánh, trúng đòn, văng, thắng
 * nhưng vẫn có 01.swf và 02.swf là dáng đứng và dáng chạy trên bản đồ của chính người đó, cùng tỉ lệ.
 * Vài quái (Nhẫn giả Oto, Fujin...) thì chỉ thiếu fight.swf mà không có hình bản đồ: khi đó dùng dáng đứng d04.swf cho mọi động tác.
 * Ở đây lấy file của một nhân vật khác làm khuôn, giữ nguyên nhịp, nhãn trúng đòn và âm thanh, chỉ thay từng ảnh.
 */
const SIDE = 2; // hướng nhìn ngang sang phải
const HALF = 3; // chếch về phía người xem
const FRONT = 4;
const STAND_FRAMES = 9;
const RUN_FRAMES = 8;
const HIT = 'A';

const stand = (i, extra) => ({ sheet: 1, dir: HALF, frame: 1 + (i % STAND_FRAMES), ...extra });
const run = (i, extra) => ({ sheet: 2, dir: SIDE, frame: 1 + (i % RUN_FRAMES), ...extra });
/** Ngã ngửa một góc angle; nâng lên một chút để thân nằm trên mặt đất. */
const fallen = (i, angle, dy = 0) => stand(i, { frame: 1, angle, dy: dy + 22 * Math.sin((angle * Math.PI) / 180) });

/** Dáng cho từng ảnh của một đoạn. t chạy từ 0 đến 1. */
const POSES = {
  d05: (i) => stand(i, { angle: -7 }),
  d10: (i, t) => fallen(i, -90 * Math.min(1, t * 1.2) ** 1.4),
  d12: (i) => run(i),
  d14: (i, t) => stand(i, { frame: 1, angle: -14 * Math.sin(Math.PI * (0.2 + 0.7 * t)), dx: -5 }),
  d15: (i, t) => {
    if (t < 0.45) return fallen(i, -40 - 100 * t, -75 * Math.sin((Math.PI * t) / 0.45));
    if (t < 0.8) return fallen(i, -90);
    return fallen(i, -90 * ((1 - t) / 0.2));
  },
  d16: (i) => stand(i, { dir: FRONT }),
};

/** Đánh: lấy đà trước mỗi nhãn trúng đòn, lao tới đúng lúc trúng, rồi về thế đứng. */
function strike({ frame, until }, i, hits) {
  const hit = hits.findIndex((h) => h >= frame - 4 && h < until + 9);
  if (hit < 0) return stand(i);
  if (hits[hit] >= until) return run(0, { dir: HALF, angle: -10, dx: 6 });
  return run(hit % 2 ? 6 : 2, { dir: hit % 2 ? SIDE : HALF, angle: 8, dx: 40 });
}

const STANCE_KEY = `04${SIDE}`; // d04.swf chỉ có một hướng

/** Ảnh trên bản đồ: { frame(pose) } trả về ảnh cùng vị trí so với chân. */
function readSheets(files) {
  const sheets = files.map((file) => {
    const { tags } = parseSwf(file);
    const images = new Map(tags.filter((t) => t.code === TAG.JPEG3 || t.code === TAG.LOSSLESS2).map((t) => [t.body.readUInt16LE(0), t]));
    const text = tags.filter((t) => t.code === TAG.EDIT_TEXT).map((t) => t.body.toString('latin1')).join('').replaceAll('&quot;', '"');
    const boxes = new Map(
      [...text.matchAll(/element dir="(\d{3})" x="(-?\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/g)]
        // Client trừ 200 ở cả hai chiều để đưa gốc tọa độ về chân.
        .map(([, dir, x, y, width, height]) => [dir, { x: x - 200, y: y - 200, width: Number(width), height: Number(height) }]),
    );
    return { images, boxes, symbols: symbolsOf(tags) };
  });
  return ({ sheet, dir, frame }) => {
    const [from, key] = sheets.length > 1 ? [sheets[sheet - 1], `0${sheet}${dir}`] : [sheets[0], STANCE_KEY];
    const { images, boxes, symbols } = from;
    const box = boxes.get(key);
    const image = images.get(symbols.get(`c${key}0${frame}.png`)) ?? images.get(symbols.get(`c${key}01.png`));
    return box && image ? { box, image } : null;
  };
}

const IMAGES = new Set([TAG.JPEG2, TAG.JPEG3, TAG.LOSSLESS2]);
const SHAPES = new Set([TAG.SHAPE, TAG.SHAPE2, TAG.SHAPE3, TAG.SHAPE4]);
const FIRST_IMAGE_ID = 30_000;

/** Mã hình trong khuôn -> dáng cần vẽ thay vào. */
function planPoses(tags) {
  const sprites = new Map(tags.filter((t) => t.code === TAG.SPRITE).map((t) => [t.body.readUInt16LE(0), timelineOf(t)]));
  const shapesIn = (id) => sprites.get(id).places.flatMap((p) => (sprites.has(p.id) ? shapesIn(p.id).map((s) => ({ ...s, frame: p.frame })) : [p]));
  const poses = new Map();
  for (const [name, id] of symbolsOf(tags)) {
    if (!/^d\d\d$/.test(name) || !sprites.has(id)) continue;
    const shapes = shapesIn(id);
    const hits = sprites.get(id).labels.filter((l) => l.name === HIT).map((l) => l.frame);
    shapes.forEach((shape, i) => {
      const until = shapes[i + 1]?.frame ?? shape.frame + 4;
      const pose = name === 'd13' ? strike({ frame: shape.frame, until }, i, hits) : (POSES[name] ?? stand)(i, i / Math.max(1, shapes.length - 1));
      if (!poses.has(shape.id)) poses.set(shape.id, pose);
    });
  }
  return poses;
}

/** template: d04.swf hoặc fight.swf của nhân vật khác; sheets: [01.swf, 02.swf], hoặc chỉ [d04.swf], của nhân vật cần dựng. */
export function buildBattleArt(template, sheets) {
  const swf = parseSwf(template);
  const imageFor = readSheets(sheets);
  const poses = planPoses(swf.tags);
  const imageIds = new Map();
  const tags = [];
  for (const tag of swf.tags) {
    if (IMAGES.has(tag.code)) continue;
    if (!SHAPES.has(tag.code)) {
      tags.push(tag);
      continue;
    }
    const id = tag.body.readUInt16LE(0);
    const pose = poses.get(id);
    const found = pose && imageFor(pose);
    if (!found) throw new Error('khuôn và ảnh bản đồ không khớp');
    const { box, image } = found;
    if (!imageIds.has(image)) {
      const imageId = FIRST_IMAGE_ID + imageIds.size;
      const body = Buffer.from(image.body);
      body.writeUInt16LE(imageId, 0);
      imageIds.set(image, imageId);
      tags.push({ code: image.code, body });
    }
    tags.push(bitmapShape(id, imageIds.get(image), box, { ...box, ...pose }));
  }
  return buildSwf({ ...swf, tags });
}

// ---- Chiều ngược lại: có dáng đứng trong trận, thiếu hình trên bản đồ ----

const FOOT = 200; // chân nhân vật nằm ở điểm này trong ảnh bản đồ
const QUOTE = '(?:"|&quot;)';
const BOX = new RegExp(`(element dir=${QUOTE}\\d{3}${QUOTE} x=${QUOTE})-?\\d+(${QUOTE} y=${QUOTE})-?\\d+(${QUOTE} width=${QUOTE})\\d+(${QUOTE} height=${QUOTE})\\d+`, 'g');

/**
 * Vài linh thú (Lục Vĩ, Thất Vĩ...) chỉ có d04.swf: chín ảnh nhìn ngang, gốc tọa độ ở giữa ảnh. Dựng 01.swf hoặc 02.swf dùng chín ảnh đó cho mọi hướng.
 * template: file cùng tên của một nhân vật khác. Ảnh được cắt bớt viền trong suốt cho nhẹ.
 */
export function buildMapArt(template, stance) {
  const images = parseSwf(stance).tags.filter((t) => t.code === TAG.LOSSLESS2);
  if (!images.length) throw new Error('dáng đứng không có ảnh');
  const { box, bodies } = cropBitmap(images.map((t) => t.body));
  const swf = parseSwf(template);
  const frames = new Map([...symbolsOf(swf.tags)].map(([name, id]) => [id, Number(/^c\d{3}(\d{2})\.png$/.exec(name)?.[1] ?? 0)]));
  const place = `$1${box.x + FOOT}$2${box.y + FOOT}$3${box.width}$4${box.height}`;
  const tags = swf.tags.map((tag) => {
    if (tag.code === TAG.EDIT_TEXT) return { ...tag, body: Buffer.from(tag.body.toString('latin1').replace(BOX, place), 'latin1') };
    const frame = tag.code === TAG.JPEG3 || tag.code === TAG.LOSSLESS2 ? frames.get(tag.body.readUInt16LE(0)) : 0;
    if (!frame) return tag;
    const body = Buffer.from(bodies[(frame - 1) % bodies.length]);
    body.writeUInt16LE(tag.body.readUInt16LE(0), 0);
    return { code: TAG.LOSSLESS2, body };
  });
  return buildSwf({ ...swf, tags });
}
