import * as characterModel from '../../models/character.model.js';
import { GROUP_BUY_DAY, GROUP_BUY_LEAST } from '../data/fun.js';
import { Features } from '../features.js';
import { awardHint } from '../messages.js';
import { thingsOf } from '../rewards.js';
import { midnight, weekNo, weekStart } from '../calendar.js';
import * as msg from './messages.js';

const FEATURE = 'groupBuy';
const STATE = { OUT: 0, SIGNED: 1, BOUGHT: 2 };

/** Mua chung: cả server cùng đăng ký một gói trong tuần, càng đông thì giá càng giảm, tới ngày mua thì ai đã đăng ký mới mua được. */
export class GroupBuy {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now });
  }

  #times() {
    const from = weekStart(this.now());
    return { signFrom: from, signTo: midnight(from, GROUP_BUY_DAY), buyFrom: midnight(from, GROUP_BUY_DAY), buyTo: midnight(from, 7) };
  }
  #stateOf(features) {
    const { week, state } = features.get(FEATURE, {});
    return week === weekStart(this.now()) ? state : STATE.OUT;
  }
  #save = (state) => this.session.features.set(FEATURE, { week: weekStart(this.now()), state });

  /** Số người đăng ký: người chơi thật và các bot tới dần trong bốn ngày đầu. */
  #signed(most) {
    const { signFrom, signTo } = this.#times();
    const passed = Math.min(1, (this.now() - signFrom) / (signTo - signFrom));
    const crowd = 0.6 + ((weekNo(signFrom) * 37) % 35) / 100; // tuần đông tuần vắng
    const players = characterModel.listActive().filter((c) => this.#stateOf(new Features(c.id)) !== STATE.OUT).length;
    return Math.min(most, players + Math.round(most * crowd * passed));
  }

  #offer() {
    const { packs, most, discount } = this.session.game.settings.get('groupBuy');
    const pack = packs[weekNo(this.now()) % packs.length];
    const each = Math.floor((pack.price * discount) / most);
    const signed = this.#signed(most);
    return { price: pack.price, most, each, signed, lowest: pack.price - each * most, cost: pack.price - each * signed, prize: { items: thingsOf(this.session.game, pack.items) } };
  }

  open() {
    this.session.send(msg.groupBuyInfo({ ...this.#times(), ...this.#offer(), state: this.#stateOf(this.session.features), least: GROUP_BUY_LEAST }, this.session.game.itemMsg));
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
