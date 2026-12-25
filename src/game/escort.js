import * as featureModel from '../models/feature.model.js';
import { PURSE_MAX, addReward } from '../services/character.service.js';
import { DID } from './activity.js';
import { Battle, RED_WIN } from './battle/battle.js';
import { BASE_REWARD, FAST_PRICE_MAX, GUARD_TIMES, LANDS, MAX_ROBBED, OPEN_LEVEL, PATHS, RAID_CHANCE, ROBBERIES, ROB_SHARE, SHIPS, TREASURE_RATES } from './data/escort.js';
import { COINS } from './data/festival.js';
import { BOT_COUNT, ELITE_BOTS } from './data/arena.js';
import { profileOf } from './arena-bots.js';
import * as escortMsg from './escort-messages.js';
import { monsterReward } from './formulas.js';
import { Features } from './features.js';
import { awardHint, letter } from './messages.js';
import { characterNamed, characterOf, editAway, playing, rivalOf, teamOf } from './rivals.js';
import { PERK } from './vip.js';

const FEATURE = 'escort';
const BACKGROUND = '1001';
const REFRESH_MS = 60_000; // lúc đang mở bảng thì thuyền mới ra khơi đều đặn
const LEVELS_AROUND = 6;
const FRESH = { voyage: null, losses: 0, clean: 0 };

const GUARD_SHARE = 0.1; // phần uy danh của chuyến đi mà người thật đi hộ tống được nhận
const REMEMBERED = 20;
/** Thư có sẵn trong bảng của game. */
const LETTER = { ROBBED: 201, HELD: 202, INVITED: 203 };

