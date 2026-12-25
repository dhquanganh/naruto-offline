import { readFileSync, readdirSync } from 'node:fs';
import * as worldModel from '../models/world.model.js';
import { HttpError } from '../utils/http-error.js';
import { BATTLE_EXP, PERMANENT, QUEST_EXP } from './boosts.js';
import { ITEM } from './data/tables.js';

/*
 * Buff do người quản lý tự tạo. Mỗi buff là một bùa như trong bảng của game, kèm một món đồ cùng mã để bỏ vào túi, bán hay làm quà sự kiện.
 * Client lấy tên và mô tả trong CompressXML.swf nên hai dòng của nó được ghép vào file đó (dictionary.js), còn hình thì missing-art.js phục vụ.
 */
const STORE = 'customBuffs';
/** Mã của buff, của món đồ và của hình đi kèm. Bảng gốc không dùng khoảng này. */
export const FIRST_BUFF = 880_001;
export const MOST_BUFFS = 200;
export const MOST_EFFECTS = 10; // client chỉ đọc chừng này dòng
export const LONGEST = 3650 * 86_400; // mười năm, dài hơn thì chọn vĩnh viễn
const TEMPORARY = 1;
const STACK = 999;
const SELL = { sellType: -2, price: 100 };

/** Màu tên theo phẩm chất, từ trắng tới đỏ. */
export const COLORS = { 1: '#FFFFFF', 2: '#00FF00', 3: '#00CCFF', 4: '#FF66FF', 5: '#FFCC00', 6: '#FF4444' };

/** Những chỉ số chọn được. flat: cộng thẳng một số; percent: cộng phần trăm. */
const both = { flat: true, percent: true };
export const BUFF_STATS = [
  { type: 3, name: 'Máu', ...both }, { type: 45, name: 'Công', ...both }, { type: 47, name: 'Thủ', ...both },
  { type: 13, name: 'Công đặc biệt', ...both }, { type: 21, name: 'Thủ đặc biệt', ...both }, { type: 1, name: 'Tốc độ', ...both }, { type: 5, name: 'Chakra', ...both },
  { type: 23, name: 'Bạo kích', ...both }, { type: 27, name: 'Sát thương bạo kích', ...both }, { type: 25, name: 'Kháng bạo', ...both }, { type: 31, name: 'Chính xác', ...both },
  { type: 29, name: 'Né tránh', ...both }, { type: 33, name: 'Đỡ đòn', ...both }, { type: 35, name: 'Xuyên phá', ...both },
  { type: 37, name: 'Thể', ...both }, { type: 39, name: 'Nhẫn', ...both }, { type: 41, name: 'Ảo', ...both }, { type: 43, name: 'Kỹ năng', ...both },
  { type: 7, name: 'Công thể thuật', flat: true }, { type: 9, name: 'Công nhẫn thuật', flat: true }, { type: 11, name: 'Công ảo thuật', flat: true },
  { type: 15, name: 'Thủ thể thuật', flat: true }, { type: 17, name: 'Thủ nhẫn thuật', flat: true }, { type: 19, name: 'Thủ ảo thuật', flat: true },
  { type: 1101, name: 'Khống chế', percent: true }, { type: 1103, name: 'Kháng khống chế', percent: true }, { type: 1105, name: 'Câm lặng', percent: true }, { type: 1107, name: 'Kháng câm lặng', percent: true },
  { type: 1111, name: 'Kỹ năng bị động', percent: true }, { type: 1123, name: 'Kháng mất máu', percent: true },
  { type: BATTLE_EXP, name: 'Kinh nghiệm trận đấu', percent: true }, { type: QUEST_EXP, name: 'Kinh nghiệm nhiệm vụ', percent: true },
];

const DRAWN = new URL('../public/icons/', import.meta.url);
/** Hình vẽ sẵn của server, trừ những hình mang mã số của một món cụ thể. */
export const drawings = () => readdirSync(DRAWN).map((f) => f.replace(/\.png$/, '')).filter((name) => !/^\d+$/.test(name)).sort();

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WIDEST = 128;
/** Ảnh tải lên phải là PNG nhỏ thật, vì client Flash và trình duyệt đều đọc nó. */
function isPng(file) {
  if (!file.subarray(0, PNG.length).equals(PNG) || file.length < 33 || file.toString('latin1', 12, 16) !== 'IHDR') return false;
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  return width > 0 && height > 0 && width <= WIDEST && height <= WIDEST;
}

const escapeHtml = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const refuse = (status, code, message) => { throw new HttpError(status, code, message); };

export class CustomBuffs {
  #changes = 0;
  #changedAt = new Map(); // mã buff -> lần thay đổi thứ mấy từ lúc mở server
  #servedAt = new Map(); // tài khoản -> client của họ đang giữ bảng của lần thay đổi thứ mấy

  constructor(game) {
    this.game = game;
    this.state = worldModel.get(STORE) ?? { serial: 0, list: [] };
    for (const buff of this.state.list) this.#install(buff);
  }

  /** Kể cả những buff đã xóa: món đồ hay thư còn nhắc tới chúng thì vẫn phải đọc được. */
  get all() { return this.state.list; }
  get list() { return this.state.list.filter((b) => !b.retired); }
  #find = (id) => this.list.find((b) => b.id === id) ?? refuse(404, 'BUFF_NOT_FOUND', 'Không có buff này');

  // ---- Đưa vào bảng dữ liệu của game ----

