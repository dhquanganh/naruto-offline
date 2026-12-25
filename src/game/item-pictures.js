import * as worldModel from '../models/world.model.js';
import { HttpError } from '../utils/http-error.js';
import { FIRST_PICTURE, checkPicture, pictureFile } from './pictures.js';

const STORE = 'itemPictures';

/**
 * Icon vật phẩm do người quản lý đổi. Client lấy icon ở hai nơi: trong gói tin về túi, kho, cửa hàng (đọc thẳng từ bảng vật phẩm nên đổi là
 * thấy ngay), và trong CompressXML.swf (dictionary.js ghi lại mã icon, người chơi vào lại game thì thấy).
 */
export class ItemPictures {
  #originals = new Map(); // mã món -> mã icon trong bảng của game

  constructor(game) {
    this.game = game;
    this.state = worldModel.get(STORE) ?? { serial: 0, items: {} };
    for (const [id, { icon }] of Object.entries(this.state.items)) this.#paint(Number(id), icon);
  }

  /** icon bỏ trống là trả về hình gốc. */
  #paint(id, icon) {
    const item = this.game.data.items.get(id);
    if (!item) return; // bộ file game khác có thể không có món này
    if (!this.#originals.has(id)) this.#originals.set(id, item.icon);
    Object.assign(item, { icon: icon ?? this.#originals.get(id), repainted: icon !== undefined });
  }

  #changed() {
    worldModel.save(STORE, this.state);
    this.game.dictionary.refresh();
    this.game.forgetCatalog();
    this.#show();
  }

  /** Gửi lại túi và kho cho những người đang chơi. */
  #show() {
    for (const player of this.game.players()) player.team.inventory.send();
  }

  #find(id) {
    const item = this.game.data.items.get(id);
    if (!item || item.retired) throw new HttpError(404, 'ITEM_NOT_FOUND', 'Không có vật phẩm này');
    return item;
  }

  /** Những món đã đổi, để ghi vào bảng của client: Map mã món -> mã icon. */
  get icons() { return new Map(Object.entries(this.state.items).map(([id, { icon }]) => [Number(id), icon])); }

  /** Hình của một mã, null nếu mã đó không do người quản lý thêm. */
  picture(icon) {
    return pictureFile(Object.values(this.state.items).find((p) => p.icon === icon)?.picture);
  }

  /** Món đồ của buff tự tạo dùng chung hình với buff, nên đổi luôn ở đó. */
  change(id, picture) {
    const item = this.#find(id);
    if (item.custom) {
      this.game.buffs.update(id, { picture });
      this.#show();
      return this.describe(id);
    }
    checkPicture(picture);
    const own = picture.icon === undefined;
    const icon = own ? FIRST_PICTURE + this.state.serial : picture.icon;
    if (own) this.state.serial += 1;
    this.state.items[id] = { icon, picture };
    this.#paint(id, icon);
    this.#changed();
    return this.describe(id);
  }

  reset(id) {
    this.#find(id);
    if (this.state.items[id]) {
      delete this.state.items[id];
      this.#paint(id);
      this.#changed();
    }
    return this.describe(id);
  }

  /** Hình đang dùng, cho trang quản lý. */
  describe(id) {
    const item = this.#find(id);
    const { url, exact } = this.game.icons.item(item);
    return { id, icon: url, exact, repainted: Boolean(item.repainted) };
  }
}
