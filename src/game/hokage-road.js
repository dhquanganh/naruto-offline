import { DID } from './activity.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { today } from './features.js';
import { JADE } from './foster.js';
import { awardHint, writeAward } from './messages.js';

const FEATURE = 'road';
const MAX_STARS = 500;
/** Hộp quà theo số sao trong ngày. Mốc sao ghi trong mô tả của từng hộp. */
const BOXES = [[25, 295_112], [50, 295_111], [75, 295_110], [100, 295_109], [150, 295_108], [220, 295_107], [320, 295_106], [450, 295_105]].map(([stars, item]) => ({ stars, item }));
/** Mã việc trong bảng hyzl.xml -> việc người chơi làm. Việc không có ở đây thì cần người chơi khác, nên không hiện. */
const EVENT_OF = {
  1: DID.RECRUIT, 2: DID.FOSTER, 3: DID.GESTURE, 5: DID.PET, 6: DID.TRANSFORM, 8: DID.STRENGTHEN, 9: DID.WASH, 10: DID.GATE, 11: DID.VIGOUR, 51: DID.CAT, 52: DID.ESCORT, 53: DID.ROB, 54: DID.ARENA, 55: DID.BOSS, 56: DID.TOWER,
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [12 + i, DID.ELITE])),
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [31 + i, DID.EXPEDITION])),
};
const OTHER_JADE = 119_000; // Ngọc xanh có hai mã, bảng Bồi dưỡng chỉ đếm mã kia
const MONEY = { 1: 'exp', 2: 'silver', 4: 'arcana', 5: 'gift', 6: 'fame', 18: 'transform' };

/** Con đường Hokage: việc hằng ngày, mỗi việc nhiều bậc thưởng; nhận thưởng được sao, gom sao mở hộp. */
export class HokageRoad {
  constructor(session) {
    Object.assign(this, { session, features: session.features });
    this.tasks = session.game.data.road.filter((t) => EVENT_OF[t.id]);
  }

  #state() {
    const state = this.features.get(FEATURE, { day: '' });
    return state.day === today() ? state : { day: today(), counts: {}, claimed: {}, stars: 0, boxes: [] };
  }

  #open = (task) => this.session.character.level >= task.from && this.session.character.level <= task.to;

  /** Bậc kế tiếp và số bậc đang nhận được. */
  #progress(task, { counts, claimed }) {
    const count = counts[task.id] ?? 0;
    const taken = claimed[task.id] ?? 0;
    const reached = task.steps.filter((s) => count >= s.count).length;
    return { count, taken, ready: reached - taken, step: task.steps[Math.min(taken, task.steps.length - 1)], done: taken >= task.steps.length };
  }

  #awardOf({ item }, amount) {
    if (item < 0) return { reward: { [MONEY[-item] ?? 'silver']: amount }, items: [] };
    const found = this.session.game.data.items.get(item === OTHER_JADE ? JADE : item);
    return { reward: {}, items: found ? [{ item: found, count: amount }] : [] };
  }

  #writeTask(w, task, state) {
    const p = this.#progress(task, state);
    const { reward, items } = this.#awardOf(task, p.step.amount);
    w.ints(task.id, p.count, p.step.count, task.steps.length - p.taken); // còn mấy bậc, 0 thì client đóng dấu hoàn thành
    writeAward(w, reward, items, this.session.game.itemMsg.writeItem);
    return w.ints(Number(p.done), p.ready); // nhận được mấy bậc ngay bây giờ
  }

  send() {
    const state = this.#state();
    const { data, itemMsg } = this.session.game;
    const w = new BinaryWriter();
    w.list(this.tasks.filter(this.#open), (_, task) => this.#writeTask(w, task, state));
    w.list([...BOXES.entries()], (_, [i, box]) => {
      w.ints(i + 1, box.stars).bool(state.boxes.includes(i + 1));
      const item = data.items.get(box.item);
      writeAward(w, {}, item ? [{ item, count: 1 }] : [], itemMsg.writeItem);
    });
    this.session.send([S2C.ROAD, w.ints(state.stars, MAX_STARS).end()]);
  }

  /** Gọi mỗi khi người chơi làm một việc, cùng tham số với Activity.record. */
  record(event, { target = 1, amount = 1 } = {}) {
    const state = this.#state();
    const tasks = this.tasks.filter((t) => EVENT_OF[t.id] === event && this.#open(t) && (t.param === target || ![DID.ELITE, DID.EXPEDITION].includes(event)));
    if (!tasks.length) return;
    for (const task of tasks) state.counts[task.id] = (state.counts[task.id] ?? 0) + amount;
    this.features.set(FEATURE, state);
    for (const task of tasks) this.#sendTask(task, state);
  }

  #sendTask = (task, state) => this.session.send([S2C.ROAD_TASK, this.#writeTask(new BinaryWriter(), task, state).int(state.stars).end()]);

  /** Nhận một bậc thưởng của một việc, kèm số sao của việc đó. */
  claim({ taskid }) {
    const state = this.#state();
    const task = this.tasks.find((t) => t.id === taskid);
    if (!task || !this.#open(task)) return;
    const { ready, step, taken } = this.#progress(task, state);
    if (ready <= 0) return;
    state.claimed[task.id] = taken + 1;
    state.stars = Math.min(MAX_STARS, state.stars + task.stars);
    this.features.set(FEATURE, state);
    this.#give(this.#awardOf(task, step.amount));
    this.#sendTask(task, state);
  }

  openBox({ level }) {
    const state = this.#state();
    const box = BOXES[level - 1];
    if (!box || state.boxes.includes(level) || state.stars < box.stars) return;
    state.boxes.push(level);
    this.features.set(FEATURE, state);
    this.#give(this.#awardOf({ item: box.item }, 1));
    this.send();
  }

  #give({ reward, items }) {
    this.session.reward(reward, items);
    this.session.send(awardHint(reward, items, this.session.game.itemMsg));
  }
}
