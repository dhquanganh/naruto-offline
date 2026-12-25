import * as characterModel from '../../models/character.model.js';
import { DICE_GOAL, DICE_STEP } from '../data/fun.js';
import { Features } from '../features.js';
import { NEWS } from '../herald.js';
import { PRIZE } from '../income-messages.js';
import { awardHint } from '../messages.js';
import { thingsOf } from '../rewards.js';
import { WEEK_MS, midnight, weekStart } from '../calendar.js';
import * as msg from './messages.js';

const FEATURE = 'dice';
const [TURNS, KEEPS] = ['diceTurns', 'diceKeeps'];
const RIVALS = 28;
const RIVAL_BEST = 72; // chuỗi thắng của bot đứng đầu lúc hết tuần
const LOG_MAX = 30;
const SHOWN_TIMES = 3; // client tự lấy 3 trừ đi số lượt đã dùng để hiện số còn lại
const FRESH = { streak: 0, best: 0, mine: null, failed: false, claimed: [], log: [] };
const sum = (dice) => dice.reduce((a, b) => a + b, 0);

/** Đoán "Lớn" là điểm của mình hơn Tsunade. Bằng điểm thì tính là đoán đúng. */
export const isRight = (mine, hers, big) => sum(mine) === sum(hers) || (sum(mine) > sum(hers)) === big;

/** Tsunade cá cược: nhìn ba viên xúc xắc của mình rồi đoán lớn hơn hay nhỏ hơn của Tsunade. Quà theo chuỗi thắng, đua chuỗi thắng theo tuần. */
export class Dice {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random });
  }

  #week = () => weekStart(this.now());
  #stateOf(features) {
    const state = features.get(FEATURE, {});
    return state.week === this.#week() ? state : { ...FRESH, week: this.#week() };
  }
  get state() { return this.#stateOf(this.session.features); }
  #save(change) { this.session.features.set(FEATURE, { ...this.state, ...change }); }

  get #rules() { return this.session.game.settings.get('dice'); }
  #price() {
    const { keepPrice, keepPriceMax, freeKeeps } = this.#rules;
    return Math.min(keepPriceMax, keepPrice * Math.max(1, this.session.features.used(KEEPS) - freeKeeps + 1));
  }
  #throw = () => Array.from({ length: 3 }, () => 1 + Math.floor(this.random() * 6));

  #sendState() {
    const { features } = this.session;
    const { streak, failed, mine } = this.state;
    const { turns, freeKeeps } = this.#rules;
    const usedOf = (most, name) => SHOWN_TIMES - Math.max(0, most - features.used(name));
    this.session.send(msg.diceState({ waiting: Boolean(mine) && !failed, streak, failed, keeps: usedOf(freeKeeps, KEEPS), turns: usedOf(turns, TURNS), price: this.#price() }));
  }

  #sendBoxes() {
    const { best, claimed } = this.state;
    this.session.send(msg.diceBoxes(this.#rules.boxes.map(({ items }, i) => {
      const id = (i + 1) * DICE_STEP;
      return { id, items, state: claimed.includes(id) ? PRIZE.TAKEN : best >= id ? PRIZE.READY : PRIZE.LOCKED };
    })));
  }

  /** Mở bảng. Đang chờ đoán thì cho xem lại xúc xắc của mình. */
  open() {
    const { mine, failed } = this.state;
    this.#sendBoxes();
    if (mine && !failed) this.session.send(msg.diceThrown(false, mine));
    this.#sendState();
  }

  sendEnds() { this.session.send(msg.diceEnds(midnight(this.#week(), 7))); }
  sendLog() { this.session.send(msg.diceLog(this.state.log)); }

  sendRanking() {
    const { game } = this.session;
    const passed = (this.now() - this.#week()) / WEEK_MS;
    const bots = Array.from({ length: RIVALS }, (_, i) => ({ name: game.arenaBots.nameOf(15 + i * 13), wins: Math.round(RIVAL_BEST * passed ** 0.8 * (1 - i / (RIVALS + 4))) }));
    const players = characterModel.listActive().map((c) => ({ name: c.name, wins: this.#stateOf(new Features(c.id)).best }));
    this.session.send(msg.diceRanking([...players, ...bots].filter((r) => r.wins > 0).sort((a, b) => b.wins - a.wins)));
  }

  challenge() {
    const { mine, failed } = this.state;
    if (failed) return this.#sendState();
    if (!mine) {
      const { turns } = this.#rules;
      if (this.session.features.used(TURNS) >= turns) return this.session.notify('Hết lượt', `Mỗi ngày có ${turns} lượt thách đấu Tsunade.`);
      this.#save({ mine: this.#throw() });
    }
    this.session.send(msg.diceThrown(false, this.state.mine));
    return this.#sendState();
  }

  guess({ big }) {
    const { mine, failed, streak, best } = this.state;
    if (!mine || failed) return;
    const hers = this.#throw();
    const right = isRight(mine, hers, big === 1);
    if (right) {
      const wins = streak + 1;
      const isDone = wins >= DICE_GOAL;
      this.#save({ mine: null, streak: isDone ? 0 : wins, best: Math.max(best, wins) });
      if (isDone) this.session.features.use(TURNS);
    } else this.#save({ failed: true });
    this.session.send(msg.diceThrown(right, mine, hers));
    this.#sendState();
    if (!right || (streak + 1) % DICE_STEP) return;
    this.#sendBoxes();
    this.session.game.herald.say(NEWS.DICE, this.session.character.name, streak + 1);
  }

  /** Vừa thua: giữ chuỗi thắng (vài lần đầu trong ngày miễn phí) hoặc bỏ, chơi lại từ đầu. */
  answer({ correct }) {
    const { features, team } = this.session;
    if (!this.state.failed) return;
    if (correct === 1) {
      if (features.used(KEEPS) >= this.#rules.freeKeeps && !team.pay({ gold: this.#price() })) {
        this.session.notify('Không đủ nguyên bảo', `Cần ${this.#price()} nguyên bảo hoặc phiếu để giữ chuỗi thắng.`);
        return this.#sendState();
      }
      features.use(KEEPS);
      this.#save({ failed: false, mine: null });
    } else {
      features.use(TURNS);
      this.#save({ failed: false, mine: null, streak: 0 });
    }
    return this.#sendState();
  }

  /** award: chuỗi thắng của hộp quà, 0 là nhận hết. */
  claim({ award }) {
    const { best, claimed, log } = this.state;
    const ready = this.#rules.boxes.map(({ items }, i) => ({ id: (i + 1) * DICE_STEP, items })).filter((b) => best >= b.id && !claimed.includes(b.id) && (award === 0 || award === b.id));
    if (!ready.length) return;
    const counts = new Map();
    for (const [id, count] of ready.flatMap((b) => b.items)) counts.set(id, (counts.get(id) ?? 0) + count);
    const items = thingsOf(this.session.game, [...counts]);
    this.#save({ claimed: [...claimed, ...ready.map((b) => b.id)], log: [...log, ...ready.map((b) => ({ wins: b.id, at: this.now() }))].slice(-LOG_MAX) });
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
    this.#sendBoxes();
  }
}
