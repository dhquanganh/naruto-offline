import * as worldModel from '../../models/world.model.js';
import { BETS, BLINK, BOARD, CELL_KINDS, THING, TRAIN } from '../data/fun.js';
import { PERK } from '../vip.js';
import * as msg from './messages.js';

const FEATURE = 'slot';
const STORE = 'slot';
export const SLOT_UI = 321;
const MAX_BET = 99; // hai chữ số trên bàn
const MAX_SCORE = 10_000_000;
const BUYS_SHOWN = 19;
const FORBIDDEN = BOARD.indexOf(0);

/** Ô mà bàn quay dừng lại. weights: bảng tỉ lệ theo CELL_KINDS. */
export function spin(weights, random) {
  const weightOf = (cell) => weights[CELL_KINDS.indexOf(cell)].weight;
  let left = random() * BOARD.reduce((sum, cell) => sum + weightOf(cell), 0);
  return Math.max(0, BOARD.findIndex((cell) => (left -= weightOf(cell)) < 0));
}
/** Các ô được tính: ô dừng, thêm ba ô nếu trúng Blink, thêm năm ô liền nhau nếu trúng Bonus. */
export function roll(weights, random = Math.random) {
  const first = spin(weights, random);
  const again = () => { let cell; do cell = spin(weights, random); while (typeof BOARD[cell] !== 'number'); return cell; };
  if (BOARD[first] === BLINK) return [first, again(), again(), again()];
  if (BOARD[first] !== TRAIN) return [first];
  const head = Math.floor(random() * BOARD.length);
  return [first, ...Array.from({ length: 5 }, (_, i) => (head - i + BOARD.length) % BOARD.length)];
}
/** Điểm thắng. bets: số lệnh đặt vào từng ô cược. */
export const scoreOf = (cells, bets, pointsPerOrder) => cells.reduce((sum, c) => sum + (bets[BETS.indexOf(BOARD[c])] ?? 0) * (Number(BOARD[c]) || 0), 0) * pointsPerOrder;

/** Tìm mỹ vị: đặt Lệnh Mỹ thực, trúng thì được điểm, đoán đúng lớn nhỏ thì gấp đôi, điểm đổi quà ở cửa hàng. */
export class Slot {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random });
    this.score = session.features.get(FEATURE, { score: 0 }).score;
  }

  #save(score) {
    this.score = Math.min(MAX_SCORE, score);
    this.session.features.set(FEATURE, { score: this.score });
  }

  get #rules() { return this.session.game.settings.get('slot'); }
  /** Giá giữ trọn điểm khi đoán sai. */
  get #insurance() { return Math.max(2, Math.ceil(this.score / 100)); }

  send() {
    const { data, itemMsg } = this.session.game;
    const buys = (worldModel.get(STORE)?.buys ?? []).map(({ name, id }) => ({ name, item: data.items.get(id) })).filter((b) => b.item);
    this.session.send(msg.slotInfo({ score: this.score, insurance: this.#insurance, buys }, itemMsg));
  }

  start({ arr }) {
    const bets = BETS.map((_, i) => (Number.isInteger(arr?.[i]) ? Math.min(MAX_BET, Math.max(0, arr[i])) : 0));
    const count = bets.reduce((a, b) => a + b, 0);
    const { inventory } = this.session.team;
    if (this.score) return this.send();
    if (!count || inventory.count(THING.FOOD_ORDER) < count) return this.session.send(msg.slotResult({ cells: [FORBIDDEN], score: 0, insurance: 2 })); // bàn đang quay, phải cho dừng
    inventory.take(THING.FOOD_ORDER, count);
    const { weights, pointsPerOrder } = this.#rules;
    const cells = roll(weights, this.random);
    this.#save(scoreOf(cells, bets, pointsPerOrder));
    return this.session.send(msg.slotResult({ cells, score: this.score, insurance: this.#insurance }));
  }

  #collect(points) {
    this.#save(0);
    this.session.reward({ points });
    this.session.team.sendWallet();
  }

  guess({ daxiaotype, isbaodi }) {
    if (!this.score) return;
    const insured = isbaodi === 1 && this.session.wallet.perk(PERK.SLOT) > 0 && this.session.team.pay({ gold: this.#insurance });
    const right = this.random() < this.#rules.guessChance;
    const { score } = this;
    if (right) this.#save(score * 2);
    else this.#collect(insured ? score : Math.floor(score / 2));
    this.session.send(msg.slotGuess({ big: right === (daxiaotype === 1), score: this.score, insurance: this.#insurance }));
  }

  claim() {
    const { score } = this;
    if (score) this.#collect(score);
    this.session.send(msg.slotClaimed(score));
  }

  /** Có người vừa đổi điểm lấy một món: hiện lên bảng tin của mọi người. */
  static tellBuy(game, { name, item }) {
    const buys = [...(worldModel.get(STORE)?.buys ?? []), { name, id: item.id }].slice(-BUYS_SHOWN);
    worldModel.save(STORE, { buys });
    for (const player of game.players()) player.send(msg.slotBought({ name, item }, game.itemMsg));
  }
}
