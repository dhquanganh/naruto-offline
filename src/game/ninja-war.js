import { BASE_LIFE, DAILY_USES, HEAL, LIFE_BY_RANK, OPEN_LEVEL, PEACE_MS, PROTECT_MS, SLOT_PRICES, TOKEN_HOURS, TOKEN_MAX, WAR_ITEMS } from './data/ninja-war.js';
import { awardHint } from './messages.js';
import { FEATURE, isEmpty, loadLedger, rollDay } from './war-map.js';
import * as msg from './war-messages.js';

const TICK_MS = 30_000;
const FIGHT_LIFE = 9; // phần trăm máu mất nếu cả đội mất sạch máu trong một trận thắng
const LOSS_LIFE = 10;
const LIFE_MAX = 9999; // bốn chữ số trên màn hình
const BACKGROUNDS = ['5', '8', '10', '12', '17', '20', '24', '3', '7'];
const PLACES = 3;

/** Phần trăm máu còn lại của cả một đội. */
const leftOf = (team) => {
  const sum = (key) => team.reduce((total, f) => total + f[key], 0);
  return (sum('hp') / sum('maxHp')) * 100;
};

const HELP = 'Hạ quái trấn giữ từng mỏ để nhận thưởng lần đầu; hạ hết một làng thì mở làng sau. Mỏ đã qua thì được chiếm: mỗi lần đánh tốn 1 lệnh tấn công, '
  + `lệnh hồi đầy ${TOKEN_MAX} lúc 11, 16 và 20 giờ. Mỗi mỏ giữ tối đa 4 giờ, mỗi giờ ra tài nguyên một lần, mỏ cấp càng cao càng nhiều. `
  + 'Nhớ cử thủ quân, nếu không ai tới cũng cướp được. Mỏ Thủ Lĩnh ra gấp 5 lúc 11-13 và 16-18 giờ, gấp 8 lúc 20-22 giờ. Tài nguyên trong ngày được gửi vào thư thưởng lúc 0 giờ.';

/** Đại chiến Nhẫn giả của một người chơi. Ai giữ mỏ nào là chung cho cả server, xem war-map.js. */
export class NinjaWar {
  constructor(session) {
    Object.assign(this, { session, game: session.game, map: session.game.warMap, features: session.features, items: session.game.itemMsg });
    this.state = loadLedger(this.features);
    this.sent = '';
  }

  save = () => this.features.set(FEATURE, this.state);
  #isOpen = () => this.session.character.level >= OPEN_LEVEL;

  // ---- Vào game và theo giờ ----

  start() {
    if (this.#isOpen()) this.session.send(msg.warOpened());
    this.#tick();
    this.timer = setInterval(() => this.#tick(), TICK_MS);
    this.timer.unref();
  }

  stop = () => clearInterval(this.timer);
  get hasMail() { return !isEmpty(this.state.mail); }

  #tick() {
    if (!this.#isOpen()) return;
    this.#refresh();
    const { state, session } = this;
    const mines = this.map.holdsOf(session.character.id);
    session.mailbox?.send();
    const news = [mines.length < state.slots, mines.some(({ hold }) => !hold.garrison.some(Boolean))];
    if (this.sent !== news.join()) {
      this.sent = news.join();
      session.send(msg.warMonitor(...news));
    }
    if (!state.reports.length || session.battle) return;
    session.notifyLater('Đại chiến Nhẫn giả', state.reports.join('<br>'));
    state.reports = [];
    this.save();
  }

  /** Tính bù việc theo giờ, sang ngày mới, và hồi lệnh tấn công. */
  #refresh() {
    const { state, map } = this;
    const now = map.now();
    map.settle(now);
    const rolled = rollDay(state, now);
    const refill = this.#lastRefill(now);
    const due = state.tokensAt < refill;
    if (due) Object.assign(state, { tokens: Math.max(state.tokens, TOKEN_MAX), tokensAt: refill });
    if (rolled || due) this.save();
  }

  /** Mốc hồi lệnh tấn công gần nhất đã qua. */
  #lastRefill(now) {
    const at = (days, hour) => { const d = new Date(now); d.setDate(d.getDate() + days); return d.setHours(hour, 0, 0, 0); };
    return Math.max(...[-1, 0].flatMap((days) => TOKEN_HOURS.map((hour) => at(days, hour))).filter((time) => time <= now));
  }

