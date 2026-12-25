import { THANKS_DAYS } from '../data/fun.js';
import { PRIZE } from '../income-messages.js';
import { awardHint } from '../messages.js';
import { thingsOf } from '../rewards.js';
import { midnight } from '../calendar.js';
import * as msg from './messages.js';

const FEATURE = 'thanks';
const [ON_SALE, BOUGHT, DONE] = [0, 1, 2];

/** Tri ân VIP: mỗi tháng, mỗi cấp VIP mua được một gói, quà trao dần trong năm ngày. */
export class VipThanks {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now });
  }

  #month() { const d = new Date(this.now()); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  #monthEnd() { const d = new Date(this.now()); return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); }
  /** packs: cấp -> { at: ngày mua, taken: [những ngày đã nhận] } */
  get state() {
    const state = this.session.features.get(FEATURE, {});
    return state.month === this.#month() ? state : { month: this.#month(), packs: {} };
  }
  #save(packs) { this.session.features.set(FEATURE, { month: this.#month(), packs }); }

  get #packs() { return this.session.game.settings.get('thanks').packs; }
  #items = (list) => thingsOf(this.session.game, list);
  #stateOf = (pack) => (!pack ? ON_SALE : pack.taken.length < THANKS_DAYS ? BOUGHT : DONE);
  #left = (level, pack) => this.#packs[level - 1].days.filter((_, day) => !pack.taken.includes(day));

  /** Sang tháng mới mà gói cũ còn quà thì trao nốt. */
  start() {
    const old = this.session.features.get(FEATURE, {});
    if (!old.month || old.month === this.#month()) return;
    const items = this.#items(Object.entries(old.packs).flatMap(([level, pack]) => this.#left(Number(level), pack)));
    this.#save({});
    if (!items.length) return;
    this.session.gain({}, items);
    this.session.notify('Tri ân VIP', 'Tháng trước còn quà của gói VIP chưa nhận, tất cả đã được chuyển vào túi.');
  }

  open() {
    const { packs } = this.state;
    const info = this.#packs.map((p) => ({ price: p.price, items: this.#items(p.days) }));
    this.session.send(msg.thanksInfo({ states: info.map((_, i) => this.#stateOf(packs[i + 1])), starts: this.#month(), ends: this.#monthEnd() - 1000, packs: info }, this.session.game.itemMsg));
  }

  sendDays({ level }) {
    const pack = this.#packs[level - 1];
    if (!pack) return;
    const own = this.state.packs[level];
    const days = pack.days.map((thing, day) => ({
      day, items: this.#items([thing]), state: !own ? PRIZE.LOCKED : own.taken.includes(day) ? PRIZE.TAKEN : this.now() >= midnight(own.at, day) ? PRIZE.READY : PRIZE.LOCKED,
    }));
    this.session.send(msg.thanksDays(days, this.session.game.itemMsg));
  }

  buy({ level }) {
    const { packs } = this.state;
    const pack = this.#packs[level - 1];
    if (!pack || packs[level] || this.session.wallet.vip.level < level) return;
    if (!this.session.team.pay({ gold: pack.price })) return this.session.notify('Không đủ nguyên bảo', `Gói này giá ${pack.price} nguyên bảo hoặc phiếu.`);
    this.#save({ ...packs, [level]: { at: this.now(), taken: [] } });
    this.session.send(msg.thanksState(level, BOUGHT));
    this.sendDays({ level });
  }

  claim({ level, day }) {
    const { packs } = this.state;
    const own = packs[level];
    const thing = own && this.#packs[level - 1].days[day];
    if (!thing || own.taken.includes(day) || this.now() < midnight(own.at, day)) return;
    own.taken.push(day);
    this.#save(packs);
    const items = this.#items([thing]);
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
    this.session.send(msg.thanksState(level, this.#stateOf(own)));
    this.sendDays({ level });
  }
}
