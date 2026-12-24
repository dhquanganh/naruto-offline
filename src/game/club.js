import { DID } from './activity.js';
import { today } from './features.js';
import * as msg from './team-messages.js';

const FEATURE = 'club';
const CARDS = 4;
const MIN = 60_000;
const B = 4;
const A = 5;
const S = 6;
/**
 * Bốn bàn rút thẻ của Câu lạc bộ Nhẫn giả. token: thẻ dùng thay tiền; every: bao lâu được một lượt miễn phí; removes: giá bỏ
 * thẻ thứ nhất, hai, ba (client ghi sẵn các giá này). Giá một lượt và thời gian chờ là ƯỚC LƯỢNG.
 */
const TABLES = [
  { ranks: [B, B, B, A, A, S], token: 269_900, price: 100, removes: [20, 40, 100] },
  { ranks: [B], token: 250_120, price: 20, every: 10 * MIN, removes: [10, 10, 10] },
  { ranks: [A], token: 250_121, price: 100, every: 24 * 60 * MIN, removes: [20, 20, 20] },
  { ranks: [S], token: 250_122, price: 280, every: 72 * 60 * MIN, removes: [40, 40, 40] },
];
const IDLE = 0;
const DEALT = 1; // bốn thẻ đang ngửa: bỏ bớt, đổi lượt khác, hoặc úp xuống để chọn
const HIDDEN = 2;
const PICKED = 3;
/** Rút đủ số lần trong ngày thì được tặng một thẻ hạng này. */
const DAILY_PRIZES = [{ picks: 10, rank: B }, { picks: 30, rank: A }];
const TOKEN_OF_RANK = { [B]: 250_120, [A]: 250_121 };

export class Club {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features });
    this.state = this.features.get(FEATURE, null) ?? { tables: TABLES.map(() => ({ state: IDLE, cards: [], freeAt: 0 })), day: today(), picks: 0, prizes: 0 };
  }

  #save = () => this.features.set(FEATURE, this.state);
  #table = (type) => (TABLES[type] ? { rules: TABLES[type], table: this.state.tables[type] } : {});
  #refreshDay() {
    if (this.state.day !== today()) Object.assign(this.state, { day: today(), picks: 0, prizes: 0 });
  }

  #isFree = ({ every }, table) => Boolean(every) && this.now() >= table.freeAt;
  /** Số giây còn phải chờ lượt miễn phí của ba bàn B, A, S. */
  waits = () => TABLES.slice(1).map((_, i) => Math.max(0, Math.ceil((this.state.tables[i + 1].freeAt - this.now()) / 1000)));

  send({ type }) {
    this.#refreshDay();
    const { rules, table } = this.#table(type);
    if (!rules) return;
    const { team } = this.session;
    this.session.send(msg.clubCards({
      type, state: table.state, removePrice: rules.removes[CARDS - table.cards.length] ?? 0, points: this.session.character.cards, price: this.#isFree(rules, table) ? 0 : rules.price,
      cards: table.cards.map((c) => ({ ...c, ninja: team.recruitEntry(c.ninja, false) })), wait: type ? this.waits()[type - 1] : 0,
    }));
    this.#sendPrize();
  }

  #sendPrize() {
    const next = DAILY_PRIZES[Math.min(this.state.prizes, DAILY_PRIZES.length - 1)];
    this.session.send(msg.clubPrize(this.state.picks, next.picks, next.rank));
  }

  /** Lượt miễn phí, rồi tới thẻ, rồi tới tiền. */
  #pay(rules, table) {
    const { inventory, pay } = this.session.team;
    if (this.#isFree(rules, table)) {
      table.freeAt = this.now() + rules.every;
      return true;
    }
    if (inventory.count(rules.token)) {
      inventory.take(rules.token, 1);
      return true;
    }
    return pay({ gold: rules.price });
  }

  /** Các thẻ chiêu mộ của một hạng. */
  #cardsOf(rank) {
    const { items, ninjas } = this.session.game.data;
    return [...items.values()].filter((i) => ninjas.get(i.ninja)?.rank === rank && this.session.game.recruitable.canUse(i.ninja));
  }

  /** Chia bốn thẻ mới. Cũng dùng khi đổi lượt khác. */
  deal({ type }) {
    this.#refreshDay();
    const { rules, table } = this.#table(type);
    if (!rules || table.state === HIDDEN) return;
    const pools = rules.ranks.map((rank) => this.#cardsOf(rank)).filter((p) => p.length);
    if (!pools.length || !this.#pay(rules, table)) return void this.session.notify('Chưa chiêu mộ được', `Cần thẻ chiêu mộ, hoặc ${rules.price} nguyên bảo hay phiếu.`);
    table.cards = Array.from({ length: CARDS }, (_, i) => {
      const pool = pools[Math.floor(this.random() * pools.length)];
      const item = pool[Math.floor(this.random() * pool.length)];
      return { pos: i + 1, ninja: item.ninja, item: item.id, count: 1 + Math.floor(this.random() * 3) };
    });
    table.state = DEALT;
    this.#save();
    this.send({ type });
  }

  /** Trả tiền bỏ một thẻ không muốn, luôn còn ít nhất một thẻ. */
  discard({ type, pos }) {
    const { rules, table } = this.#table(type);
    if (table?.state !== DEALT || table.cards.length < 2 || !table.cards.some((c) => c.pos === pos)) return;
    if (!this.session.team.pay({ gold: rules.removes[CARDS - table.cards.length] })) return;
    table.cards = table.cards.filter((c) => c.pos !== pos);
    this.#save();
    this.session.send(msg.clubDiscarded(pos, type));
  }

  /** Úp thẻ và xáo chỗ. */
  shuffle({ type }) {
    const { table } = this.#table(type);
    if (table?.state !== DEALT) return;
    const spots = table.cards.map((c) => ({ pos: c.pos, order: this.random() })).sort((a, b) => a.order - b.order);
    table.cards = table.cards.map((c, i) => ({ ...c, pos: spots[i].pos })).sort((a, b) => a.pos - b.pos);
    table.state = HIDDEN;
    this.#save();
    this.send({ type });
  }

  pick({ type, pos }) {
    this.#refreshDay();
    const { table } = this.#table(type);
    const card = table?.state === HIDDEN && table.cards.find((c) => c.pos === pos);
    if (!card) return;
    Object.assign(table, { state: PICKED, cards: [] });
    this.state.picks += 1;
    this.#save();
    this.session.gain({}, [{ item: this.session.game.data.items.get(card.item), count: card.count }]);
    this.session.send(msg.clubPicked(pos, this.session.team.recruitEntry(card.ninja, false), card.count));
    this.#sendPrize();
    this.session.activity?.record(DID.RECRUIT);
  }

  claim() {
    this.#refreshDay();
    const prize = DAILY_PRIZES[this.state.prizes];
    if (!prize || this.state.picks < prize.picks) return;
    this.state.prizes += 1;
    this.#save();
    const items = [{ item: this.session.game.data.items.get(TOKEN_OF_RANK[prize.rank]), count: 1 }].filter((i) => i.item);
    this.session.reward({}, items);
    this.#sendPrize();
  }
}
