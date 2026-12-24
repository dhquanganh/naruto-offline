import * as featureModel from '../models/feature.model.js';

const DAILY = 'daily';
/** Năm-tháng-ngày theo giờ máy. */
export const today = () => new Date().toLocaleDateString('sv');

/** Nơi các hệ thống nhỏ cất trạng thái của một nhân vật, và đếm số lượt đã dùng trong ngày. */
export class Features {
  constructor(characterId, { store = featureModel, day = today } = {}) {
    Object.assign(this, { characterId, store, day });
    this.states = store.list(characterId);
  }

  /** Trả về một bản sao, sửa xong phải gọi set. */
  get = (name, fallback = {}) => structuredClone(this.states.get(name) ?? fallback);

  set(name, state) {
    this.states.set(name, state);
    this.store.save(this.characterId, name, state);
  }

  /** Lượt dùng của hôm nay, tự về 0 khi sang ngày mới. */
  #counts() {
    const { day, counts } = this.get(DAILY, { day: '', counts: {} });
    return day === this.day() ? counts : {};
  }

  used = (key) => this.#counts()[key] ?? 0;

  use(key, times = 1) {
    const counts = this.#counts();
    counts[key] = (counts[key] ?? 0) + times;
    this.set(DAILY, { day: this.day(), counts });
  }

  /** Đặt lại một bộ đếm về 0, ví dụ khi người chơi mua thêm lượt. */
  clear(key) {
    const counts = this.#counts();
    delete counts[key];
    this.set(DAILY, { day: this.day(), counts });
  }
}