const guardKey = (name) => `guard:${name}`;
const GUARD_TRIPS = 'guardTrips'; // số chuyến người thật đã đi hộ tống cho người khác trong ngày
const shipKey = ({ guid, start }) => `${guid}@${start}`;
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
    const guardRank = arenaBots.rankOfName(voyage?.guard);
    const own = voyage && { ...voyage, guid: c.id, name: c.name, level: c.level, guild: guilds.of(c.id)?.name, guardGuid: guardRank ? arenaBots.get(guardRank).guid : characterNamed(voyage.guard)?.id ?? '' };
    session.send(escortMsg.escortShips(own, this.fleet.map((s) => ({ ...s, guild: guilds.of(s.guid)?.name }))));
  }

  // ---- Thuyền của người khác ----

  /** Thuyền đang chạy của những người chơi thật mà mình chưa cướp. */
  #realShips(now) {
    const { character, game } = this.session;
    return featureModel.everyone(FEATURE).filter(({ id, data }) => id !== character.id && data.voyage && this.#endOf(data.voyage) > now).flatMap(({ id }) => {
      const owner = characterOf(id);
      const voyage = (playing(game, id)?.escort?.state ?? featureModel.list(id).get(FEATURE)).voyage;
      if (!owner || !voyage) return [];
      const { path, ship, treasure, start } = voyage;
      return [{ player: id, guid: id, name: owner.name, level: owner.level, path, ship, treasure: Math.max(1, treasure), start, robbed: Number(this.state.robbed?.includes(shipKey({ guid: id, start })) ?? false) }];
    });
  }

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
    const real = [...new Map(this.#realShips(now).filter((s) => s.path !== own).map((s) => [s.path, s])).values()];
    this.fleet = [...real, ...this.fleet.filter((s) => !s.player && s.path !== own && this.#endOf(s) > now && !real.some((r) => r.path === s.path))];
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
    if (this.guard) this.#useGuard(this.guard);
    this.guard = null;
    this.#save();
    this.#schedule();
    this.send();
  }

  /** Mời một người bạn đi hộ tống chuyến sắp tới. Bot nhận lời ngay, người thật thì nhận được thư và tự trả lời. */
  invite({ guardname: name }) {
    const { session } = this;
    if (this.state.voyage || !session.friends.has(name)) return;
    const friend = this.#friend(name);
    if (!session.game.arenaBots.rankOfName(name) && !friend) return void session.notify('Hộ tống', `${name} không ở trong game, hoặc chưa kết bạn lại với bạn.`);
    if (this.guardsLeft(name) <= 0) return void session.notify('Hộ tống', `${name} hôm nay đã đi đủ ${GUARD_TIMES} chuyến.`);
    this.inviting = friend ? name : null;
    if (friend) return void friend.send(letter(LETTER.INVITED, session.character.name));
    this.guard = name;
    session.send(escortMsg.guardAnswer(true));
  }
  dismiss() { Object.assign(this, { guard: null, inviting: null }); }

  /** Người thật đang chơi và cũng coi mình là bạn. */
  #friend(name) {
    const { game, character } = this.session;
    const friend = game.players().find((s) => s.character.name === name);
    return friend?.friends?.has(character.name) ? friend : null;
  }

  /** Trả lời thư mời của người khác. */
  reply({ invitedname, isagree }) {
    const { session } = this;
    const host = session.game.players().find((s) => s.character.name === invitedname)?.escort;
    if (host?.inviting !== session.character.name) return void session.notify('Hộ tống', 'Lời mời này đã hết hạn.');
    host.inviting = null;
    if (isagree) host.guard = session.character.name;
    else host.session.notify('Hộ tống', `${session.character.name} không đi được.`);
    host.session.send(escortMsg.guardAnswer(isagree === true));
  }

  guardsLeft(name) {
    if (this.session.game.arenaBots.rankOfName(name)) return GUARD_TIMES - this.features.used(guardKey(name));
    const guard = characterNamed(name);
    return guard ? GUARD_TIMES - this.#featuresOf(guard).used(GUARD_TRIPS) : 0;
  }

  #featuresOf = ({ id }) => playing(this.session.game, id)?.features ?? new Features(id);
  #useGuard(name) {
    if (this.session.game.arenaBots.rankOfName(name)) return this.features.use(guardKey(name));
    const guard = characterNamed(name);
    return guard && this.#featuresOf(guard).use(GUARD_TRIPS);
  }

  /** Sức của người đi hộ tống, 0 nếu không có ai. */
  #guardScore(name) {
    const { game } = this.session;
    const rank = game.arenaBots.rankOfName(name);
    if (rank) return game.arenaBots.get(rank).score;
    const guard = name && characterNamed(name);
    return guard ? rivalOf(game, guard.id).team.score : 0;
  }

  /** Người hộ tống ra tay trước: hơn kẻ cướp càng nhiều thì càng dễ đuổi được. */
  #guarded(voyage, raiderScore) {
    const score = this.#guardScore(voyage.guard);
    return score > 0 && this.random() < 1 / (1 + (raiderScore / score) ** 2);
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
    else if (voyage.robbed < MAX_ROBBED && !this.#guarded(voyage, this.session.game.arenaBots.get(raider).score)) this.#defend(voyage, raider);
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
    this.#payGuard(voyage, cargo);
    session.activity?.record(DID.ESCORT);
    session.achievements?.count('escort');
    session.achievements?.streak('cleanEscort', !voyage.robbed);
  }

  /** Người thật đi hộ tống được chia một phần uy danh, kể cả khi đã thoát game. */
  #payGuard({ guard }, { fame }) {
    const { game, character: owner } = this.session;
    const character = guard && !game.arenaBots.rankOfName(guard) && characterNamed(guard);
    if (!character) return;
    const reward = { fame: Math.round(fame * GUARD_SHARE) };
    const session = playing(game, character.id);
    if (!session) return void addReward(character, reward);
    session.reward(reward);
    session.notifyLater('Hộ tống', `Thuyền của ${owner.name} đã về bến, bạn được chia ${count(reward.fame)} uy danh.`);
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
    const owner = target.player ? rivalOf(game, target.player) : null;
    const voyage = target.player && (owner?.escort?.state ?? owner?.features.get(FEATURE))?.voyage;
    if (target.player && (voyage?.start !== target.start || voyage.robbed >= MAX_ROBBED)) return void session.notify('Cướp thất bại', 'Thuyền này đã cập bến, hoặc không còn gì để cướp.');
    this.features.use('rob');
    if (owner && this.#guarded(voyage, session.team.score)) {
      this.#remember(target);
      this.#tellOwner(target, false, {});
      session.notify('Cướp thất bại', `${voyage.guard} đi hộ tống thuyền này đã đuổi bạn đi.`);
      return void this.send();
    }
    const cargo = shareOf(cargoOf(target, Math.min(this.#level, target.level)), ROB_SHARE * this.#eventRate);
    const after = (won) => () => {
      if (won) target.robbed += 1;
      if (owner) this.#remember(target);
      if (owner) this.#tellOwner(target, won, cargo);
      session.send(escortMsg.escortRobbed({ attacker: { guid: session.character.id, name: session.character.name }, defender: target, won }));
      session.send(escortMsg.escortCounts(session.character.id, this.#robberiesLeft, this.#escortsLeft));
      session.activity?.record(DID.ROB);
      if (won) session.achievements?.count('rob');
      session.achievements?.streak('robLoss', !won);
      session.sendProgress();
      this.send();
    };
    session.fight({
      foes: owner ? teamOf(owner) : game.arenaBots.fighters(target.rank).map((data) => ({ data, ready: true })), background: BACKGROUND, pvp: true,
      spoils: () => ({ reward: cargo, items: session.festival?.coins(COINS.ROB) ?? [] }), won: after(true), lost: after(false),
    });
  }
  /** Mỗi thuyền của người thật chỉ gặp một lần. */
  #remember(target) {
    target.robbed = 1;
    this.state.robbed = [...(this.state.robbed ?? []), shipKey(target)].slice(-REMEMBERED);
    this.#save();
  }

  #tellOwner({ player, start }, won, cargo) {
    const { session } = this;
    const { id: guid, name } = session.character;
    const owner = playing(session.game, player);
    if (owner?.escort) owner.escort.raided({ guid, name }, won, cargo);
    else if (won) editAway(player, FEATURE, (state) => (state.voyage?.start === start ? { ...state, voyage: { ...state.voyage, robbed: state.voyage.robbed + 1 } } : state));
  }

  /** Một người chơi khác vừa tới cướp thuyền của mình. */
  raided(thief, won, cargo) {
    const { session, state } = this;
    if (won && state.voyage) state.voyage.robbed += 1;
    this.#save();
    session.send(won ? letter(LETTER.ROBBED, thief.name, count(cargo.fame), count(cargo.silver)) : letter(LETTER.HELD, thief.name));
    session.send(escortMsg.escortRobbed({ attacker: thief, defender: { guid: session.character.id, name: session.character.name }, won }));
    this.send();
  }
}
