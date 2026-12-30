import { isDeepStrictEqual } from 'node:util';
import * as worldModel from '../../models/world.model.js';
import { HttpError } from '../../utils/http-error.js';
import { parse } from '../../utils/validators.js';
import { BOSS_SETTINGS } from './boss.js';
import { BOT_SETTINGS } from './bots.js';
import { DUMMY_SETTINGS } from './dummy.js';
import { EVENTS } from './events.js';
import { schemaOf } from './fields.js';
import { WAR_SETTINGS } from './war.js';

const storeOf = (key) => `event:${key}`;
const [SHOP, ...OTHERS] = EVENTS;
const ALL = [SHOP, BOSS_SETTINGS, ...OTHERS, ...WAR_SETTINGS, DUMMY_SETTINGS, BOT_SETTINGS];
const fieldsOf = (event) => Object.assign({}, ...event.sections.map((s) => s.fields));

/**
 * Giá, tỉ lệ và phần thưởng của các sự kiện. Số ban đầu nằm trong mã; những gì sửa ở trang quản lý lưu trong database và đè lên trên.
 * Các sự kiện hỏi ở đây mỗi lần cần tới, nên sửa xong là có hiệu lực ngay. Kết quả của get() chỉ để đọc.
 * version tăng mỗi lần có gì đổi, để nơi nào dựng sẵn thứ gì từ đây thì biết lúc phải dựng lại.
 */
export class EventSettings {
  version = 0;

  constructor(game) {
    this.game = game;
    this.events = new Map(ALL.map((event) => [event.key, { ...event, initial: event.defaults(game.data), schema: schemaOf(fieldsOf(event), game.data) }]));
  }

  get(key) {
    const { initial } = this.events.get(key);
    const changed = worldModel.get(storeOf(key));
    return changed ? { ...initial, ...changed } : initial;
  }

  #find(key) {
    const event = this.events.get(key);
    if (!event) throw new HttpError(404, 'NOT_FOUND', 'Không có sự kiện này');
    return event;
  }

  /** Mọi thứ trang quản lý cần để vẽ một sự kiện. */
  describe(key) {
    const { name, icon, when, note, sections, status, portrait } = this.#find(key);
    const value = this.get(key);
    return {
      key, name, icon, when: typeof when === 'function' ? when(value) : when, note, sections, status: status?.(this.game) ?? null, portrait: portrait?.(value, this.game.data) ?? null,
      value, changed: worldModel.get(storeOf(key)) !== null, previews: Boolean(this.#find(key).preview),
    };
  }
  /** group: chỉ những phần thuộc nhóm này; bỏ trống là các sự kiện. */
  list = (group) => [...this.events.values()].filter((event) => event.group === group).map(({ key }) => this.describe(key));

  /** Các câu tính từ những ô đang sửa, kể cả khi chưa lưu: { đường dẫn tới trang: câu }. Có ô nhập sai thì chưa tính được, trả về null. */
  preview(key, input) {
    const { schema, preview } = this.#find(key);
    const { success, data } = schema.safeParse(input);
    return success && preview ? preview(data, this.game) : null;
  }

  /** Lưu cả bảng của một sự kiện. Sai chỗ nào thì ném HttpError có ghi đường dẫn tới ô đó. */
  save(key, input) {
    const { schema, check, initial } = this.#find(key);
    const value = parse(schema, input);
    const [path, message] = check?.(value, this.game) ?? [];
    if (path) throw new HttpError(400, 'VALIDATION_ERROR', message, [{ field: path.join('.'), message }]);
    if (isDeepStrictEqual(value, initial)) worldModel.remove(storeOf(key));
    else worldModel.save(storeOf(key), value);
    this.#tell(key);
    return this.describe(key);
  }

  /** Trở về số ban đầu. */
  reset(key) {
    this.#find(key);
    worldModel.remove(storeOf(key));
    this.#tell(key);
    return this.describe(key);
  }

  /** Tên những sự kiện đang dùng một vật phẩm làm quà, giá hay hàng bán. */
  eventsWith = (item) => [...this.events.values()].filter(({ key }) => {
    const holds = (value) => value === item || (value !== null && typeof value === 'object' && Object.values(value).some(holds));
    return holds(this.get(key));
  }).map((event) => event.name);

  /** Những câu có ghi số trong bảng chữ của client cần viết lại cho đúng. */
  phrases = () => [...this.events.values()].flatMap((event) => event.phrases?.(this.get(event.key)) ?? []);

  /** Những phần client giữ sẵn từ lúc vào game thì phải gửi lại cho người đang chơi. */
  #tell(key) {
    this.version += 1;
    if (key === BOT_SETTINGS.key) this.game.forgetBots();
    if (this.events.get(key).phrases) this.game.dictionary.refresh();
    for (const player of this.game.players()) player.eventsChanged();
  }
}