  // ---- Máu, lệnh, ô mỏ ----

  /** Máu đi thách đấu lúc đầu ngày. */
  #fullLife() {
    const { ninjas } = this.game.data;
    return Math.min(LIFE_MAX, [...this.session.team.owned].reduce((sum, id) => sum + (LIFE_BY_RANK[ninjas.get(id).rank] ?? 0), BASE_LIFE));
  }

  get #life() { return this.state.life ?? this.#fullLife(); }
  #usesLeft = (key) => DAILY_USES - (this.state.used[key] ?? 0);

  /** Dùng một vật phẩm. Trả về false nếu không có. */
  #spend(itemId) {
    const { inventory } = this.session.team;
    if (!inventory.count(itemId)) return false;
    inventory.take(itemId, 1);
    return true;
  }

  #sendStatus() {
    const { state } = this;
    this.session.send(msg.warStatus({ defence: state.defence, life: this.#life, tokens: state.tokens, tokenUses: this.#usesLeft('token'), defenceUses: this.#usesLeft('defence') }));
  }

  #slots(mines = this.#mines()) {
    return SLOT_PRICES.map((price, i) => {
      const mine = mines[i];
      const held = mine && { point: mine.point, name: this.map.placeName(mine.point), village: this.map.villages[mine.point.village - 1].name, defended: mine.hold.garrison.some(Boolean) };
      return { open: i < this.state.slots, price, held };
    });
  }

  #mines = () => this.map.holdsOf(this.session.character.id);

  /** Gửi lại những gì vừa đổi. point: mỏ cần vẽ lại. */
  #update(point) {
    const { session } = this;
    if (point) session.send(msg.warPoint(this.#info(point), this.items));
    session.send(msg.warSlots(this.#slots()));
    this.#sendStatus();
    this.#tick();
  }

  // ---- Mở các bảng ----

  #hasCleared = (point) => this.state.cleared.includes(point.id);
  /** Vào được làng khi đã hạ hết mỏ của làng trước. Từng qua mỏ nào của làng thì vẫn vào được, kể cả khi làng trước vừa có thêm mỏ mới. */
  #isReady({ id, points }) {
    const [before] = this.map.villages.filter((v) => v.id === id - 1);
    return !before || before.points.every(this.#hasCleared) || points.some(this.#hasCleared);
  }

  open() {
    if (!this.#isOpen()) return this.session.notify('Chưa đủ cấp', `Đại chiến Nhẫn giả mở từ cấp ${OPEN_LEVEL}.`);
    this.#refresh();
    this.session.send(msg.warVillages(this.map.villages.map((v) => ({ ...v, ready: this.#isReady(v) }))));
    return this.#update();
  }

  /** Mỏ chưa qua thì hiện máu quái trấn giữ và thưởng lần đầu; đã qua thì hiện ai đang chiếm và tài nguyên mỗi giờ. */
  #info(point, state) {
    const { map } = this;
    const cleared = this.#hasCleared(point);
    const occupant = cleared ? map.occupant(point, state) : null;
    const { name, appr } = map.hostOf(point);
    const gain = cleared ? map.yieldOf(point) : map.firstClear(point);
    return { point, name, appr, occupant, cleared, hp: cleared ? occupant?.hp ?? 100 : this.state.hostHp[point.id] ?? 100, prize: { reward: gain.reward, items: map.itemsOf(gain.items) } };
  }

  sendVillage({ id }) {
    const village = this.map.villages.find((v) => v.id === id);
    if (!village || !this.#isOpen()) return;
    this.#refresh();
    const { state } = this.map;
    this.session.send(msg.warPoints(village.points.map((p) => this.#info(p, state)), this.items));
  }

  sendMines() {
    if (!this.#isOpen()) return;
    this.#refresh();
    const mines = this.#mines();
    this.session.send(msg.warMines(mines.map(({ point, hold }) => ({ info: this.#info(point), garrison: hold.garrison })), this.#slots(mines), this.items));
  }

  help = () => this.session.notify('Đại chiến Nhẫn giả', HELP);

  // ---- Đánh ----

  /** Lý do chưa vào được mỏ này, null nếu vào được. */
  #closed(point) {
    const { state, session, map } = this;
    const village = map.villages[point.village - 1];
    const level = Math.max(village.level, point.level);
    if (session.character.level < level) return `Mỏ này cần cấp ${level}.`;
    if (this.#hasCleared(point)) return null;
    if (!this.#isReady(village)) return `Hãy hạ hết các mỏ của ${map.villages[village.id - 2].name} trước.`;
    return point.before && !state.cleared.includes(point.before) ? 'Hãy hạ quái trấn giữ mỏ trước đó.' : null;
  }

  challenge({ id }) {
    const point = this.map.point(id);
    if (!point || !this.#isOpen()) return undefined;
    this.#refresh();
    const closed = this.#closed(point);
    if (closed) return this.session.notify('Chưa vào được', closed);
    return this.#hasCleared(point) ? this.#seize(point) : this.#clear(point);
  }

  /** side: đội đối thủ, xem sideOf trong rivals.js. */
  #fight(point, side, done, pvp = false) {
    const { session } = this;
    session.fight({
      ...side, pvp, drains: false, background: BACKGROUNDS[point.village - 1],
      spoils: () => ({ reward: session.battleSpoils({ level: point.level }), items: [] }),
      won: (battle) => { done(battle, true); this.#update(point); },
      lost: (battle) => { done(battle, false); this.#update(point); },
    });
  }

  /** Lần đầu: hạ quái trấn giữ. Máu của chúng giữ nguyên giữa các trận. */
  #clear(point) {
    const { state, session, map } = this;
    if (this.#life <= 0) return session.notify('Hết máu thách đấu', 'Bấm dấu + cạnh ống máu để hồi 30%, hoặc đợi tới ngày mai.');
    return this.#fight(point, { foes: map.guards(point, session.team.strength, state.hostHp[point.id]) }, (battle, won) => {
      state.life = Math.max(0, Math.round(this.#life - (won ? battle.redLoss * FIGHT_LIFE : LOSS_LIFE)));
      if (won) {
        state.cleared.push(point.id);
        delete state.hostHp[point.id];
      } else {
        state.hostHp[point.id] = Math.max(1, Math.round(leftOf(battle.teams.blue)));
      }
      this.save();
      if (won) this.#give(map.firstClear(point));
    });
  }

  /** Chiếm mỏ đang có người giữ. */
  #seize(point) {
    const { state, session, map } = this;
    const { character, team } = session;
    const occupant = map.occupant(point);
    if (occupant?.guid === character.id) return undefined;
    if (this.#mines().length >= state.slots) return session.notify('Hết ô mỏ', state.slots < SLOT_PRICES.length ? 'Bạn đang giữ đủ số mỏ. Mở thêm ô ở góc phải bản đồ, hoặc từ bỏ một mỏ.' : 'Bạn đang giữ đủ năm mỏ. Hãy từ bỏ một mỏ trước.');
    if (state.tokens <= 0) return session.notify('Hết lệnh tấn công', `Lệnh hồi đầy lúc ${TOKEN_HOURS.join(', ')} giờ, hoặc dùng vật phẩm Lệnh tấn công.`);
    const age = occupant ? map.now() - occupant.since : PROTECT_MS;
    if (age < PROTECT_MS) return session.notify('Đang được bảo vệ', 'Mỏ vừa đổi chủ, 15 phút đầu chưa cướp được.');
    if (age < PROTECT_MS + (occupant?.peace ?? 0) && !this.#spend(WAR_ITEMS.WAR)) return session.notify('Đang miễn chiến', 'Cần một Triệu hồi Chiến tranh để đánh lúc này.');
    state.tokens -= 1;
    this.save();
    return this.#fight(point, map.defenders(point, occupant, team.strength), (battle, won) => {
      if (!won) {
        if (occupant) map.wear(point, occupant, leftOf(battle.teams.blue));
      } else if (!map.take(point, occupant?.key, character)) session.notifyLater('Chậm một bước', 'Trong lúc bạn đánh, người khác đã chiếm mỏ này.');
    }, Boolean(occupant));
  }

  // ---- Giữ mỏ ----

  #own(id) {
    const point = this.map.point(id);
    return point && this.map.state.holds[id]?.id === this.session.character.id ? point : null;
  }

  giveUp({ id }) {
    this.#refresh();
    const point = this.#own(id);
    if (!point) return;
    this.map.abandon(point);
    this.sendMines();
    this.#update(point);
  }

  /** Xem hoặc xếp thủ quân. pos: 1 tới 3, 0 là cho rời đi. Mỗi nhẫn giả chỉ giữ một mỏ. */
  garrison({ id, pos, fighterid }) {
    this.#refresh();
    const point = this.#own(id);
    if (!point) return;
    const busy = () => this.#mines().flatMap(({ point: p, hold }) => hold.garrison.filter(Boolean).map((ninjaId) => ({ pointId: p.id, ninjaId })));
    const elsewhere = busy().some((b) => b.ninjaId === fighterid && b.pointId !== id);
    if (fighterid && this.session.team.owned.has(fighterid) && !elsewhere && pos >= 0 && pos <= PLACES) {
      this.map.edit(point, (hold) => {
        hold.garrison = hold.garrison.map((n) => (n === fighterid ? 0 : n));
        if (pos) hold.garrison[pos - 1] = fighterid;
      });
      this.#update(point);
    }
    this.session.send(msg.warGarrison(id, this.map.state.holds[id].garrison, busy()));
  }

  /** Dùng Triệu hồi Hòa bình: thêm 15 phút miễn chiến. */
  addPeace({ id }) {
    this.#refresh();
    const point = this.#own(id);
    if (!point || !this.#spend(WAR_ITEMS.PEACE)) return;
    this.map.edit(point, (hold) => { hold.peace += PEACE_MS; });
    this.sendMines();
    this.#update(point);
  }

  unlock() {
    const { state, session } = this;
    if (!this.#isOpen() || state.slots >= SLOT_PRICES.length) return;
    if (!session.team.pay({ gold: SLOT_PRICES[state.slots] })) return void session.notify('Không đủ nguyên bảo', `Cần ${SLOT_PRICES[state.slots]} nguyên bảo hoặc phiếu.`);
    state.slots += 1;
    this.save();
    this.#update();
  }

  /** Các nút dấu +. id: 0 máu phòng thủ, 1 máu thách đấu, 2 lệnh tấn công. */
  heal({ id }) {
    const { state, session } = this;
    if (!this.#isOpen()) return undefined;
    this.#refresh();
    const [item, key, full] = [[WAR_ITEMS.DEFENCE, 'defence', state.defence >= 100], [WAR_ITEMS.LIFE, null, false], [WAR_ITEMS.TOKEN, 'token', false]][id] ?? [];
    if (!item) return undefined;
    if (full) return session.notify('Máu đang đầy', 'Dự trữ máu phòng thủ đang là 100%.');
    if (key && this.#usesLeft(key) <= 0) return session.notify('Hết lượt', `Mỗi ngày chỉ dùng được ${DAILY_USES} lần.`);
    if (!this.#spend(item)) return session.notify('Thiếu vật phẩm', `Cần 1 ${this.game.data.items.get(item)?.name ?? 'vật phẩm'}, có bán trong Cửa hàng.`);
    if (key) state.used[key] = (state.used[key] ?? 0) + 1;
    if (id === 0) state.defence = Math.min(100, state.defence + HEAL);
    if (id === 1) state.life = Math.min(LIFE_MAX, this.#life + HEAL);
    if (id === 2) state.tokens += 1;
    this.save();
    this.#sendStatus();
    return undefined;
  }

  // ---- Nhận thưởng ----

  #give({ reward, items }) {
    const found = this.map.itemsOf(items);
    this.session.reward(reward, found);
    this.session.send(awardHint(reward, found, this.items));
  }

  /** CheckOrGain: false là xem phần tích lũy hôm nay, true là nhận thư thưởng của những ngày trước. */
  awards({ CheckOrGain: gain }) {
    if (!this.#isOpen()) return;
    this.#refresh();
    const { state } = this;
    if (!gain) return void this.session.send(msg.warToday({ reward: state.today.reward, items: this.map.itemsOf(state.today.items) }, this.items));
    const { mail } = state;
    if (this.hasMail && this.session.mailbox.hasRoom(Object.keys(mail.items).length)) {
      state.mail = { reward: {}, items: {} };
      this.save();
      return void this.session.mailbox.open('Tài nguyên từ các mỏ', { reward: mail.reward, items: this.map.itemsOf(mail.items) });
    }
    return void this.session.mailbox.send(true);
  }
}
