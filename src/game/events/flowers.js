import * as characterModel from '../../models/character.model.js';
import * as featureModel from '../../models/feature.model.js';
import * as worldModel from '../../models/world.model.js';
import { BOUQUETS } from '../data/fun.js';
import { Metrics } from '../metrics.js';
import { Features } from '../features.js';
import { awardHint } from '../messages.js';
import { prizeOf } from '../rewards.js';
import { midnight, weekStart } from '../calendar.js';
import * as msg from './messages.js';

const STORE = 'flowers';
const FEATURE = 'flowers';
const LOG_MAX = 20;
const RIVALS = 12;
const RIVAL_BEST = { sent: 1400, got: 1100 }; // bot đứng đầu lúc hết tuần
const REPLY_MS = [4000, 12_000]; // bot nhận hoa rồi gửi lại sau chừng này
const REPLY_CHANCE = 0.7;
const TABLE_LIFE_MS = 4000; // client hỏi mỗi giây một lần
const METRIC = { sent: 'flowersSent', got: 'flowers' };
const between = ([low, high], random) => low + random() * (high - low);

/** Bảng hoa của cả server: hai bảng "gửi nhiều nhất" và "nhận nhiều nhất" trong tuần. Hoa gửi cho bot được cộng vào số của bot. */
export class FlowerBoard {
  #cache = null;

  constructor(game) {
    this.game = game;
  }

  now = () => this.game.clock();
  get #prizes() { return this.game.settings.get('flowers').ranks; }
  forget() { this.#cache = null; }

  #bots(kind, last) {
    const week = weekStart(this.now());
    const passed = last ? 1 : (this.now() - week) / (midnight(week, 7) - week);
    const extra = kind === 'got' ? this.#given(last ? midnight(week, -7) : week) : {};
    const names = new Set([...Array.from({ length: RIVALS }, (_, i) => this.game.arenaBots.nameOf(8 + i * 17 + (kind === 'got' ? 5 : 0))), ...Object.keys(extra)]);
    return [...names].map((name, i) => ({ name, count: Math.round(i < RIVALS ? RIVAL_BEST[kind] * passed ** 1.1 * 0.72 ** i : 0) + (extra[name] ?? 0) }));
  }

