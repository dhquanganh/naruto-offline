import { PURSE_MAX } from '../services/character.service.js';
import { DID } from './activity.js';
import { Battle, RED_WIN } from './battle/battle.js';
import { BASE_REWARD, FAST_PRICE_MAX, GUARD_TIMES, LANDS, MAX_ROBBED, OPEN_LEVEL, PATHS, RAID_CHANCE, ROBBERIES, ROB_SHARE, SHIPS, TREASURE_RATES } from './data/escort.js';
import { COINS } from './data/festival.js';
import { BOT_COUNT, ELITE_BOTS } from './data/arena.js';
import { profileOf } from './arena-bots.js';
import * as escortMsg from './escort-messages.js';
import { monsterReward } from './formulas.js';
import { awardHint } from './messages.js';
import { PERK } from './vip.js';

const FEATURE = 'escort';
const BACKGROUND = '1001';
const REFRESH_MS = 60_000; // lúc đang mở bảng thì thuyền mới ra khơi đều đặn
const LEVELS_AROUND = 6;
const FRESH = { voyage: null, losses: 0, clean: 0 };

const guardKey = (name) => `guard:${name}`;
const pathOf = (id) => PATHS.find((p) => p.id === id);
const landOf = (id) => LANDS.find((l) => l.id === id);
/** Thời điểm tới từng chặng, tính bằng giây kể từ lúc rời bến. */
const arrivals = (path) => {
  let at = 0;
  return path.legs.map(([land, seconds]) => ({ land, at: (at += seconds) }));
};
const lengthOf = (path) => path.legs.reduce((sum, [, seconds]) => sum + seconds, 0);
export const fastPrice = (secondsLeft) => Math.min(FAST_PRICE_MAX, Math.max(1, Math.ceil(secondsLeft / 120)));
/** Kho báu nhặt ở một đảo: 1 trắng ... 5 vàng. */
export function rollTreasure(odds, random) {
  let left = random() * odds.reduce((a, b) => a + b, 0);
  return odds.findIndex((o) => (left -= o) < 0) + 1;
}
export function cargoOf({ ship, treasure }, level) {
  const rate = SHIPS[ship - 1].rate * TREASURE_RATES[treasure];
  const fight = monsterReward({ level });
  return { silver: Math.round(fight.silver * BASE_REWARD.silver * rate), fame: Math.round(fight.fame * BASE_REWARD.fame * rate) };
}
const count = (n) => n.toLocaleString('vi-VN');
const shareOf = (cargo, share) => Object.fromEntries(Object.entries(cargo).map(([key, value]) => [key, Math.round(value * share)]));

