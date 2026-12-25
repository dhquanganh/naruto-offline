import { DID } from './activity.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { UI } from './data/quests.js';
import * as sceneMsg from './messages.js';
import { PERK } from './vip.js';

const FEATURE = 'gesture';
const STARS = 5;
const SIGNS = 'abcdefghijkl'; // 12 con giáp, mỗi chữ là một hình trong bảng Kết ấn
const HAND = 3; // mỗi lượt kết ba ấn
export const SEAL_CARD = 250_017;
const PRICE_MAX = 10;
const FAST_MS = 400;
const FAST_LEVEL = 50;
/** Ấn đang cần chắc chắn có trong lượt này, ngoài ra còn có thể trúng do may. ƯỚC LƯỢNG. */
const GUIDED = 0.5;
export const gesturePrice = (over) => Math.min(PRICE_MAX, Math.floor(over / 5) + 1); // theo công thức của client
/** Bí kỹ khi sáng hết các ô của một sao, và mỗi lượt có ấn trúng. Các số này ghi trong bảng Kết ấn của client. */
export const starArcana = (star) => star * 100;
export const hitArcana = (star) => star + 5;

const fastStatus = (running) => [S2C.GESTURE_FAST, new BinaryWriter().bool(running).end()];

/**
 * Kết ấn: mỗi lượt ra ba ấn, trúng ấn đang cần thì sáng một ô. Sao thứ n có n + 1 ô; đủ năm sao là hết một vòng.
 * Trong gói gửi client, ô đã sáng là chữ hoa.
 */
export class Gestures {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, features: session.features });
    this.state = this.features.get(FEATURE, null) ?? this.#newRound();
    this.timer = null;
  }

  #sign = () => SIGNS[Math.floor(this.random() * SIGNS.length)];
  #newStar = (star) => Array.from({ length: star + 1 }, this.#sign).join('');
  #newRound = () => ({ stars: [this.#newStar(1)], lit: 0, hand: '' });
  #max = (code) => this.session.wallet.perk(code);

  send() {
    const { stars, lit, hand } = this.state;
    const last = stars.length - 1;
    const ug = stars.map((s, i) => (i < last ? s.toUpperCase() : s.slice(0, lit).toUpperCase() + s.slice(lit)));
    this.session.send([S2C.GESTURES, { ug: ug.join('|'), fg: hand, ugc: this.features.used('gesture') }]);
  }

  /** Trả tiền cho một lượt: lượt miễn phí, thẻ ấn chú, rồi tới phiếu và nguyên bảo. */
  #pay() {
    const over = this.features.used('gesture') - this.#max(PERK.GESTURE_FREE);
    const { inventory, pay } = this.session.team;
    if (over >= 0 && inventory.count(SEAL_CARD) > 0) {
      inventory.take(SEAL_CARD, 1);
      return true;
    }
    if (over >= 0 && !pay({ gold: gesturePrice(over) })) return false;
    this.features.use('gesture');
    return true;
  }

  /** Trả về false nếu không kết được nữa. */
  roll() {
    const { state, session } = this;
    if (this.features.used('gestureRound') >= this.#max(PERK.GESTURE_ROUNDS) || !this.#pay()) return false;
    const star = state.stars.length;
    const wanted = state.stars.at(-1)[state.lit];
    const hand = Array.from({ length: HAND }, this.#sign);
    const taught = star === 1 && session.guide?.isTeaching(UI.GESTURE, 1); // bài dạy kết ấn khen trúng cả hai lượt đầu
    if (taught || this.random() < GUIDED) hand[Math.floor(this.random() * HAND)] = wanted;
    state.hand = hand.join('');
    const hit = hand.includes(wanted);
    session.achievements?.streak('gestureHits', hit);
    if (!hit) session.achievements?.count('gestureMiss');
    if (hit) {
      state.lit += 1;
      const done = state.lit > star;
      this.#reward(hitArcana(star) + (done ? starArcana(star) : 0));
      if (done) this.#starDone(star);
    }
    this.features.set(FEATURE, this.state);
    this.send();
    session.activity?.record(DID.GESTURE);
    session.team.sendWallet();
    return true;
  }

  #reward(base) {
    const arcana = Math.round(base * (this.session.holiday?.rate('gesture') ?? 1));
    this.session.reward({ arcana });
    this.session.send(sceneMsg.awardHint({ arcana }, [], this.session.game.itemMsg));
  }

  #starDone(star) {
    this.session.achievements?.count(`gesture:${star}`);
    if (star < STARS) {
      this.state.stars.push(this.#newStar(star + 1));
      this.state.lit = 0;
      return;
    }
    this.features.use('gestureRound');
    this.state = { ...this.#newRound(), hand: this.state.hand };
    this.session.story?.happened('gesture');
  }

  // ---- Kết ấn nhanh ----

  startFast() {
    if (this.timer || (this.session.character.level < FAST_LEVEL && !this.#max(PERK.FAST_GESTURE))) return;
    const rounds = this.features.used('gestureRound');
    this.session.send(fastStatus(true));
    this.timer = setInterval(() => {
      if (!this.roll() || this.features.used('gestureRound') > rounds) this.stopFast();
    }, FAST_MS);
    this.timer.unref();
  }

  /** Dừng khi người chơi bấm, hết lượt, hết tiền, xong một vòng, hoặc thoát game. */
  stopFast() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.session.send(fastStatus(false));
  }
}
