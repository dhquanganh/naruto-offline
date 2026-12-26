import { S2C } from './commands.js';
import { plainName } from './text.js';

const MINUTE = 60_000;
const TICK_MS = 15_000;
/** Client: 1 là chữ chạy trên đầu màn hình, 3 là dòng trong khung chat; sayType 1 thì chạy chữ thêm một lần. */
const IN_CHAT = 3;
const ALSO_RUNNING = 1;
const CHAT_ONLY = 2;

/** Mã câu trong bảng announcement của game. */
export const NEWS = {
  LEVEL: 120, FEAST: 121, ACHIEVEMENT: 300, FORGED: 500, GOT: 600, MATE: { 5: 602, 6: 601, 7: 603 }, ARENA_STREAK: 631, LEAF_WAR_STREAK: 702, DICE: 1000, PET: 1004,
  FLED: { desert: 107, akatsuki: 207 }, KILLED: { desert: 103, akatsuki: 203 },
};
/** Câu báo trước 10 phút, 5 phút, lúc bắt đầu và lúc kết thúc của từng sự kiện theo giờ. */
const SCHEDULE = { desert: [104, 105, 106, 112], akatsuki: [204, 205, 206, 212], leafWar: [null, null, 700, 701] };
const LEVEL_STEP = 10;
const FIRST_LEVEL = 30;
const LEAF_WAR_STREAK = 5;

/** Loa của server: báo cho mọi người đang chơi những chuyện đáng chú ý, bằng câu chữ có sẵn trong bảng của game. */
export class Herald {
  constructor(game) {
    Object.assign(this, { game, minute: null });
  }

  /** Vài câu trong bảng viết sai chỗ điền tên, như "| param2 |" hay "[param1]". */
  #text(id, params) {
    const text = this.game.data.announcements.get(id);
    return text?.replace(/\|[\s.]*param(\d)\s*\|?|param(\d)/g, (_, a, b) => params[(a ?? b) - 1] ?? '');
  }

  #send(sessions, sayType, id, params) {
    const text = this.#text(id, params);
    if (text) for (const session of sessions) session.send([S2C.ANNOUNCEMENT, { type: IN_CHAT, msg: text, sayType }]);
  }

  say = (id, ...params) => this.#send(this.game.players(), ALSO_RUNNING, id, params);
  /** Chỉ những người này thấy, trong khung chat. */
  tell = (sessions, id, ...params) => this.#send(sessions, CHAT_ONLY, id, params);

  // ---- Theo giờ ----

  start() {
    this.timer ??= setInterval(() => this.tick(), TICK_MS).unref();
  }
  stop() { clearInterval(this.timer); }

  #windowsOf = (key) => (key === 'leafWar' ? this.game.leafWar : this.game.worldBoss(key)).windows;

  /** Mỗi phút chỉ báo một lần. */
  tick(now = new Date(this.game.clock())) {
    const minute = Math.floor(now.getTime() / MINUTE);
    if (minute === this.minute || !this.game.players().length) return;
    this.minute = minute;
    const today = now.getHours() * 60 + now.getMinutes();
    for (const [key, [early, soon, open, over]] of Object.entries(SCHEDULE)) {
      for (const { from, to } of this.#windowsOf(key)) {
        for (const [id, when] of [[early, from - 10], [soon, from - 5], [open, from], [over, to]]) if (id && when === today) this.say(id);
      }
    }
  }

  // ---- Chuyện của người chơi ----

  leveled(name, before, level) {
    const mark = Math.floor(level / LEVEL_STEP) * LEVEL_STEP;
    if (mark > before && mark >= FIRST_LEVEL) this.say(NEWS.LEVEL, name, mark);
  }

  /** Vừa có một đồng đội từ hạng A trở lên. */
  joined(name, ninja) {
    if (ninja.rank >= 5) this.say(NEWS.MATE[ninja.rank] ?? NEWS.GOT, name, plainName(ninja.name));
  }

  /** Loa báo bằng câu tự viết, khi bảng của game không có câu nào hợp. */
  #shout(text) { for (const session of this.game.players()) session.send([S2C.ANNOUNCEMENT, { type: IN_CHAT, msg: `<font color="#FFCC00">${text}</font>`, sayType: ALSO_RUNNING }]); }

  /** Giải liên server vừa có nhà vô địch. */
  crowned({ season, fighter }) { this.#shout(`Giải liên server kỳ ${season} đã kết thúc! Chúc mừng nhà vô địch ${fighter.name} (${fighter.zone}). Tượng của người chiến thắng được dựng giữa Làng Lá.`); }
  /** Nhà vô địch vừa vào game, như câu 901 trong bảng của bản gốc. */
  championCame({ season, fighter }) { this.#shout(`Quán quân liên server kỳ ${season}, ${fighter.name}, đã vào game!`); }

  bossHurt(key, boss, mark, marks) { this.say(NEWS.FLED[key] + marks.indexOf(mark), boss); }
  /** Câu của Hoang mạc chỉ có chỗ cho một tên. */
  bossKilled(key, boss, killer) { this.say(NEWS.KILLED[key], ...(key === 'desert' ? [killer] : [boss, killer])); }
  leafWarStreak(name, streak) { if (streak >= LEAF_WAR_STREAK && streak % LEAF_WAR_STREAK === 0) this.say(NEWS.LEAF_WAR_STREAK, name, streak); }
}
