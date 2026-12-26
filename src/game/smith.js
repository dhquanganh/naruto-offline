import { SCROLLS } from './loot.js';
import * as msg from './messages.js';
import { plainName } from './text.js';

const SET = 5; // số cuộn hạng dưới đổi một cuộn hạng trên, theo mô tả của cuộn. Tách ra cũng được chừng ấy: bảng của game không ghi số của thợ rèn
/** Cuộn thăng cấp nhẫn giả, từ hạng B lên SSS. */
const LADDER = SCROLLS.map((s) => s.id).reverse();
const MANY = 10;
const CHOICE = /^@smith_(up|down)(?:_(\d)_(\d{1,6}))?$/;

const count = (value) => value.toLocaleString('vi-VN');
const nameOf = (scroll) => plainName(scroll.name);
/** "Cuộn (SS)" -> "SS". */
const rankOf = (scroll) => /\((\w+)\)/.exec(nameOf(scroll))?.[1] ?? nameOf(scroll);

/** Gộp cuộn thăng cấp lên hạng trên, và nhờ Thợ rèn ở Làng Lá tách xuống hạng dưới. */
export class Smith {
  constructor(session) {
    this.session = session;
    this.scrolls = LADDER.map((id) => session.game.data.items.get(id)).filter(Boolean);
  }

  handles = (item) => this.scrolls.includes(item);

  #have = (scroll) => this.session.team.inventory.count(scroll.id);

  /** Đổi number lần từ cuộn thứ step. Trả về { from, to, spent, made }, hoặc { refused } là lý do. */
  #trade(way, step, number) {
    const { inventory } = this.session.team;
    const from = this.scrolls[step];
    const to = this.scrolls[step + (way === 'up' ? 1 : -1)];
    if (!from || !to || number < 1) return { refused: 'Cuộn này không đổi được nữa.' };
    const [spent, made] = way === 'up' ? [number * SET, number] : [number, number * SET];
    if (this.#have(from) < spent) return { refused: `Cần ${count(spent)} ${nameOf(from)}, bạn đang có ${count(this.#have(from))}.` };
    if (inventory.spaceFor(to) < made) return { refused: 'Túi và kho đều đầy, hãy chừa một ô trống.' };
    inventory.take(from.id, spent);
    inventory.add(to, made);
    return { from, to, spent, made };
  }

  /** Bấm đúp vào cuộn trong túi: gộp một lần. */
  use(item) {
    const { session } = this;
    const step = this.scrolls.indexOf(item);
    if (step === this.scrolls.length - 1) return session.notify(nameOf(item), 'Đây là hạng cao nhất, dùng để thăng cấp nhẫn giả. Thợ rèn ở Làng Lá tách được thành cuộn hạng dưới.');
    const { refused, to, made } = this.#trade('up', step, 1);
    if (refused) return session.notify('Chưa gộp được', refused);
    return session.send(msg.awardHint({}, [{ item: to, count: made }], session.game.itemMsg));
  }

  // ---- Thợ rèn ----

  /** Gọi khi chọn một dòng trong hội thoại. Trả về câu nói tiếp. */
  talk(command) {
    const [, way, step, number] = CHOICE.exec(command) ?? [];
    if (!way) return null;
    const done = step && this.#trade(way, Number(step), Number(number));
    const said = !done ? (way === 'up' ? `Cứ ${SET} cuộn hạng dưới, ta gộp thành một cuộn hạng trên.` : `Một cuộn hạng trên, ta tách ra ${SET} cuộn hạng dưới.`)
      : done.refused ?? `Xong! ${count(done.spent)} ${nameOf(done.from)} đã thành ${count(done.made)} ${nameOf(done.to)}.`;
    return { tell: `${said}<br>Bạn đang có cuộn: ${this.scrolls.map((s) => `${rankOf(s)}\u00a0${count(this.#have(s))}`).join(', ')}.`, options: this.#menu(way) };
  }

  /** Mỗi hạng đang đủ cuộn để đổi là một dòng: đổi 1, 10 lần, hoặc đổi hết. Khung chữ của client hẹp nên chỉ ghi chữ của hạng. */
  #menu(way) {
    const rows = this.scrolls.flatMap((from, step) => {
      const to = this.scrolls[step + (way === 'up' ? 1 : -1)];
      const most = Math.floor(this.#have(from) / (way === 'up' ? SET : 1));
      if (!to || !most) return [];
      const choice = (label, number) => ({ label, command: `@smith_${way}_${step}_${number}` });
      const first = way === 'up' ? `Gộp ${SET} ${rankOf(from)} thành ${rankOf(to)}` : `Tách ${rankOf(from)} thành ${SET} ${rankOf(to)}`;
      return [[choice(first, 1), ...(most > MANY ? [choice(`x${MANY}`, MANY)] : []), ...(most > 1 ? [choice(`Hết (x${count(most)})`, most)] : [])]];
    });
    return [...rows, { label: 'Quay lại', command: '@main' }];
  }
}
