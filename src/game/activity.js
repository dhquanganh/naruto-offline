import { S2C } from './commands.js';
import { COINS } from './data/festival.js';
import { today } from './features.js';
import { awardHint, awardObject } from './messages.js';

/** Cột evt của bảng huoyuedu.xml; từ 101 là việc chỉ Con đường Hokage đếm. Những việc cần người chơi khác (bang chiến...) không có ở đây. */
export const DID = { LOGIN: 1, STRENGTHEN: 2, VIGOUR: 3, CAT: 4, GESTURE: 5, FOSTER: 6, ARENA: 7, GATE: 9, ESCORT: 10, ROB: 11, ELITE: 12, EXPEDITION: 13, BOSS: 14, FARM: 15, RECRUIT: 16, TOWER: 19, TOWER_TOP: 20, WASH: 101, TRANSFORM: 102, PET: 103 };

const ITEM = { SCROLL_B: 250_501, SCROLL_A: 250_502, GEMS: 250_101, FEATHER: 250_013, JADE: 110_001, GOLD_CHEST: 250_040, SILVER_CHEST: 250_041, CARD_B: 250_120, CARD_A: 250_121, CARD_S: 250_122, SEAL: 250_017 };
/** Mốc điểm tiên phong trong ngày và quà. ƯỚC LƯỢNG: bảng quà gốc chỉ có trên server của nhà phát hành. */
const SCORE_PRIZES = [
  { score: 30, items: [[ITEM.SEAL, 5]] },
  { score: 60, items: [[ITEM.SILVER_CHEST, 1]] },
  { score: 100, items: [[ITEM.JADE, 10]] },
  { score: 150, items: [[ITEM.FEATHER, 5]] },
  { score: 200, items: [[ITEM.SCROLL_A, 2]] },
  { score: 300, items: [[ITEM.GOLD_CHEST, 2]], reward: { gift: 50 } },
];
/** Quà theo số ngày điểm danh trong tháng. */
const CHECK_IN_PRIZES = [
  { score: 3, items: [[ITEM.SCROLL_B, 5]] },
  { score: 7, items: [[ITEM.CARD_B, 3]] },
  { score: 12, items: [[ITEM.GEMS, 3]] },
  { score: 18, items: [[ITEM.CARD_A, 3]] },
  { score: 24, items: [[ITEM.JADE, 60]] },
  { score: 28, items: [[ITEM.CARD_S, 2]], reward: { gift: 200 } },
];
const LATE_PRICE = 10; // điểm danh bù
const DAY = 'activity';
const MONTH = 'checkIn';

/** Điểm tiên phong mỗi ngày và điểm danh hằng tháng. */
export class Activity {
  constructor(session, { now = () => new Date() } = {}) {
    Object.assign(this, { session, now, features: session.features, rows: session.game.data.activities });
  }

  #day() {
    const state = this.features.get(DAY, { day: '' });
    return state.day === today() ? state : { day: today(), scores: {}, counts: {}, claimed: [] };
  }

  #month() {
    const now = this.now();
    const month = `${now.getFullYear()}-${now.getMonth() + 1}`;
    const state = this.features.get(MONTH, { month: '' });
    return state.month === month ? state : { month, days: [], claimed: [] };
  }

  #open = (row) => {
    const { level } = this.session.character;
    return level >= row.from && level <= row.to && Object.values(DID).includes(row.event);
  };

  #total = ({ scores }) => Object.values(scores).reduce((a, b) => a + b, 0);

  /** Ghi nhận người chơi vừa làm một việc. target: phó bản hay chiến dịch nào; amount: số lần, hoặc lượng tinh lực đã tiêu. */
  record(event, { target = 1, amount = 1 } = {}) {
    this.session.road?.record(event, { target, amount });
    this.session.metrics?.add(`did${event}`, event === DID.STRENGTHEN ? 1 : amount);
    const state = this.#day();
    for (const row of this.rows.filter((r) => r.event === event && this.#open(r))) {
      const perStep = event === DID.VIGOUR ? row.param : 1;
      if (perStep === 1 && row.param !== target) continue;
      const before = state.counts[row.type] ?? 0;
      state.counts[row.type] = before + amount;
      const score = Math.min(row.max, Math.floor(state.counts[row.type] / perStep) * row.score);
      if (score === (state.scores[row.type] ?? 0)) continue;
      state.scores[row.type] = score;
      this.session.send([S2C.ACTIVITY_SCORE, { type: row.type, sfi: score, score: this.#total(state) }]);
    }
    this.features.set(DAY, state);
  }

  // ---- Bảng Tiên phong ----

  #award = ({ items = [], reward = {} }) => {
    const { data, itemMsg } = this.session.game;
    const list = items.map(([id, count]) => ({ item: data.items.get(id), count })).filter((i) => i.item);
    return { reward, items: list, view: awardObject(reward, list, itemMsg.itemObject) };
  };

  send() {
    const day = this.#day();
    const month = this.#month();
    const prizes = (list, claimed) => list.map((p, i) => ({ id: i + 1, score: p.score, prized: claimed.includes(i + 1), award: this.#award(p).view }));
    this.session.send([S2C.ACTIVITY, {
      score: this.#total(day),
      states: this.rows.filter(this.#open).map((r) => ({ type: r.type, score: day.scores[r.type] ?? 0 })),
      prized: prizes(SCORE_PRIZES, day.claimed),
      checkin: month.days,
      checkinprized: prizes(CHECK_IN_PRIZES, month.claimed),
    }]);
  }

  #give(prize) {
    const { reward, items } = this.#award(prize);
    this.session.reward(reward, items);
    this.session.send(awardHint(reward, items, this.session.game.itemMsg));
  }

  claim({ id }) {
    const state = this.#day();
    const prize = SCORE_PRIZES[id - 1];
    if (!prize || state.claimed.includes(id) || this.#total(state) < prize.score) return;
    state.claimed.push(id);
    this.features.set(DAY, state);
    this.#give(prize);
    this.session.festival?.give(this.session.festival.coins(COINS.ACTIVITY[id - 1]));
    this.session.send([S2C.ACTIVITY_CLAIMED, { id }]);
  }

  // ---- Điểm danh ----

  checkIn({ day }) {
    const state = this.#month();
    const date = this.now().getDate();
    if (!Number.isInteger(day) || day < 1 || day > date || state.days.includes(day)) return;
    if (day < date && !this.session.team.pay({ gold: LATE_PRICE })) return;
    state.days.push(day);
    this.features.set(MONTH, state);
    this.session.send([S2C.CHECKED_IN, { day }]);
  }

  claimCheckIn({ id }) {
    const state = this.#month();
    const prize = CHECK_IN_PRIZES[id - 1];
    if (!prize || state.claimed.includes(id) || state.days.length < prize.score) return;
    state.claimed.push(id);
    this.features.set(MONTH, state);
    this.#give(prize);
    this.session.send([S2C.CHECK_IN_CLAIMED, { id }]);
  }
}
