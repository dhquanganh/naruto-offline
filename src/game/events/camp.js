import { CAMP_ITEM, CAMP_SEASON, CAMP_STARS } from '../data/camp.js';
import { DAY_MS, midnight } from '../calendar.js';
import { awardHint } from '../messages.js';
import * as msg from './messages.js';

const FEATURE = 'camp';
const NEEDS_KIN = 1; // cách đổi client gửi lên: 0 là đủ đồng đội cần có, 1 là thiếu nên phải trả giá ghi trên thẻ

/** Đợt đang mở: { no, starts, ends }. Đợt số 0 là đợt 16-30/12/2026 của server gốc. */
export function seasonOf(time) {
  const no = Math.floor(Math.round((midnight(time) - CAMP_SEASON.first) / DAY_MS) / CAMP_SEASON.days);
  return { no, starts: midnight(CAMP_SEASON.first, no * CAMP_SEASON.days), ends: midnight(CAMP_SEASON.first, (no + 1) * CAMP_SEASON.days) };
}

/**
 * Trại chiêu mộ: đổi Cuộn S-Shinobi (cuộn đỏ) lấy nhẫn giả. Ba người trên ba thẻ lớn đổi theo đợt, còn Sách nhẫn giả thì lúc nào cũng có đủ người từ hạng A
 * tới SS. Thiếu cuộn thì bù mỗi cuộn một phiếu hoặc nguyên bảo.
 */
export class RecruitCamp {
  #readsBook = false; // client chỉ hiểu gói danh sách sau khi đã mở sách

  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random });
  }

  /** spent: nguyên bảo đã tiêu ở trại trong đợt này; scrolls: số cuộn được hoàn mà chưa nhận. */
  get state() {
    const state = this.session.features.get(FEATURE, {});
    const { starts } = seasonOf(this.now());
    return state.season === starts ? state : { season: starts, spent: 0, scrolls: state.scrolls ?? 0 };
  }
  #save(change) { this.session.features.set(FEATURE, { ...this.state, ...change }); }

  get #rules() { return this.session.game.settings.get('camp'); }

  /** Giá của một người. price: số ghi trên thẻ; kin: giá khi đã có đủ đồng đội cần có, bằng nhau nếu người này không đòi ai. */
  #offer(id, price) {
    const needsKin = this.session.game.data.recruits.get(id).requires.length > 0;
    return { id, price, kin: needsKin ? Math.max(1, Math.round(price * this.#rules.kinRate)) : price };
  }

  /** Ba người của đợt này. Ô nào không chọn sẵn ai thì xoay vòng theo đợt. */
  #stars() {
    const { list } = this.session.game.recruitable;
    const { stars } = this.#rules;
    const { no } = seasonOf(this.now());
    const taken = new Set(stars.map((s) => s.ninja));
    return stars.flatMap(({ ninja, cost }, i) => {
      const { pool, rank } = CAMP_STARS[i];
      const known = pool.filter((id) => list.includes(id));
      const free = (known.length ? known : list.filter((id) => this.session.game.data.ninjas.get(id).rank === rank)).filter((id) => !taken.has(id));
      const id = ninja || free[((no % free.length) + free.length) % free.length];
      if (!list.includes(id)) return [];
      taken.add(id);
      return [this.#offer(id, cost)];
    });
  }

  #book() {
    const { list } = this.session.game.recruitable;
    return this.#rules.book.filter(({ ninja }) => list.includes(ninja)).map(({ ninja, cost }) => this.#offer(ninja, cost));
  }

  open() {
    const { starts, ends } = seasonOf(this.now());
    const { spent, scrolls } = this.state;
    this.session.send(msg.campInfo({ starts, ends, offers: this.#stars(), spent, scrolls }));
  }

  openBook() {
    this.#readsBook = true;
    this.session.send(msg.campBook(this.#book()));
  }

  recruit({ type, fighterid }) {
    const { session } = this;
    const { team, game } = session;
    const offer = [...this.#stars(), ...this.#book()].find((o) => o.id === fighterid);
    if (!offer) return;
    const row = game.data.recruits.get(offer.id);
    if (session.character.level < row.level) return void session.notify('Trại chiêu mộ', `Người này cần cấp ${row.level}.`);
    if ([...team.owned].some((id) => game.recruitable.familyOf(id) === game.recruitable.familyOf(offer.id))) return void session.notify('Trại chiêu mộ', 'Bạn đã có nhẫn giả này rồi.');
    const ready = row.requires.every((need) => [...team.owned].some((id) => game.recruitable.covers(id, need)));
    if (type !== NEEDS_KIN && !ready) return void session.notify('Trại chiêu mộ', 'Còn thiếu đồng đội cần có, nên phải đổi với giá cao hơn.');
    const cost = ready ? offer.kin : offer.price;
    const scrolls = Math.min(cost, team.inventory.count(CAMP_ITEM));
    const gold = cost - scrolls;
    if (gold && !team.pay({ gold })) return void session.notify('Trại chiêu mộ', `Còn thiếu ${gold.toLocaleString('vi')} cuộn, và không đủ nguyên bảo để bù.`);
    if (scrolls) team.inventory.take(CAMP_ITEM, scrolls);
    if (!team.recruitNow(offer.id)) return;
    const { spent, scrolls: owed } = this.state;
    const { goldPerScroll } = this.#rules;
    this.#save({ spent: spent + gold, scrolls: owed + Math.floor(((spent % goldPerScroll) + gold) / goldPerScroll) });
    session.send(msg.campUpdate(this.state));
    if (this.#readsBook) this.openBook(); // người vừa chiêu mộ thì rời khỏi sách
  }

  /** Nhận số cuộn được hoàn. */
  collect() {
    const { scrolls } = this.state;
    const item = this.session.game.data.items.get(CAMP_ITEM);
    if (!scrolls || !item) return;
    this.#save({ scrolls: 0 });
    this.session.reward({}, [{ item, count: scrolls }]);
    this.session.send(awardHint({}, [{ item, count: scrolls }], this.session.game.itemMsg));
    this.session.send(msg.campUpdate(this.state));
  }

  // ---- Kiếm cuộn ----

  #pile(count) {
    const item = this.session.game.data.items.get(CAMP_ITEM);
    return item && count > 0 && this.session.character.level >= this.#rules.level ? [{ item, count }] : [];
  }

  /** Cuộn rơi sau một trận ở ải, phó bản tinh anh hay phó bản ẩn: có khi không có, số lượng hơn kém một nửa. */
  finds() {
    const { dropChance, dropCount } = this.#rules;
    return this.random() < dropChance ? this.#pile(Math.max(1, Math.round(dropCount * (0.5 + this.random())))) : [];
  }

  /** Cuộn trong thư thưởng hạ một boss thế giới. */
  bossGift = () => this.#pile(this.#rules.bossCount);
}
