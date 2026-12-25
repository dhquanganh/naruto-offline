import { CAMP } from '../data/fun.js';
import { awardHint } from '../messages.js';
import { midnight, weekStart } from '../metrics.js';
import * as msg from './messages.js';

const FEATURE = 'camp';
const WEEK_MS = 7 * 86_400_000;
const NEEDS_KIN = 1; // cách đổi client gửi lên: 0 là đủ đồng đội cần có, 1 là thiếu nên đắt hơn

/** Trại chiêu mộ: mỗi tuần ba nhẫn giả hạng S, SS, SSS đổi được bằng Cuộn S-Shinobi. */
export class RecruitCamp {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now });
  }

  /** spent: nguyên bảo đã tiêu ở trại tuần này; scrolls: số cuộn được hoàn mà chưa nhận. */
  get state() {
    const state = this.session.features.get(FEATURE, {});
    return state.week === weekStart(this.now()) ? state : { week: weekStart(this.now()), spent: 0, scrolls: state.scrolls ?? 0 };
  }
  #save(change) { this.session.features.set(FEATURE, { ...this.state, ...change }); }

  #offers() {
    const { data, recruitable } = this.session.game;
    const week = Math.round(weekStart(this.now()) / WEEK_MS);
    return CAMP.ranks.flatMap((rank, i) => {
      const pool = recruitable.list.filter((id) => data.ninjas.get(id).rank === rank);
      const id = pool[(week * (i + 3)) % pool.length];
      return id ? [{ id, cost: CAMP.cost[rank], noKin: Math.round(CAMP.cost[rank] * CAMP.noKin) }] : [];
    });
  }

  open() {
    const starts = weekStart(this.now());
    const { spent, scrolls } = this.state;
    this.session.send(msg.campInfo({ starts, ends: midnight(starts, 7) - 1000, offers: this.#offers(), spent, scrolls }));
  }

  recruit({ type, fighterid }) {
    const { session } = this;
    const { team, game } = session;
    const offer = this.#offers().find((o) => o.id === fighterid);
    if (!offer) return;
    const row = game.data.recruits.get(offer.id);
    if (session.character.level < row.level) return void session.notify('Trại chiêu mộ', `Người này cần cấp ${row.level}.`);
    if ([...team.owned].some((id) => game.recruitable.familyOf(id) === game.recruitable.familyOf(offer.id))) return void session.notify('Trại chiêu mộ', 'Bạn đã có nhẫn giả này rồi.');
    const ready = row.requires.every((need) => [...team.owned].some((id) => game.recruitable.covers(id, need)));
    if (type !== NEEDS_KIN && !ready) return void session.notify('Trại chiêu mộ', 'Còn thiếu đồng đội cần có, nên phải đổi với giá cao hơn.');
    const cost = ready ? offer.cost : offer.noKin;
    const scrolls = Math.min(cost, team.inventory.count(CAMP.scroll));
    const gold = cost - scrolls;
    if (gold && !team.pay({ gold })) return void session.notify('Trại chiêu mộ', `Còn thiếu ${gold} cuộn, và không đủ nguyên bảo để bù.`);
    if (scrolls) team.inventory.take(CAMP.scroll, scrolls);
    if (!team.recruitNow(offer.id)) return;
    const { spent, scrolls: owed } = this.state;
    this.#save({ spent: spent + gold, scrolls: owed + Math.floor((spent % CAMP.goldPerScroll + gold) / CAMP.goldPerScroll) });
    session.send(msg.campUpdate(this.state));
  }

  /** Nhận số cuộn được hoàn. */
  collect() {
    const { scrolls } = this.state;
    const item = this.session.game.data.items.get(CAMP.scroll);
    if (!scrolls || !item) return;
    this.#save({ scrolls: 0 });
    this.session.reward({}, [{ item, count: scrolls }]);
    this.session.send(awardHint({}, [{ item, count: scrolls }], this.session.game.itemMsg));
    this.session.send(msg.campUpdate(this.state));
  }
}
