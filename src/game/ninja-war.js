import { BASE_LIFE, DAILY_USES, HEAL, LIFE_BY_RANK, OPEN_LEVEL, PEACE_MS, PROTECT_MS, SLOT_PRICES, TOKEN_HOURS, TOKEN_MAX, WAR_ITEMS, WAR_POINTS, WAR_VILLAGES } from './data/ninja-war.js';
import { awardHint } from './messages.js';
import { FEATURE, isEmpty, loadLedger, rollDay } from './war-map.js';
import * as msg from './war-messages.js';

const TICK_MS = 30_000;
const RESEND_MS = 8000;
const FIGHT_LIFE = 9; // phần trăm máu mất nếu cả đội mất sạch máu trong một trận thắng
const LOSS_LIFE = 10;
const LIFE_MAX = 9999; // bốn chữ số trên màn hình
const BACKGROUNDS = ['5', '8', '10', '12', '17', '20', '24', '3', '7'];
const PLACES = 3;

const HELP = 'Hạ người trấn giữ từng mỏ để nhận thưởng lần đầu; hạ hết một làng thì mở làng sau. Mỏ đã qua thì được chiếm: mỗi lần đánh tốn 1 lệnh tấn công, '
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
    // Lúc vào game giao diện của client có thể chưa dựng xong nên bỏ lỡ gói đầu.
    this.session.later(() => { this.sent = ''; this.#tick(); }, RESEND_MS);
    this.timer = setInterval(() => this.#tick(), TICK_MS);
    this.timer.unref();
  }

  stop = () => clearInterval(this.timer);

  #tick() {
    if (!this.#isOpen()) return;
    this.#refresh();
    const { state, session } = this;
    const mines = this.map.holdsOf(session.character.id);
    const news = [Number(!isEmpty(state.mail)), mines.length < state.slots, mines.some(({ hold }) => !hold.garrison.some(Boolean))];
    if (this.sent !== news.join()) {
      this.sent = news.join();
      session.send(msg.allPrizes(news[0]));
      session.send(msg.warMonitor(news[1], news[2]));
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
      const held = mine && { point: mine.point, name: this.map.placeName(mine.point), village: WAR_VILLAGES[mine.point.village - 1].name, defended: mine.hold.garrison.some(Boolean) };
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

  #isDone = (village) => village.points.every((p) => this.state.cleared.includes(p.id));

  open() {
    if (!this.#isOpen()) return this.session.notify('Chưa đủ cấp', `Đại chiến Nhẫn giả mở từ cấp ${OPEN_LEVEL}.`);
    this.#refresh();
    this.session.send(msg.warVillages(WAR_VILLAGES.map((v, i) => ({ ...v, ready: i === 0 || this.#isDone(WAR_VILLAGES[i - 1]) }))));
    return this.#update();
  }

  /** Mỏ chưa qua thì hiện máu người trấn giữ và thưởng lần đầu; đã qua thì hiện ai đang chiếm và tài nguyên mỗi giờ. */
  #info(point, state) {
    const { map } = this;
    const cleared = this.state.cleared.includes(point.id);
    const occupant = cleared ? map.occupant(point, state) : null;
    const { ninja, name } = map.hostOf(point);
    const gain = cleared ? map.yieldOf(point) : map.firstClear(point);
    return { point, name, appr: ninja.appr, occupant, cleared, hp: cleared ? occupant?.hp ?? 100 : this.state.hostHp[point.id] ?? 100, prize: { reward: gain.reward, items: map.itemsOf(gain.items) } };
  }

  sendVillage({ id }) {
    const village = WAR_VILLAGES.find((v) => v.id === id);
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
    const { state, session } = this;
    const village = WAR_VILLAGES[point.village - 1];
    if (session.character.level < point.level) return `Mỏ này cần cấp ${point.level}.`;
    if (village.id > 1 && !this.#isDone(WAR_VILLAGES[village.id - 2])) return `Hãy hạ hết các mỏ của ${WAR_VILLAGES[village.id - 2].name} trước.`;
    return point.before && !state.cleared.includes(point.before) ? 'Hãy hạ người trấn giữ mỏ trước đó.' : null;
  }

  challenge({ id }) {
    const point = WAR_POINTS.get(id);
    if (!point || !this.#isOpen()) return undefined;
    this.#refresh();
    const closed = this.#closed(point);
    if (closed) return this.session.notify('Chưa vào được', closed);
    return this.state.cleared.includes(id) ? this.#seize(point) : this.#clear(point);
  }

  #fight(point, foes, done) {
    const { session } = this;
    session.fight({
      foes, background: BACKGROUNDS[point.village - 1],
      spoils: () => ({ reward: session.battleSpoils({ level: point.level }), items: [] }),
      won: (battle) => { done(battle, true); this.#update(point); },
      lost: (battle) => { done(battle, false); this.#update(point); },
    });
  }

  /** Lần đầu: hạ nhẫn giả nổi tiếng trấn giữ. Máu của họ giữ nguyên giữa các trận. */
  #clear(point) {
    const { state, session, map } = this;
    if (this.#life <= 0) return session.notify('Hết máu thách đấu', 'Bấm dấu + cạnh ống máu để hồi 30%, hoặc đợi tới ngày mai.');
    return this.#fight(point, [map.hostFoe(point, session.team.strength, state.hostHp[point.id])], (battle, won) => {
      state.life = Math.max(0, Math.round(this.#life - (won ? battle.redLoss * FIGHT_LIFE : LOSS_LIFE)));
      if (won) {
        state.cleared.push(point.id);
        delete state.hostHp[point.id];
      } else {
        const [host] = battle.teams.blue;
        state.hostHp[point.id] = Math.max(1, Math.round((host.hp / host.maxHp) * 100));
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
        const { blue } = battle.teams;
        const sum = (key) => blue.reduce((total, f) => total + f[key], 0);
        if (occupant) map.wear(point, occupant, (sum('hp') / sum('maxHp')) * 100);
      } else if (!map.take(point, occupant?.key, character)) session.notifyLater('Chậm một bước', 'Trong lúc bạn đánh, người khác đã chiếm mỏ này.');
    });
  }

  // ---- Giữ mỏ ----

  #own(id) {
    const point = WAR_POINTS.get(id);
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
    if (!isEmpty(state.mail)) {
      const { mail } = state;
      state.mail = { reward: {}, items: {} };
      this.save();
      this.#give(mail);
    }
    this.sent = '';
    this.#tick();
  }
}
