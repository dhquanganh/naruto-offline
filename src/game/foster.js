import { DID } from './activity.js';
import { S2C } from './commands.js';

const FEATURE = 'foster';
export const JADE = 110_001;
const STATS = ['body', 'ninjutsu', 'genjutsu', 'special'];
const PAID_GAIN = 3; // ghi trong lời nhắc khi bồi dưỡng bằng nguyên bảo
const PRICE_MAX = 50;
export const fosterCap = (level) => level * 5; // theo thanh tiến độ của client
export const fosterPrice = (used) => Math.min(PRICE_MAX, 5 * used + 5);

/** Bồi dưỡng nhẫn giả: tăng bốn thuộc tính gốc bằng Ngọc xanh hoặc nguyên bảo. */
export class Foster {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, features: session.features });
    this.state = this.features.get(FEATURE, {});
  }

  /** Điểm giữ theo gốc của nhẫn giả, để thăng cấp không mất. */
  #key = (id) => this.session.game.recruitable.familyOf(id);
  pointsOf = (id) => this.state[this.#key(id)] ?? [0, 0, 0, 0];

  bonusOf(id) {
    const points = this.pointsOf(id);
    return Object.fromEntries(STATS.map((stat, i) => [stat, points[i]]));
  }

  /** Dành cho trang quản lý: đặt thẳng điểm, tối đa theo cấp nhân vật. */
  put(ids, points) {
    const cap = fosterCap(this.session.character.level);
    for (const id of ids) this.state[this.#key(id)] = points.map((p) => Math.min(cap, p));
    this.features.set(FEATURE, this.state);
  }

  status = () => ({ fosters: this.features.used('foster') });

  #info(id) {
    const [fpc, fmc, fcc, fsc] = this.pointsOf(id);
    return { fighterId: id, fpc, fmc, fcc, fsc };
  }

  send({ fighterId }) {
    if (!this.session.team.has(fighterId)) return;
    const { data, itemMsg } = this.session.game;
    const jade = data.items.get(JADE);
    this.session.send([S2C.FOSTER_INFO, { traininfo: this.#info(fighterId), favor: jade ? itemMsg.itemObject({ item: jade, count: 1 }) : {} }]);
  }

  /** Truyền thừa: người kế thừa nhận theo tỉ lệ này phần còn thiếu tới mức tối đa, người truyền về 0. */
  pass(from, to, rate) {
    const cap = fosterCap(this.session.character.level);
    const own = this.pointsOf(to);
    const added = this.pointsOf(from).map((points, i) => Math.floor(Math.min(points, Math.max(0, cap - own[i])) * rate));
    this.state[this.#key(to)] = own.map((points, i) => points + added[i]);
    delete this.state[this.#key(from)];
    this.features.set(FEATURE, this.state);
  }

  /** type 1: trả bằng nguyên bảo, cả bốn thuộc tính tăng 3. Không thì tốn một Ngọc xanh, một thuộc tính ngẫu nhiên tăng 1. */
  train({ fighterId, type }) {
    const { team } = this.session;
    if (!team.has(fighterId)) return;
    const cap = fosterCap(this.session.character.level);
    const points = [...this.pointsOf(fighterId)];
    if (points.every((p) => p >= cap)) return;
    const paid = type === 1;
    if (paid) {
      if (!team.pay({ gold: fosterPrice(this.features.used('foster')) })) return;
      this.features.use('foster');
    } else {
      if (!team.inventory.count(JADE)) return;
      team.inventory.take(JADE, 1);
    }
    if (paid) points.forEach((p, i) => { points[i] = Math.min(cap, p + PAID_GAIN); });
    else {
      const growing = points.map((_, i) => i).filter((i) => points[i] < cap);
      points[growing[Math.floor(this.random() * growing.length)]] += 1;
    }
    this.state[this.#key(fighterId)] = points;
    this.features.set(FEATURE, this.state);
    this.session.send([S2C.FOSTER_RESULT, { traininfo: this.#info(fighterId) }]);
    team.refresh();
    this.session.story?.happened('foster');
    if (!paid) this.session.activity?.record(DID.FOSTER);
  }
}