/** Đại hải trình: cho thuyền đi tìm kho báu, canh thuyền khỏi bị cướp, và đi cướp thuyền của các bot. */
export class Escort {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features, fleet: [], watching: false });
    this.state = this.features.get(FEATURE, FRESH);
  }

  #save = () => this.features.set(FEATURE, this.state);
  #seconds = () => Math.floor(this.now() / 1000);
  get #level() { return this.session.character.level; }
  get #eventRate() { return this.session.holiday?.rate('escort') ?? 1; }
  get #escortsLeft() { return Math.max(0, this.session.wallet.perk(PERK.ESCORTS) - this.features.used('escort')); }
  get #robberiesLeft() { return Math.max(0, ROBBERIES - this.features.used('rob')); }
  #endOf = ({ path, start }) => start + lengthOf(pathOf(path));

  // ---- Bảng ----

  open() {
    if (this.#level < OPEN_LEVEL) return this.session.notify('Chưa đủ cấp', `Đại hải trình mở từ cấp ${OPEN_LEVEL}.`);
    this.advance();
    if (!this.watching) {
      this.watching = true;
      this.#keepFresh();
    }
    return this.send();
  }

  close() {
    this.watching = false;
  }

  #keepFresh() {
    this.session.later(() => {
      if (!this.watching) return;
      const before = this.fleet.length;
      this.#refill();
      if (this.fleet.length !== before || this.changed) this.send();
      this.#keepFresh();
    }, REFRESH_MS);
  }

  send() {
    if (!this.watching) return;
    this.#refill();
    this.changed = false;
    const { session, state } = this;
    const { voyage } = state;
    const { character: c } = session;
    // Client ghi giờ đến thẳng vào tuyến, nên phải gửi lại tuyến trước mỗi lần gửi thuyền.
    session.send(escortMsg.escortInfo({
      escorts: this.#escortsLeft, robberies: this.#robberiesLeft, fastPrice: voyage ? fastPrice(this.#endOf(voyage) - this.#seconds()) : 0, paths: PATHS, lands: LANDS, ships: SHIPS,
    }));
    const { guilds, arenaBots } = session.game;
    const own = voyage && { ...voyage, guid: c.id, name: c.name, level: c.level, guild: guilds.of(c.id)?.name, guardGuid: voyage.guard ? arenaBots.get(arenaBots.rankOfName(voyage.guard)).guid : '' };
    session.send(escortMsg.escortShips(own, this.fleet.map((s) => ({ ...s, guild: guilds.of(s.guid)?.name }))));
  }

  // ---- Thuyền của bot ----

  /** Bot ngang cấp người chơi, trừ mười người mạnh nhất. */
  #rivals() {
    const ranks = Array.from({ length: BOT_COUNT - ELITE_BOTS }, (_, i) => ELITE_BOTS + 1 + i);
    const near = ranks.filter((r) => Math.abs(profileOf(r).level - this.#level) <= LEVELS_AROUND);
    return near.length ? near : ranks.slice(0, 40);
  }

  #anyRival() {
    const ranks = this.#rivals().filter((r) => !this.fleet.some((s) => s.rank === r));
    return this.session.game.arenaBots.get(ranks[Math.floor(this.random() * ranks.length)]);
  }

  /** Mỗi tuyến một thuyền: client giữ chung giờ đến cho mọi thuyền trên cùng tuyến, để hai chiếc thì cả hai chạy sai chỗ. */
  #refill() {
    const now = this.#seconds();
    const own = this.state.voyage?.path;
    this.fleet = this.fleet.filter((s) => s.path !== own && this.#endOf(s) > now);
    for (const path of PATHS) {
      if (path.id === own || this.fleet.some((s) => s.path === path.id)) continue;
      const { rank, guid, name, level } = this.#anyRival();
      const past = this.random() * 0.6; // đang đi dở một đoạn
      const seen = arrivals(path).filter((a) => landOf(a.land).odds).map((a) => rollTreasure(landOf(a.land).odds, this.random));
      this.fleet.push({ rank, guid, name, level, path: path.id, ship: 1 + Math.floor(this.random() ** 1.6 * SHIPS.length), treasure: Math.max(...seen), start: now - Math.round(lengthOf(path) * past), robbed: 0 });
    }
  }

  // ---- Chuyến đi của mình ----

  start({ ship, path: pathId }) {
    this.advance();
    const { session, state } = this;
    const path = pathOf(pathId);
    const token = SHIPS[ship - 1];
    if (!path || !token || state.voyage || this.#level < OPEN_LEVEL || !this.#escortsLeft) return;
    if (!session.team.inventory.count(token.item)) return void session.notify('Thiếu lệnh thuyền', `Chưa có ${token.name}. Mua ở Cửa hàng, trang Đạo cụ, hoặc nhặt trong Phó bản.`);
    session.team.inventory.take(token.item, 1);
    this.features.use('escort');
    state.voyage = { ship, path: path.id, treasure: 0, start: this.#seconds(), robbed: 0, events: this.#plan(path), guard: this.guard ?? '' };
    if (this.guard) this.features.use(guardKey(this.guard));
    this.guard = null;
    this.#save();
    this.#schedule();
    this.send();
  }

  /** Mời một người bạn đi hộ tống chuyến sắp tới. Bot nhận lời ngay. */
  invite({ guardname: name }) {
    const { session } = this;
    if (this.state.voyage || !session.friends.has(name)) return;
    if (!session.game.arenaBots.rankOfName(name)) return void session.notify('Hộ tống', 'Người này đang bận, hãy mời người khác.');
    if (this.guardsLeft(name) <= 0) return void session.notify('Hộ tống', `${name} hôm nay đã đi đủ ${GUARD_TIMES} chuyến.`);
    this.guard = name;
    session.send(escortMsg.guardAnswer(true));
  }
  dismiss() { this.guard = null; }
  guardsLeft = (name) => (this.session.game.arenaBots.rankOfName(name) ? GUARD_TIMES - this.features.used(guardKey(name)) : 0);

  /** Người hộ tống ra tay trước: hơn kẻ cướp càng nhiều thì càng dễ đuổi được. */
  #guarded(voyage, raider) {
    const { arenaBots } = this.session.game;
    const rank = voyage.guard ? arenaBots.rankOfName(voyage.guard) : 0;
    return rank > 0 && this.random() < 1 / (1 + (arenaBots.get(raider).score / arenaBots.get(rank).score) ** 2);
  }

  /** Định trước mọi việc sẽ xảy ra, để thoát game giữa chừng thì chuyến đi vẫn chạy tiếp. at: giây kể từ lúc rời bến. */
  #plan(path) {
    const stops = arrivals(path).filter((a) => landOf(a.land).odds).map(({ land, at }) => ({ at, treasure: rollTreasure(landOf(land).odds, this.random) }));
    const length = lengthOf(path);
    const raids = [0, 1].filter(() => this.random() < RAID_CHANCE).map((half) => ({ at: Math.round(length * (half / 2 + 0.1 + this.random() * 0.35)), raider: this.#anyRival().rank }));
    return [...stops, ...raids].sort((a, b) => a.at - b.at);
  }

  resume() {
    this.advance();
    this.#schedule();
  }

  #schedule() {
    const { voyage } = this.state;
    if (!voyage) return;
    const next = Math.min(voyage.start + (voyage.events[0]?.at ?? Infinity), this.#endOf(voyage));
    this.session.later(() => {
      if (this.state.voyage !== voyage) return;
      this.advance();
      this.#schedule();
      this.send();
    }, Math.max(0, next * 1000 - this.now()) + 500);
  }

  /** Cho chuyến đi chạy tới giờ hiện tại. */
  advance() {
    const { voyage } = this.state;
    if (!voyage) return;
    const now = this.#seconds();
    const due = voyage.events.filter((e) => voyage.start + e.at <= now);
    if (!due.length && now < this.#endOf(voyage)) return;
    voyage.events = voyage.events.slice(due.length);
    for (const event of due) this.#happen(voyage, event);
    if (now >= this.#endOf(voyage)) this.#finish();
    this.changed = true;
    this.#save();
  }

  #happen(voyage, { treasure, raider }) {
    if (treasure) voyage.treasure = Math.max(voyage.treasure, treasure);
    else if (voyage.robbed < MAX_ROBBED && !this.#guarded(voyage, raider)) this.#defend(voyage, raider);
  }

  /** Bot chặn cướp: hai đội tự đánh, thua thì mất một phần hàng. */
  #defend(voyage, raider) {
    const { session } = this;
    const { arenaBots, data } = session.game;
    const bot = arenaBots.get(raider);
    const battle = new Battle({ red: session.team.battleSpecs({ pvp: true }), blue: arenaBots.fighters(raider), arts: session.team.battleArts(), data });
    battle.auto = true;
    battle.finish();
    const lost = battle.result !== RED_WIN;
    if (lost) voyage.robbed += 1;
    session.send(escortMsg.escortRobbed({ attacker: bot, defender: { guid: session.character.id, name: session.character.name }, won: lost }));
  }

  #finish() {
    const { session, state } = this;
    const { voyage } = state;
    state.voyage = null;
    const cargo = shareOf(cargoOf(voyage, this.#level), (1 - ROB_SHARE * voyage.robbed) * this.#eventRate);
    const coins = session.festival?.coins(COINS.ESCORT) ?? [];
    const full = session.character.fame + cargo.fame > PURSE_MAX;
    session.reward(cargo, coins);
    session.metrics?.add('escortFame', cargo.fame);
    session.send(awardHint(cargo, coins, session.game.itemMsg));
    session.notifyLater('Tìm kho báu xong', [
      `Thuyền đã về bến với ${count(cargo.silver)} bạc và ${count(cargo.fame)} uy danh.`,
      this.#eventRate > 1 && `Đang có sự kiện tầm bảo: phần thưởng đã nhân ${this.#eventRate}.`,
      voyage.robbed && `Trên đường bị cướp ${voyage.robbed} lần.`,
      full && `Uy danh đã chạm mức tối đa ${count(PURSE_MAX)}, phần dư bị bỏ. Hãy dùng bớt.`,
    ].filter(Boolean).join('<br>'));
    session.activity?.record(DID.ESCORT);
    session.achievements?.count('escort');
    session.achievements?.streak('cleanEscort', !voyage.robbed);
  }

  /** Trả nguyên bảo để thuyền về ngay. */
  finishNow() {
    this.advance();
    const { voyage } = this.state;
    if (!voyage) return;
    const { session } = this;
    if (!session.team.pay({ gold: fastPrice(this.#endOf(voyage) - this.#seconds()) })) return void session.notify('Không đủ nguyên bảo', 'Không đủ nguyên bảo hoặc phiếu để thuyền về ngay.');
    for (const event of voyage.events.filter((e) => e.treasure)) this.#happen(voyage, event); // vẫn ghé đủ đảo, nhưng thoát được cướp
    this.#finish();
    this.#save();
    this.send();
  }

  // ---- Đi cướp ----

  rob({ guuid }) {
    this.advance();
    const { session } = this;
    const { game } = session;
    const target = this.fleet.find((s) => s.guid === guuid);
    if (!target || this.#endOf(target) <= this.#seconds()) return void session.notify('Cướp thất bại', 'Thuyền này đã cập bến.');
    if (target.robbed) return void session.notify('Cướp thất bại', 'Bạn đã cướp thuyền này rồi.');
    if (!this.#robberiesLeft) return;
    this.features.use('rob');
    const cargo = shareOf(cargoOf(target, Math.min(this.#level, target.level)), ROB_SHARE * this.#eventRate);
    const after = (won) => () => {
      if (won) target.robbed += 1;
      session.send(escortMsg.escortRobbed({ attacker: { guid: session.character.id, name: session.character.name }, defender: target, won }));
      session.send(escortMsg.escortCounts(session.character.id, this.#robberiesLeft, this.#escortsLeft));
      session.activity?.record(DID.ROB);
      if (won) session.achievements?.count('rob');
      session.achievements?.streak('robLoss', !won);
      session.sendProgress();
      this.send();
    };
    session.fight({
      foes: game.arenaBots.fighters(target.rank).map((data) => ({ data, ready: true })), background: BACKGROUND, pvp: true,
      spoils: () => ({ reward: cargo, items: session.festival?.coins(COINS.ROB) ?? [] }), won: after(true), lost: after(false),
    });
  }
}
