import * as characterModel from '../models/character.model.js';
import { DID } from './activity.js';
import * as msg from './arena-messages.js';
import { pointsOf, titleOf } from './arena-bots.js';
import { Battle, RED_WIN } from './battle/battle.js';
import { statsOfProp } from './equipment.js';
import { BOT_COUNT, FIRST_TITLE, OPEN_LEVEL, OPPONENTS, RANKING_SIZE, RANK_PRIZES, START_POINTS, STREAKS, TITLE_POINTS } from './data/arena.js';
import { COINS } from './data/festival.js';
import { ARENA_POINTS_LIMIT } from './data/holidays.js';
import { today } from './features.js';
import { expUnit, monsterReward } from './formulas.js';
import { NEWS } from './herald.js';
import { awardHint, fightRefused } from './messages.js';
import { thingsOf } from './rewards.js';
import { sessionFor } from './roster.js';
import { plainName } from './text.js';
import { PERK } from './vip.js';

const FEATURE = 'arena';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const FULL = 100;
const LOWEST_POINTS = 800;
const REGEN_MS = MINUTE; // mỗi phút hồi 1% máu
export const POTION = 119_002; // Thuốc HP Đấu trường
const HEAL = 30;
const HEAL_PRICE = 5;
const FAME_PRICE = 50;
const REFRESH_MS = 30 * MINUTE;
const BACKGROUND = 1001;
const REPORTS = 10;
const LOAD_WAITS = [800, 2500];
const clamp = (value, low, high) => Math.max(low, Math.min(high, Math.round(value)));

const NEW_DAY = { fame: 0, wantedFame: 0, fameBought: 0, healed: 0, refreshes: 0, bestStreak: 0, claimed: [] };
export const refreshPrice = (used) => 2 + 2 * used; // theo công thức của client
/** Điểm được khi thắng và mất khi thua, tùy đối thủ hơn hay kém mình bao nhiêu điểm. */
export const pointsWon = (own, other) => clamp(20 + (other - own) / 20, 8, 80);
export const pointsLost = (own, other) => clamp(12 - (other - own) / 40, 3, 20);

