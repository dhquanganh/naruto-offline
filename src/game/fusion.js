import { ITEM } from './data/tables.js';
import { rollQuality, strengthenSpent } from './equipment.js';
import { NEWS } from './herald.js';
import { UI } from './data/quests.js';
import * as msg from './messages.js';
import { plainName } from './text.js';
import { PERK } from './vip.js';

export const BENCH_SLOTS = 5;
const CENTER = 5; // ô giữa: món được nâng phẩm
const LEVEL_GAP = 20;
const FAMED_COLOR = 4; // đồ từ màu tím trở lên thì cả server biết
const TUTORIAL = [UI.FUSION, 1];
/** Mã câu báo ngắn có sẵn trong notice.xml. */
const SAYS = { NO_SILVER: 4, NOT_FULL: 36_483, COLORS: 36_484, LEVELS: 36_485, HAS_GEMS: 36_486, BEST: 36_482, OLD: 6487, DONE: 36_494 };

/**
 * Ghép trang bị: năm món cùng phẩm chất thành món ở ô giữa nhưng cao hơn một phẩm.
 * Luật lấy từ bảng hướng dẫn và giao diện của client, công thức từ bảng synthetic. Riêng việc hụt thì mất gì chỉ có trên server gốc:
 * ở đây mất bạc và bốn món xung quanh, giữ lại món ở giữa.
 */
export class Fusion {
  constructor({ inventory, session, pay, random = Math.random }) {
    Object.assign(this, { inventory, session, pay, random });
  }

  #at = (pos) => this.inventory.in('bench').find((e) => e.pos === pos);
  #isSlot = (pos) => Number.isInteger(pos) && pos >= 1 && pos <= BENCH_SLOTS;

  /** Client hỏi lúc mở lò lần đầu. */
  send = () => this.session.send(this.inventory.msg.bench(this.inventory.in('bench'), BENCH_SLOTS));

  /**
   * Client không nhận ra ô mà người chơi thả vào, lúc nào cũng xin ô trống đầu tiên, rồi đặt món vào ô mà server trả lời.
   * Vì vậy món đầu tiên nằm ở giữa: có món ở giữa thì nút tự xếp của client mới chạy.
   */
  #slotFor(pos) {
    return [CENTER, pos, 1, 2, 3, 4].find((p) => !this.#at(p)) ?? pos;
  }

  put({ pos, guid }) {
    const entry = this.inventory.find(guid, 'bag');
    if (!entry) return;
    if (this.#isSlot(pos) && entry.item.type === ITEM.EQUIP) this.inventory.toBench(entry, this.#slotFor(pos));
    else this.inventory.changed(entry); // client đã nhấc món này khỏi túi, báo lại để nó vẽ về chỗ cũ
  }

  take({ guid }) {
    const entry = this.inventory.find(guid, 'bench');
    if (entry) this.inventory.fromBench(entry);
  }

  /** Dời một món sang ô trống khác trên lò. Đổi chỗ hai món thì client không dời gì cả và gửi lên một danh sách rỗng. */
  move({ p }) {
    for (const { guid, pos } of Array.isArray(p) ? p : []) {
      const entry = this.inventory.find(guid, 'bench');
      if (entry && this.#isSlot(pos) && !this.#at(pos)) entry.pos = pos;
    }
  }

  /** Lý do chưa ghép được, null nếu ghép được. */
  #problem(bench, center) {
    if (!center || bench.length < BENCH_SLOTS) return SAYS.NOT_FULL;
    if (bench.some((e) => Math.abs(e.item.useLevel - center.item.useLevel) > LEVEL_GAP)) return SAYS.LEVELS;
    if (bench.some((e) => e.item.color !== center.item.color)) return SAYS.COLORS;
    if (bench.some((e) => e.gems.length)) return SAYS.HAS_GEMS;
    if (this.#nextOf(center)) return null;
    return center.item.tier ? SAYS.BEST : SAYS.OLD;
  }

  #nextOf({ item }) {
    const { items, fusions } = this.inventory.data;
    return items.get(fusions.get(item.id));
  }

  /** Lần ghép thử trong bài hướng dẫn luôn thành công, vì client nói sẵn là thành công. */
  #succeeds({ item }) {
    const { guide, wallet } = this.session;
    if (item.color === 1 && guide?.isTeaching(...TUTORIAL)) return true;
    return this.random() * 100 < wallet.perk(PERK.FUSE_RATE);
  }

  fuse() {
    const { inventory, session } = this;
    const bench = inventory.in('bench');
    const center = this.#at(CENTER);
    const problem = this.#problem(bench, center);
    if (problem) return session.send(msg.warning(problem));
    if (!this.pay({ silver: center.item.fuseCost })) return session.send(msg.warning(SAYS.NO_SILVER));
    const done = this.#succeeds(center);
    const spent = done ? bench : bench.filter((e) => e !== center);
    const silver = spent.reduce((sum, e) => sum + strengthenSpent(e.item, e.level), 0);
    if (silver) session.reward({ silver });
    for (const entry of spent) inventory.consume(entry);
    if (done) {
      const next = this.#nextOf(center);
      inventory.addToBench(next, CENTER, { quality: Math.max(center.quality, rollQuality(next, this.random)) });
      if (next.color >= FAMED_COLOR) session.game?.herald.say(NEWS.FORGED, session.character.name, plainName(next.name));
    }
    session.send(inventory.msg.fused(done));
    if (done) session.send(msg.warning(SAYS.DONE)); // câu client tự hiện là câu "hết lượt cướp" của Hộ tống, dùng nhầm mã
    return undefined;
  }
}
