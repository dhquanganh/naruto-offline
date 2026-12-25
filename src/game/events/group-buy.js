import * as characterModel from '../../models/character.model.js';
import { GROUP_BUY, GROUP_BUYS } from '../data/fun.js';
import { Features } from '../features.js';
import { awardHint } from '../messages.js';
import { midnight, weekStart } from '../metrics.js';
import * as msg from './messages.js';

const FEATURE = 'groupBuy';
const WEEK_MS = 7 * 86_400_000;
const STATE = { OUT: 0, SIGNED: 1, BOUGHT: 2 };

/** Mua chung: cả server cùng đăng ký một gói trong tuần, càng đông thì giá càng giảm, tới ngày mua thì ai đã đăng ký mới mua được. */
export class GroupBuy {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now });
  }

  #times() {
    const from = weekStart(this.now());
    return { signFrom: from, signTo: midnight(from, GROUP_BUY.buyFrom), buyFrom: midnight(from, GROUP_BUY.buyFrom), buyTo: midnight(from, 7) };
  }
  #stateOf(features) {
    const { week, state } = features.get(FEATURE, {});
    return week === weekStart(this.now()) ? state : STATE.OUT;
  }
  #save = (state) => this.session.features.set(FEATURE, { week: weekStart(this.now()), state });

  /** Số người đăng ký: người chơi thật và các bot tới dần trong bốn ngày đầu. */
  #signed() {
    const { signFrom, signTo } = this.#times();
    const passed = Math.min(1, (this.now() - signFrom) / (signTo - signFrom));
    const crowd = 0.6 + ((Math.round(signFrom / WEEK_MS) * 37) % 35) / 100; // tuần đông tuần vắng
    const players = characterModel.listActive().filter((c) => this.#stateOf(new Features(c.id)) !== STATE.OUT).length;
    return Math.min(GROUP_BUY.most, players + Math.round(GROUP_BUY.most * crowd * passed));
  }

  #offer() {
    const pack = GROUP_BUYS[Math.round(weekStart(this.now()) / WEEK_MS) % GROUP_BUYS.length];
    const each = Math.floor((pack.price * GROUP_BUY.discount) / GROUP_BUY.most);
    const signed = this.#signed();
    const items = pack.items.map(([id, count]) => ({ item: this.session.game.data.items.get(id), count })).filter((i) => i.item);
    return { price: pack.price, each, signed, lowest: pack.price - each * GROUP_BUY.most, cost: pack.price - each * signed, prize: { items } };
  }

  open() {
    this.session.send(msg.groupBuyInfo({ ...this.#times(), ...this.#offer(), state: this.#stateOf(this.session.features), most: GROUP_BUY.most, least: GROUP_BUY.least }, this.session.game.itemMsg));
  }

  sign() {
    if (this.now() >= this.#times().signTo || this.#stateOf(this.session.features) !== STATE.OUT) return;
    this.#save(STATE.SIGNED);
    this.open();
  }

  buy() {
    const { session } = this;
    if (this.now() < this.#times().buyFrom || this.#stateOf(session.features) !== STATE.SIGNED) return;
    const { cost, prize } = this.#offer();
    if (!session.team.pay({ gold: cost })) return void session.notify('Không đủ nguyên bảo', `Gói này đang có giá ${cost} nguyên bảo hoặc phiếu.`);
    this.#save(STATE.BOUGHT);
    session.reward({}, prize.items);
    session.send(awardHint({}, prize.items, session.game.itemMsg));
    this.open();
  }
}