/** Đấu trường của một người chơi, tranh hạng với các tài khoản bot (arena-bots.js). */
export class Arena {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features, bots: session.game.arenaBots, title: null });
    this.state = this.features.get(FEATURE, null) ?? { points: START_POINTS, fights: 0, streak: 0, day: today(), ...NEW_DAY, hp: {}, hpAt: now(), opponents: [], wanted: null, freshAt: 0, prize: 0, reports: [], seenAt: now() };
    this.reported = false;
  }

  #save = () => this.features.set(FEATURE, this.state);

  // ---- Thứ hạng ----

  /** 1 là đứng đầu. Bằng điểm với bot thì người chơi đứng trên. */
  get rank() {
    let above = 0;
    while (above < BOT_COUNT && pointsOf(above + 1) > this.state.points) above += 1;
    return above + 1;
  }

  /** Hạng hiện trên bảng của một bot, sau khi chèn người chơi vào. */
  #placeOf = (botRank) => botRank + Number(botRank >= this.rank);
  get #titleId() { return titleOf(this.state.points); }
  get #hasJoined() { return this.state.fights > 0; }

  /** Danh hiệu cộng chỉ số cho cả đội. Chưa đánh trận nào thì chưa có danh hiệu. */
  bonusOf() {
    if (!this.#hasJoined) return {};
    const bonus = {};
    for (const { type, value } of this.session.game.data.boosts.get(this.#titleId)?.effects ?? []) for (const stat of statsOfProp(type)) bonus[stat] = (bonus[stat] ?? 0) + value;
    return bonus;
  }

  status = () => ({ arenaPoints: this.state.points, arenaRank: this.rank });

  /** Tính lại những gì đổi theo thời gian: máu hồi dần, sang ngày mới thì chốt thưởng hạng và mở lại các lượt. */
  #refresh() {
    const { state } = this;
    const now = this.now();
    if (state.day !== today()) {
      if (this.#hasJoined) state.prize = this.rank;
      Object.assign(state, { day: today(), ...NEW_DAY, claimed: [], hp: {} });
    }
    const healed = Math.floor((now - state.hpAt) / REGEN_MS);
    if (healed > 0) {
      state.hpAt += healed * REGEN_MS;
      for (const id of Object.keys(state.hp)) state.hp[id] = Math.min(FULL, state.hp[id] + healed);
    }
    if (!state.opponents.length || now >= state.freshAt) this.#deal();
  }

  // ---- Đối thủ ----

  /** Vài người quanh hạng của mình, phần lớn đứng trên; người bị truy nã thì đứng cao hơn hẳn. */
  #deal() {
    const { rank } = this;
    const picked = [];
    const add = (r) => { if (r >= 1 && r <= BOT_COUNT && !picked.includes(r)) picked.push(r); };
    for (const part of [0.75, 0.85, 0.92, 0.97, 1.05]) add(Math.round(rank * (part + this.random() * 0.04)));
    for (let away = 1; picked.length < OPPONENTS; away += 1) { add(rank + away); if (picked.length < OPPONENTS) add(rank - away); }
    const wanted = [Math.round(rank * 0.6), rank - 1, rank + 1].concat(Array.from({ length: BOT_COUNT }, (_, i) => i + 1)).find((r) => r >= 1 && r <= BOT_COUNT && !picked.includes(r));
    Object.assign(this.state, { opponents: picked.slice(0, OPPONENTS).map((r) => ({ rank: r, beaten: false })), wanted: { rank: wanted, beaten: false }, freshAt: this.now() + REFRESH_MS });
  }

  /** Đổi lượt đối thủ khác, tốn nguyên bảo. */
  refreshOpponents() {
    this.#refresh();
    if (!this.session.team.pay({ gold: refreshPrice(this.state.refreshes) })) return;
    this.state.refreshes += 1;
    this.#deal();
    this.#save();
    this.send();
  }

  // ---- Gửi cho client ----

  get #level() { return this.session.character.level; }
  get #fameMax() { return this.#level * 300 * (1 + this.state.fameBought); } // client ghi mỗi lần mua thêm cấp * 300
  get #sweepFame() { return this.#level * 60; }
  get #wantedFame() { return this.#level * 60; }

  #hpOf = (id) => Math.floor(this.state.hp[id] ?? FULL);

  #cardOf({ rank, beaten = false }) {
    const bot = this.bots.get(rank);
    const { points } = this.state;
    return {
      ...bot, place: this.#placeOf(rank), title: this.#titleName(titleOf(bot.points)), school: bot.hero.school, boost: this.#boost(titleOf(bot.points)), nextBoost: this.#boost(titleOf(bot.points) + 1),
      won: this.#pointsFor(bot.points), lost: pointsLost(points, bot.points), beaten,
    };
  }

  #boost = (id) => this.session.game.data.boosts.get(id);
  #titleName = (id) => (this.#boost(id)?.name ?? '').replace(/<[^>]*>/g, '').replace(/^.*?:\s*/, '');

  send() {
    if (this.#level < OPEN_LEVEL) return this.session.notify('Chưa đủ cấp', `Đấu trường mở từ cấp ${OPEN_LEVEL}.`);
    this.#refresh();
    this.#save();
    const { state, session } = this;
    const { itemMsg } = session.game;
    const { rank } = this;
    const tier = this.#tierOf(rank);
    const above = RANK_PRIZES[tier - 1];
    const titleId = this.#titleId;
    const nextTitle = titleId - FIRST_TITLE + 1;
    session.send(msg.arenaStatus({
      place: rank, prize: this.#prizeOf(state.prize || rank), nextPlace: above ? above.to : -1, nextPrize: above ? this.#prizeOf(above.to) : { reward: {}, items: [] }, hasPrize: state.prize > 0,
      untilPrize: Math.ceil((new Date(this.now()).setHours(24, 0, 0, 0) - this.now()) / 1000), points: state.points, title: this.#titleName(titleId), nextPoints: TITLE_POINTS[nextTitle], nextTitle: this.#titleName(titleId + 1),
      boost: this.#boost(titleId), nextBoost: this.#boost(titleId + 1),
    }, itemMsg));
    session.send(msg.arenaOpponents({
      opponents: state.opponents.map((o) => this.#cardOf(o)), wanted: this.#cardOf(state.wanted), untilRefresh: Math.max(0, Math.ceil((state.freshAt - this.now()) / 1000)), refreshes: state.refreshes,
      fame: state.fame, fameMax: this.#fameMax, famePrice: FAME_PRICE, fameBought: state.fameBought, wantedFame: this.#wantedFame, sweepFame: this.#sweepFame,
      streak: state.streak, hp: session.team.formation.map((id) => (id ? this.#hpOf(id) : 0)), healed: state.healed, healPrice: HEAL_PRICE, claimable: this.#streaks().some((s) => s.state === 1),
    }));
    this.#sendStreaks();
    if (!this.reported) for (const report of state.reports) session.send(msg.arenaReport(report));
    this.reported = true;
    session.team.sendWallet();
    return undefined;
  }

  /**
   * Mở bảng xếp hạng. Client chỉ bắt đầu nghe gói này sau khi tải xong giao diện của bảng, nên lần đầu phải gửi nhắc lại,
   * nếu không bảng đứng mãi ở màn hình tải.
   */
  openRanking() {
    this.#sendRanking();
    if (this.rankingOpened) return;
    this.rankingOpened = true;
    for (const wait of LOAD_WAITS) this.session.later(() => this.#sendRanking(), wait);
  }

  /** Những người đứng đầu, có cả người chơi nếu đủ cao. */
  #sendRanking() {
    const { session, rank } = this;
    const list = Array.from({ length: RANKING_SIZE }, (_, i) => this.#cardOf({ rank: i + 1 }));
    if (rank <= RANKING_SIZE && this.#hasJoined) list.splice(rank - 1, 0, this.#ownCard());
    session.send(msg.arenaRanking(list.slice(0, RANKING_SIZE).map((card) => ({ card, prize: this.#prizeOf(card.place) })), session.game.itemMsg));
  }

  #ownCard() {
    const { session, state, rank } = this;
    const { character: c, team, hero } = session;
    const titleId = this.#titleId;
    return {
      guid: c.id, name: c.name, title: this.#titleName(titleId), sex: c.sex, appr: session.look, school: hero.school, level: c.level, score: team.score, place: rank, points: state.points,
      boost: this.#boost(titleId), nextBoost: this.#boost(titleId + 1), won: 0, lost: 0, beaten: true,
    };
  }

  /** Xem thông tin một bot hoặc một người chơi khác, kể cả khi họ không ở trong game. Trả về false nếu không có ai tên này. */
  showProfile({ name }) {
    const rank = this.bots.rankOfName(name);
    if (!rank) return this.#showPlayer(name);
    const bot = this.bots.get(rank);
    this.session.send(msg.otherRole({ ...bot, place: this.#placeOf(rank), title: this.#titleName(titleOf(bot.points)) }, this.bots.members(rank), bot.session.team.formation, this.session.game.itemMsg));
    return true;
  }

  #showPlayer(name) {
    const { game } = this.session;
    const character = characterModel.listActive().find((c) => c.name === name);
    if (!character) return false;
    const { character: c, team, transform, features } = sessionFor(game, character);
    const { points = 0, fights = 0 } = features.get(FEATURE, {});
    const hero = game.data.ninjas.get(c.heroId);
    const info = { name: c.name, title: fights ? this.#titleName(titleOf(points)) : '', hero, sex: c.sex, appr: transform.form?.appr ?? hero.appr, level: c.level, points: fights ? points : 0, place: 0 };
    const { publicId } = game.recruitable;
    this.session.send(msg.otherRole(info, team.members.map((m) => ({ ...m, id: publicId(m.id) })), team.formation.map(publicId), game.itemMsg));
    return true;
  }

  // ---- Đánh ----

  /** Điểm được khi thắng. Dịp lễ thì người còn ít điểm được nhân thêm. */
  #pointsFor(other) {
    const { points } = this.state;
    return Math.round(pointsWon(points, other) * (points <= ARENA_POINTS_LIMIT ? this.session.holiday?.rate('arenaPoints') ?? 1 : 1));
  }

  #festive = (activity, reward) => this.session.holiday?.boost(activity, reward) ?? reward;

  /** iswanted: đánh người đang bị truy nã. */
  challenge({ guid, iswanted }) {
    this.#refresh();
    const rank = this.bots.rankOfGuid(guid);
    const target = iswanted ? this.state.wanted : this.state.opponents.find((o) => o.rank === rank);
    if (!target || target.rank !== rank || target.beaten) return this.#refuse();
    return this.#fight(target, { wanted: Boolean(iswanted) });
  }

  /** Thách đấu thẳng một người trong bảng xếp hạng. */
  challengeRanked({ attack }) {
    this.#refresh();
    const rank = this.bots.rankOfGuid(attack);
    if (!rank || rank > RANKING_SIZE) return this.#refuse();
    return this.#fight({ rank, beaten: false }, {});
  }

  #refuse(why = 'Đối thủ này không còn trong danh sách.') {
    this.session.notify('Đấu trường', why);
    this.session.send(fightRefused());
  }

  #fight(target, { wanted = false }) {
    const { session, state } = this;
    if (this.#level < OPEN_LEVEL) return this.#refuse(`Đấu trường mở từ cấp ${OPEN_LEVEL}.`);
    if (session.team.formation.filter(Boolean).every((id) => this.#hpOf(id) <= 0)) return this.#refuse('Cả đội đã hết máu. Chờ hồi máu, dùng thuốc, hoặc trả nguyên bảo.');
    const bot = this.bots.get(target.rank);
    const delta = { won: this.#pointsFor(bot.points), lost: pointsLost(state.points, bot.points) };
    return session.fight({
      foes: this.bots.fighters(target.rank).map((data) => ({ data, ready: true })),
      background: String(BACKGROUND),
      red: (spec) => this.#hpOf(spec.battleId) > 0 && { ...spec, startHp: Math.max(1, Math.round((spec.hp * this.#hpOf(spec.battleId)) / FULL)) },
      always: true,
      pvp: true,
      spoils: (battle) => this.#spoils(battle.result === RED_WIN, wanted, target),
      award: (reward, items, itemMsg) => msg.arenaAward(reward, items, session.battle.result === RED_WIN ? delta.won : -delta.lost, itemMsg),
      won: (battle) => this.#after(battle, bot, target, delta.won, wanted),
      lost: (battle) => this.#after(battle, bot, target, -delta.lost, wanted),
    });
  }

  #spoils(won, wanted, target) {
    const level = this.#level;
    const coins = this.session.festival?.coins(won ? COINS.ARENA_WIN : COINS.ARENA_LOSS) ?? [];
    if (!won) return { reward: { fame: this.#earnFame(level * 5) }, items: coins };
    const { state, session } = this;
    const last = !wanted && state.opponents.includes(target) && state.opponents.every((o) => o === target || o.beaten);
    const fame = this.#earnFame(level * 20) + (wanted ? this.#wantedFame : 0) + (last ? this.#sweepFame : 0);
    const { items } = session.game.data;
    const drops = [[POTION, 0.25], [250_095, 0.1]].filter(([, odds]) => this.random() < odds).map(([id]) => ({ item: items.get(id), count: 1 })).filter((i) => i.item);
    return { reward: { exp: monsterReward({ level }).exp, silver: 150 * level, fame }, items: [...coins, ...drops] };
  }

  /** Uy danh từ đấu trường có trần mỗi ngày. */
  #earnFame(amount) {
    const given = Math.max(0, Math.min(amount, this.#fameMax - this.state.fame));
    this.state.fame += given;
    return given;
  }

  #after(battle, bot, target, change, wanted) {
    const { session, state } = this;
    const won = change > 0;
    const before = { title: this.#titleId, joined: this.#hasJoined };
    const rank = this.rank;
    for (const f of battle.teams.red) state.hp[f.id] = Math.floor((f.hp / f.maxHp) * FULL);
    state.fights += 1;
    state.points = Math.max(LOWEST_POINTS, state.points + change);
    state.streak = won ? state.streak + 1 : 0;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    if (won) target.beaten = true;
    const { achievements } = session;
    if (won) achievements?.count('arenaWins');
    if (won && wanted) achievements?.count('arenaWanted');
    achievements?.streak('arenaStreak', won);
    const mark = STREAKS.findIndex((s) => s.wins === state.streak);
    if (mark >= 0) {
      const { reward, items } = this.#streakPrize(STREAKS[mark]);
      session.game.herald.say(NEWS.ARENA_STREAK + mark, session.character.name, ...items.map((i) => `${plainName(i.item.name)} x${i.count}`), reward.exp || reward.silver);
    }
    achievements?.streak('arenaLosses', !won);
    if (state.opponents.every((o) => o.beaten)) this.#deal();
    this.#report({ name: bot.name, own: true, won, points: change, before: rank });
    this.#save();
    session.activity?.record(DID.ARENA);
    session.story?.happened('arena');
    session.sendProgress();
    if (!before.joined || before.title !== this.#titleId) {
      session.notifyLater('Danh hiệu Đấu trường', `${change > 0 ? 'Bạn đã giành được danh hiệu' : 'Danh hiệu của bạn đổi thành'} ${this.#titleName(this.#titleId)}.`);
    }
    this.send();
  }

  #report({ name, own, won, points, before }) {
    const { rank, state } = this;
    const report = { at: Math.floor(this.now() / 1000), name, own, won, points, place: rank, trend: rank < before ? 1 : rank > before ? 2 : 0 };
    state.reports = [...state.reports, report].slice(-REPORTS);
    if (this.reported) this.session.send(msg.arenaReport(report));
  }

  // ---- Lúc vắng mặt ----

  /** Bot đứng gần tới thách đấu khi người chơi không có mặt: cứ 6 giờ một người, tối đa ba. */
  catchUp() {
    const { state, session } = this;
    const visits = Math.min(3, Math.floor((this.now() - state.seenAt) / (6 * HOUR)));
    state.seenAt = this.now();
    if (!this.#hasJoined || this.#level < OPEN_LEVEL || visits < 1) return this.#save();
    const start = state.points;
    for (let i = 0; i < visits; i += 1) {
      const { rank } = this;
      const attacker = clamp(rank * (1.02 + this.random() * 0.12) + 1, 1, BOT_COUNT);
      const bot = this.bots.get(attacker);
      const battle = new Battle({ red: session.team.battleSpecs({ pvp: true }), blue: this.bots.fighters(attacker), arts: session.team.battleArts(), data: session.game.data });
      battle.finish();
      const won = battle.result === RED_WIN;
      const change = won ? 5 : -pointsLost(state.points, bot.points);
      state.points = Math.max(LOWEST_POINTS, state.points + change);
      this.#report({ name: bot.name, own: false, won, points: change, before: rank });
    }
    this.#save();
    return session.notify('Bạn đã bị thách đấu khi vắng mặt', `${visits} người đã thách đấu đội của bạn. Điểm đấu trường: ${start} → ${state.points}, hạng ${this.rank}.`);
  }

  stop() {
    this.state.seenAt = this.now();
    this.#save();
  }

  // ---- Máu, uy danh ----

  /** Hồi 30% máu cho người ở vị trí pos (đếm từ 1). Dùng thuốc trước, hết thuốc mới tới nguyên bảo. */
  heal({ pos }) {
    this.#refresh();
    const { session, state } = this;
    const id = session.team.formation[pos - 1];
    if (!id || this.#hpOf(id) >= FULL) return;
    const { inventory } = session.team;
    if (inventory.count(POTION)) inventory.take(POTION, 1);
    else {
      if (state.healed >= session.wallet.perk(PERK.ARENA_HP)) return void session.notify('Hết lượt mua', 'Hôm nay đã mua máu đủ số lần. Lên cấp VIP để có thêm lượt, hoặc dùng Thuốc HP Đấu trường.');
      if (!session.team.pay({ gold: HEAL_PRICE })) return;
      state.healed += 1;
    }
    state.hp[id] = Math.min(FULL, this.#hpOf(id) + HEAL);
    this.#save();
    this.send();
  }

  buyFame() {
    this.#refresh();
    const { session, state } = this;
    if (state.fameBought >= session.wallet.perk(PERK.ARENA_FAME) || !session.team.pay({ gold: FAME_PRICE })) return;
    state.fameBought += 1;
    this.#save();
    this.send();
  }

  // ---- Thưởng ----

  #tierOf = (rank) => RANK_PRIZES.findIndex((p) => rank <= p.to);
  #items = (list) => thingsOf(this.session.game, list);
  #prizeOf(rank) {
    const { fame, silver, gift, items } = RANK_PRIZES[this.#tierOf(rank)];
    return { reward: this.#festive('arenaRank', { fame: fame * this.#level, silver: silver * this.#level, gift }), items: this.#items(items) };
  }

  #give({ reward, items }) {
    this.session.reward(reward, items);
    this.session.send(awardHint(reward, items, this.session.game.itemMsg));
  }

  /** Nhận thưởng của thứ hạng lúc 0 giờ. */
  claimPrize() {
    this.#refresh();
    if (!this.state.prize) return;
    const prize = this.#prizeOf(this.state.prize);
    if (this.state.prize <= 100) this.session.achievements?.count('arenaTop100');
    this.state.prize = 0;
    this.#save();
    this.#give(prize);
    this.send();
  }

  #streaks = () => STREAKS.map((s, i) => ({ ...s, id: i + 1, state: this.state.claimed.includes(i + 1) ? 2 : Number(this.state.bestStreak >= s.wins) }));
  #streakPrize = ({ exp = 0, silver = 0, items }) => ({ reward: this.#festive('arenaStreak', { exp: Math.round(exp * expUnit(this.#level)), silver: silver * this.#level }), items: this.#items(items) });
  #sendStreaks = () => this.session.send(msg.arenaStreaks(this.#streaks().map((s) => ({ ...s, prize: this.#streakPrize(s) })), this.session.game.itemMsg));

  claimStreak({ prizeid }) {
    this.#refresh();
    const streak = this.#streaks()[prizeid - 1];
    if (streak?.state !== 1) return;
    this.state.claimed.push(prizeid);
    this.#save();
    this.#give(this.#streakPrize(streak));
    this.#sendStreaks();
  }
}
