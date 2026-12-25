import * as worldModel from '../../models/world.model.js';
import { BLESS_MAX, THING } from '../data/fun.js';
import { awardHint } from '../messages.js';
import { thingsOf } from '../rewards.js';
import { midnight, weekStart } from '../calendar.js';
import * as msg from './messages.js';

const FEATURE = 'realm';
const STORE = 'realm';
const GOLD_TIMES = 'realmGold';
const WINNERS_SHOWN = 6;
const GOLD = 1; // cách quay client gửi lên: 0 dùng ngọc, 1 dùng nguyên bảo

/** Trúng ô nào. blessing: điểm chúc phúc dùng cho lần này, 100 điểm thì giải lớn dễ trúng gấp đôi. */
export function pickCell(cells, blessing, random = Math.random) {
  const weights = cells.map(({ weight, big }) => weight * (big ? 1 + blessing / 100 : 1));
  let left = random() * weights.reduce((a, b) => a + b, 0);
  return Math.max(0, weights.findIndex((w) => (left -= w) < 0));
}

/** Lục Đạo Bí Cảnh: thả linh hồn đi tìm báu vật bằng Ngọc trai đen hoặc nguyên bảo. */
export class SecretRealm {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random });
    this.state = session.features.get(FEATURE, { blessing: 0, pending: null });
  }

  #save(change) {
    Object.assign(this.state, change);
    this.session.features.set(FEATURE, this.state);
  }

  get #rules() { return this.session.game.settings.get('realm'); }
  #prize = (cell) => ({ items: thingsOf(this.session.game, this.#rules.cells[cell].items) });
  get #goldMax() { return this.#rules.goldTimes + this.#rules.goldTimesPerVip * this.session.wallet.vip.level; }
  get #goldUsed() { return this.session.features.used(GOLD_TIMES); }

  /** Những người trúng giải lớn gần đây; server mới thì lấy tên các bot cho đủ bảng. */
  #winners() {
    const real = worldModel.get(STORE)?.winners ?? [];
    const big = this.#rules.cells.flatMap(({ big: isBig }, i) => (isBig ? [i] : []));
    const bots = big.slice(0, WINNERS_SHOWN).map((cell, i) => ({ name: this.session.game.arenaBots.nameOf(40 + i * 11), cell }));
    return [...real, ...bots].slice(0, WINNERS_SHOWN).map(({ name, cell }) => ({ name, prize: this.#prize(cell) }));
  }

  #sendState = () => this.session.send(msg.realmState({ blessing: this.state.blessing, goldUsed: this.#goldUsed, goldMax: this.#goldMax }));

  /** Lần trước thoát game giữa chừng thì trao nốt quà. */
  start() { this.collect(); }

  open() {
    const { itemMsg } = this.session.game;
    const starts = weekStart(this.now());
    const { blessPrice, soulPrice, cells } = this.#rules;
    this.#sendState();
    this.session.send(msg.realmInfo({ starts, ends: midnight(starts, 7), blessPrice, soulPrice, cells: cells.map((_, i) => this.#prize(i)), winners: this.#winners() }, itemMsg));
  }

  bless() {
    const { session, state } = this;
    const { blessPrice, blessing } = this.#rules;
    if (session.wallet.vip.level < 1 || state.blessing >= BLESS_MAX) return;
    if (!session.team.pay({ gold: blessPrice })) return session.notify('Không đủ nguyên bảo', `Cần ${blessPrice} nguyên bảo hoặc phiếu.`);
    this.#save({ blessing: Math.min(BLESS_MAX, state.blessing + blessing) });
    this.#sendState();
  }

  #charge(type) {
    const { features, team } = this.session;
    if (type === GOLD) {
      if (this.#goldUsed >= this.#goldMax || !team.pay({ gold: this.#rules.soulPrice })) return false;
      features.use(GOLD_TIMES);
      return true;
    }
    if (team.inventory.count(THING.BLACK_PEARL) < 1) return false;
    team.inventory.take(THING.BLACK_PEARL, 1);
    return true;
  }

  roll({ type, useWishValue }) {
    const { session, state } = this;
    this.collect();
    if (!this.#charge(type)) return session.notify('Chưa quay được', 'Không đủ Ngọc trai đen hoặc nguyên bảo, hay đã hết lượt trong ngày.');
    const used = useWishValue === 1 ? state.blessing : 0;
    const { cells } = this.#rules;
    const cell = pickCell(cells, used, this.random);
    this.#save({ pending: cell, blessing: Math.min(BLESS_MAX, state.blessing - used + Math.floor(this.random() * 4)) });
    if (cells[cell].big) {
      const winners = [{ name: session.character.name, cell }, ...(worldModel.get(STORE)?.winners ?? [])].slice(0, WINNERS_SHOWN);
      worldModel.save(STORE, { winners });
    }
    const { itemMsg } = session.game;
    this.#sendState();
    session.send(msg.realmWinners(this.#winners(), itemMsg));
    session.send(msg.realmWon(this.#prize(cell), itemMsg));
    session.send(msg.realmStop(cell));
  }

  /** Client gọi khi bàn quay dừng hẳn, hoặc khi đóng bảng. */
  collect() {
    const { pending } = this.state;
    if (pending === null) return;
    this.#save({ pending: null });
    const { items } = this.#prize(pending);
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
  }
}