  /** Hoa mà người chơi đã gửi cho các bot trong tuần bắt đầu lúc key. */
  #given(key) {
    const state = worldModel.get(STORE);
    if (state?.key === key) return state.week;
    return state && midnight(state.key, -7) === key ? state.last : {};
  }

  #rank(kind, last) {
    const players = characterModel.listActive().map((c) => {
      const playing = this.game.players().find((s) => s.character.id === c.id);
      const metrics = playing?.metrics ?? new Metrics({ features: new Features(c.id) }, { now: this.now });
      return { name: c.name, character: c.id, count: last ? metrics.lastWeek(METRIC[kind]) : metrics.get('week', METRIC[kind]) };
    });
    return [...players, ...this.#bots(kind, last)].filter((r) => r.count > 0).sort((a, b) => b.count - a.count).slice(0, this.#prizes.length);
  }

  /** Năm hạng đầu của tuần này. */
  tables() {
    if (this.#cache && Math.abs(this.now() - this.#cache.at) < TABLE_LIFE_MS) return this.#cache;
    this.#cache = { at: this.now(), sent: this.#rank('sent'), got: this.#rank('got') };
    return this.#cache;
  }

  /** Hạng của một nhân vật ở tuần trước, 0 nếu không vào bảng hoặc chưa đủ số hoa của hạng đó. */
  lastPlace(kind, character) {
    const rows = this.#rank(kind, true);
    const at = rows.findIndex((r) => r.character === character);
    return at >= 0 && rows[at].count >= this.#prizes[at].least ? at + 1 : 0;
  }

  /** Bot vừa nhận hoa. */
  botGot(name, count) {
    const key = weekStart(this.now());
    const state = { key, week: this.#given(key), last: this.#given(midnight(key, -7)) };
    state.week[name] = (state.week[name] ?? 0) + count;
    worldModel.save(STORE, state);
    this.forget();
  }
}

/** Phần bảng hoa của một người chơi: gửi hoa cho bạn bè, nhật ký, quà cuối tuần. */
export class Flowers {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, board: session.game.flowers });
  }

  get state() { return this.session.features.get(FEATURE, { sentLog: [], gotLog: [], claimed: 0 }); }
  #save(change) { this.session.features.set(FEATURE, { ...this.state, ...change }); }
  get #rules() { return this.session.game.settings.get('flowers'); }
  #things = (prize) => prizeOf(this.session.game, prize);
  /** Bốn loại bó hoa kèm giá và quà. */
  get #bouquets() { return this.#rules.bouquets.map((b, i) => ({ ...BOUQUETS[i], ...b, prize: this.#things(b.prize) })); }
  #left() {
    const { perDay } = this.#rules;
    return BOUQUETS.map((b) => Math.max(0, perDay - this.session.features.used(`flower${b.count}`)));
  }

  #view() {
    const { metrics } = this.session;
    const { ranks } = this.#rules;
    const rows = (list) => list.map((r, i) => ({ ...r, rank: i + 1, least: ranks[i].least, prize: this.#things(ranks[i]) }));
    const { sent, got } = this.board.tables();
    const { sentLog, gotLog } = this.state;
    return { left: this.#left(), sent: rows(sent), got: rows(got), sentLog, gotLog, mySent: metrics.shown('week', METRIC.sent), myGot: metrics.shown('week', METRIC.got) };
  }

  open() {
    const starts = weekStart(this.now());
    this.session.send(msg.flowerInfo({ starts, now: this.now(), ends: midnight(starts, 7), bouquets: this.#bouquets, ...this.#view() }, this.session.game.itemMsg));
    this.update();
  }

  update() { this.session.send(msg.flowerUpdate(this.#view(), this.session.game.itemMsg)); }

  give({ name, num }) {
    const { session } = this;
    const { perDay } = this.#rules;
    const bouquet = this.#bouquets.find((b) => b.count === num);
    if (!bouquet || !session.friends.has(name)) return undefined;
    const used = `flower${num}`;
    const refused = session.character.level < bouquet.level ? `Bó ${num} bông cần cấp ${bouquet.level}.` : session.features.used(used) >= perDay ? `Mỗi loại hoa mỗi ngày chỉ gửi được ${perDay} lần.` : null;
    if (refused) return session.notify('Tặng hoa', refused);
    const { inventory } = session.team;
    if (inventory.count(bouquet.item)) inventory.take(bouquet.item, 1);
    else if (!session.team.pay({ gold: bouquet.price })) return session.notify('Tặng hoa', `Bó này giá ${bouquet.price} nguyên bảo hoặc phiếu.`);
    session.features.use(used);
    session.metrics.add(METRIC.sent, num);
    this.#save({ sentLog: [{ name, count: num }, ...this.state.sentLog].slice(0, LOG_MAX) });
    const { prize } = bouquet;
    session.reward(prize.reward, prize.items);
    session.send(awardHint(prize.reward, prize.items, session.game.itemMsg));
    this.#deliver(name, num);
    this.board.forget();
    return this.update();
  }

  #deliver(name, count) {
    const { game, character } = this.session;
    if (game.arenaBots.rankOfName(name)) {
      this.board.botGot(name, count);
      if (this.random() < REPLY_CHANCE) this.session.later(() => this.receive(name, Math.max(1, Math.round(count * between([0.3, 1], this.random)))), between(REPLY_MS, this.random));
      return;
    }
    const reader = game.players().find((s) => s.character.name === name);
    if (reader) return void reader.flowers.receive(character.name, count);
    const other = characterModel.listActive().find((c) => c.name === name);
    if (!other) return;
    const features = new Features(other.id);
    new Metrics({ features }, { now: this.now }).add(METRIC.got, count);
    const state = features.get(FEATURE, { sentLog: [], gotLog: [], claimed: 0 });
    featureModel.save(other.id, FEATURE, { ...state, gotLog: [{ name: character.name, count }, ...state.gotLog].slice(0, LOG_MAX) });
  }

  /** Có người gửi hoa cho mình. */
  receive(name, count) {
    this.session.metrics.add(METRIC.got, count);
    this.#save({ gotLog: [{ name, count }, ...this.state.gotLog].slice(0, LOG_MAX) });
    this.board.forget();
    this.session.notify('Bảng hoa', `${name} vừa gửi tặng bạn ${count} bông hoa.`);
  }

  // ---- Quà cuối tuần ----

  #prizes() {
    const week = weekStart(this.now());
    if (this.state.claimed === week) return [];
    this.lastWeek = this.lastWeek?.week === week ? this.lastWeek : { week, places: ['sent', 'got'].map((kind) => this.board.lastPlace(kind, this.session.character.id)) };
    return this.lastWeek.places.map((place) => (place ? this.#things(this.#rules.ranks[place - 1]) : null));
  }
  get mail() { return this.#prizes().map(Boolean); }

  claim() {
    const items = this.#prizes().filter(Boolean).flatMap((p) => p.items);
    if (!items.length || !this.session.mailbox.hasRoom(items.length)) return;
    this.#save({ claimed: weekStart(this.now()) });
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
    this.session.mailbox.send();
  }
}