  #iconOf = ({ id, picture }) => picture.icon ?? id;
  boostOf = (buff) => ({
    id: buff.id, name: `<font color="${COLORS[buff.color]}">${escapeHtml(buff.name)}</font>`, icon: this.#iconOf(buff), location: 0, kind: buff.id, level: 1,
    timing: buff.forever ? PERMANENT : TEMPORARY, seconds: buff.forever ? LONGEST : buff.seconds, clearing: 0, scope: 0,
    effects: buff.effects.map(({ type, percent, value }) => ({ type, value: percent ? value / 100 : value })), retired: Boolean(buff.retired),
  });
  noteOf = (buff) => escapeHtml(buff.note).replaceAll('\n', '<br>');
  itemOf = (buff) => ({
    // Tên món đồ trong bảng của game là HTML, giống mọi món khác.
    id: buff.id, type: ITEM.BOOST, name: escapeHtml(buff.itemName || buff.name), icon: this.#iconOf(buff), color: buff.color, useLevel: buff.itemLevel ?? 1, ...SELL, maxStack: STACK, ninja: 0,
    tips: this.noteOf(buff), gift: false, stages: [], boost: buff.id, custom: true, retired: Boolean(buff.retired),
  });

  #install(buff) {
    this.game.data.boosts.set(buff.id, this.boostOf(buff));
    this.game.data.items.set(buff.id, this.itemOf(buff));
  }

  #changed(buff) {
    worldModel.save(STORE, this.state);
    this.#install(buff);
    this.#changes += 1;
    this.#changedAt.set(buff.id, this.#changes);
    this.game.dictionary.refresh();
    this.game.forgetCatalog();
  }

  // ---- Client của ai đã biết buff nào ----

  /** Vừa gửi bảng dữ liệu cho client của tài khoản này. */
  served = (userId) => this.#servedAt.set(userId, this.#changes);
  isKnownBy = (userId, id) => (this.#changedAt.get(id) ?? 0) <= (this.#servedAt.get(userId) ?? -1);
  has = (id) => this.state.list.some((b) => b.id === id);

  // ---- Hình ----

  /** Hình của một mã, null nếu mã đó không phải của buff nào hoặc buff dùng hình có sẵn của game. */
  picture(id) {
    const { picture } = this.all.find((b) => b.id === id) ?? {};
    if (picture?.png) return Buffer.from(picture.png, 'base64');
    return picture?.drawing ? readFileSync(new URL(`${picture.drawing}.png`, DRAWN)) : null;
  }

  #checked(picture) {
    if (picture.png && !isPng(Buffer.from(picture.png, 'base64'))) refuse(400, 'BAD_PICTURE', `Ảnh phải là PNG, mỗi cạnh tối đa ${WIDEST} điểm ảnh`);
    if (picture.drawing && !drawings().includes(picture.drawing)) refuse(400, 'BAD_PICTURE', 'Không có hình vẽ này');
    return picture;
  }

  // ---- Sửa ----

  create({ picture, shop = null, ...input }) {
    if (!picture) refuse(400, 'BAD_PICTURE', 'Hãy chọn hình cho buff');
    if (this.list.length >= MOST_BUFFS) refuse(409, 'TOO_MANY', `Tối đa ${MOST_BUFFS} buff, hãy xóa bớt`);
    const buff = { id: FIRST_BUFF + this.state.serial, ...input, picture: this.#checked(picture) };
    this.state.serial += 1;
    this.state.list.push(buff);
    this.#changed(buff);
    this.#sell(buff.id, shop);
    return buff;
  }

  // ---- Bán ở Cửa hàng: cùng một chỗ với thẻ Cửa hàng ở phần Sự kiện ----

  shopRow = (id) => this.game.settings.get('shop').goods.find((r) => r.id === id) ?? null;

  /** shop: { price, currency }, null là không bán. */
  #sell(id, shop) {
    const old = this.shopRow(id);
    if (!shop && !old) return;
    const { goods, event } = this.game.settings.get('shop');
    const row = shop && { id, price: shop.price, currency: shop.currency, tab: old?.tab ?? 'boost' };
    this.game.settings.save('shop', { event, goods: old ? goods.flatMap((r) => (r.id === id ? row ?? [] : r)) : [...goods, row] });
  }

  /** Người đang dùng buff này nhận chỉ số mới ngay. picture bỏ trống thì giữ hình cũ. */
  update(id, { picture, shop, ...input }) {
    const buff = this.#find(id);
    Object.assign(buff, input, picture && { picture: this.#checked(picture) });
    this.#changed(buff);
    if (shop !== undefined) this.#sell(id, shop);
    for (const player of this.game.players()) if (player.team.boosts.active.some((b) => b.id === id)) player.boostsChanged();
    return buff;
  }

  /** Lấy lại buff và món đồ của nó từ mọi nhân vật. */
  remove(id) {
    const buff = this.#find(id);
    const { settings } = this.game;
    const { goods, event } = settings.get('shop');
    const events = settings.eventsWith(id).filter((name) => name !== settings.describe('shop').name);
    if (events.length) refuse(409, 'BUFF_IN_USE', `Đang là quà ở: ${events.join(', ')}. Hãy bỏ khỏi đó trước.`);
    if (settings.eventsWith(id).length) settings.save('shop', { goods: goods.filter((r) => r.id !== id), event: event.filter((r) => r.id !== id) });
    this.game.master.takeBack(id);
    buff.retired = true;
    this.#changed(buff);
  }

  describe = (buff) => {
    const { png, ...picture } = buff.picture;
    const shop = this.shopRow(buff.id);
    return { ...buff, shop: shop && { price: shop.price, currency: shop.currency }, usedIn: this.game.settings.eventsWith(buff.id), picture: png ? { uploaded: true } : picture, url: `${this.game.icons.root}/Resource/icon/${this.#iconOf(buff)}.png` };
  };
}
