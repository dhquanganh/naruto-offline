import { midnight, twoDigits } from './calendar.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { RED_WIN } from './battle/battle.js';
import { LEAF_WAR, POWER_UP } from './data/leaf-war.js';
import { fightRefused, writeAward } from './messages.js';
import { thingsOf } from './rewards.js';
import { characterOf, editAway, playing, rivalOf, teamOf } from './rivals.js';

const FEATURE = 'leafWar';
const FULL = 10_000;
const MEET_PLAYER = 0.35; // khả năng gặp người thật khi phe kia có người ngang tầm
const LEVELS_APART = 20;
const BACKGROUND = '1001';
const MINUTE = 60_000;
const STAGE = { WAITING: 0, FIGHTING: 1 };
const NO_ITEMS = { writeItem: () => {} };
const pickOne = (list, random) => list[Math.floor(random() * list.length)];

// ---- Gói tin ----

const writePerson = (w, p) => w.str(p.guid).str(p.name).ints(p.school, p.sex, p.level, p.stage);
/** Một phe, chia theo mức cấp. */
const writeCamp = (w, people) => w.list([...LEAF_WAR.bands.entries()], (_, [i, [from, to]]) => {
  const own = people.filter((p) => p.level >= from && p.level <= to);
  w.ints(i + 1, from, to).list(own, writePerson);
});
const campsPacket = (ours, theirs, seconds) => [S2C.LEAF_WAR, writeCamp(writeCamp(new BinaryWriter(), ours), theirs).int(seconds).end()];
const selfPacket = (s) => [S2C.LEAF_WAR_SELF, writeAward(new BinaryWriter().ints(s.best, s.streak, s.won, s.lost, s.power).bool(false), s.earned, [], NO_ITEMS.writeItem).end()];
const topPacket = (top) => [S2C.LEAF_WAR_TOP, new BinaryWriter().list(top, (w, p) => w.str(p.name).ints(p.school, p.sex, p.level, p.appr, p.best)).end()];
/** result: 0 phe mình thắng, 1 phe kia thắng, 2 và 3 là vừa chặn đứng một chuỗi thắng. */
const reportPacket = ({ ours, theirs, result, streak, reward }) => [S2C.LEAF_WAR_REPORT, writeAward(new BinaryWriter().str(ours).str(theirs).ints(result, streak), reward, [], NO_ITEMS.writeItem).end()];

/** Thưởng một trận. rules: LEAF_WAR_PRIZES hoặc bản đã sửa ở trang quản lý. */
const fightPrize = ({ silver, fame, perStreak, lost }, level, streak, won) => {
  const rate = won ? 1 + perStreak * Math.min(POWER_UP.streakMost, streak - 1) : lost;
  return { silver: Math.round(silver * level * rate), fame: Math.round(fame * level * rate) };
};

/** Chiến trường chung của cả server trong một lượt: các bot của hai phe và thành tích của mọi người. */
export class LeafWar {
  constructor(game, { random = Math.random } = {}) {
    Object.assign(this, { game, random, round: null });
    this.windows = game.data.timetable.filter((w) => LEAF_WAR.name.test(w.name));
  }

  now = () => this.game.clock();

  /** Lượt đang mở: { key, until }, null nếu chưa tới giờ. */
  window() {
    const now = new Date(this.now());
    const minutes = now.getHours() * 60 + now.getMinutes();
    const open = this.windows.find((w) => minutes >= w.from && minutes < w.to);
    if (!open) return null;
    const start = midnight(now);
    return { key: `${start + open.from * MINUTE}`, from: start + open.from * MINUTE, until: start + open.to * MINUTE };
  }

  /** Bao nhiêu mili giây nữa thì mở lượt kế tiếp. */
  untilNext() {
    const now = this.now();
    const starts = [0, 1].flatMap((day) => this.windows.map((w) => midnight(now, day) + w.from * MINUTE)).filter((t) => t > now);
    return starts.length ? Math.min(...starts) - now : null;
  }

  /** Chiến trường của lượt đang mở, dựng khi có người vào đầu tiên. */
  field() {
    const open = this.window();
    if (!open) return null;
    if (this.round?.key === open.key) return this.round;
    const [first, last] = LEAF_WAR.botRanks;
    const { arenaBots } = this.game;
    const gap = Math.floor((last - first) / LEAF_WAR.bots);
    const passed = (this.now() - open.from) / (open.until - open.from);
    this.round = {
      ...open, players: new Map(),
      bots: Array.from({ length: LEAF_WAR.bots }, (_, i) => {
        const rank = first + i * gap + Math.floor(this.random() * gap);
        const { guid, name, hero, sex, level, appr } = arenaBots.get(rank);
        const best = Math.floor(this.random() * 6 * passed);
        return { rank, guid, name, school: hero.school, sex, level, appr, camp: i % 2, stage: STAGE.WAITING, streak: 0, best };
      }),
    };
    return this.round;
  }

  people = (field) => [...field.bots, ...field.players.values()];
  top = (field) => this.people(field).filter((p) => p.best > 0).sort((a, b) => b.best - a.best).slice(0, 3);

  /** Vào phe đang ít người thật hơn. */
  join(session) {
    const field = this.field();
    if (!field) return null;
    const { character, look, hero } = session;
    if (!field.players.has(character.id)) {
      const reds = [...field.players.values()].filter((p) => p.camp === 0).length;
      field.players.set(character.id, { guid: character.id, name: character.name, school: hero.school, sex: character.sex, level: character.level, appr: look, camp: Number(reds * 2 > field.players.size), stage: STAGE.WAITING, streak: 0, best: 0 });
    }
    return field.players.get(character.id);
  }

  /** Đối thủ ở phe kia, cấp gần nhất trong số đang rảnh. */
  rivalOf(field, person) {
    const players = [...field.players.values()].filter((p) => p.camp !== person.camp && Math.abs(p.level - person.level) <= LEVELS_APART && characterOf(p.guid));
    if (players.length && this.random() < MEET_PLAYER) return pickOne(players, this.random);
    const near = field.bots.filter((b) => b.camp !== person.camp).sort((a, b) => Math.abs(a.level - person.level) - Math.abs(b.level - person.level));
    return pickOne(near.slice(0, 5), this.random);
  }

  /** Ghi kết quả một trận. Trả về { streak, ended } của người thắng: chuỗi thắng, và có phải vừa chặn một chuỗi không. */
  settle(winner, loser) {
    const ended = loser.streak >= LEAF_WAR.streakShown;
    const broken = loser.streak;
    winner.streak += 1;
    winner.best = Math.max(winner.best, winner.streak);
    loser.streak = 0;
    return { streak: ended ? broken : winner.streak, ended };
  }

  /** Hai bot đánh nhau, để chiến trường không đứng yên. */
  botFight(field) {
    const [a, b] = [0, 1].map((camp) => pickOne(field.bots.filter((bot) => bot.camp === camp), this.random));
    const [winner, loser] = this.random() < 0.5 + (b.rank - a.rank) / 1200 ? [a, b] : [b, a];
    return { winner, loser, ...this.settle(winner, loser) };
  }
}

/** Phần của một người chơi trong Đại chiến Làng Lá. */
export class LeafWarDesk {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, war: session.game.leafWar, watching: false });
  }

  get #rules() { return this.session.game.settings.get('leafWar'); }

  /** Thành tích và máu đội trong lượt này. */
  #state(field) {
    const state = this.session.features.get(FEATURE, {});
    return state.key === field.key ? state : { key: field.key, hp: {}, best: 0, streak: 0, won: 0, lost: 0, power: 0, earned: { silver: 0, fame: 0 }, paid: false };
  }
  #save(state) { this.session.features.set(FEATURE, state); }

  /** Báo giờ mở, và trao quà cho lượt vừa kết thúc. */
  start() {
    this.#payTop();
    const open = this.war.window();
    this.session.send([S2C.LEAF_WAR_STATUS, new BinaryWriter().bool(Boolean(open)).end()]);
    if (this.session.character.level >= this.#rules.level && open) this.session.notify('Đại chiến Làng Lá', 'Chiến trường đang mở. Gặp Ibiki Morino trong làng để vào.');
    const wait = open ? open.until - this.now() : this.war.untilNext();
    if (wait !== null) this.session.later(() => this.start(), Math.min(wait + 500, 2 ** 31 - 1));
  }

  /** Hội thoại của Ibiki trong làng. */
  talk() {
    if (this.session.character.level < this.#rules.level) return { tell: `Đại chiến Làng Lá dành cho nhẫn giả từ cấp ${this.#rules.level}.`, options: [] };
    if (!this.war.window()) {
      const hours = this.war.windows.map(({ from, to }) => [from, to].map((m) => `${Math.floor(m / 60)}:${twoDigits(m % 60)}`).join('-')).join(', ');
      return { tell: `Chiến trường chưa mở. Mỗi ngày có các lượt: ${hours}.`, options: [] };
    }
    this.session.send([S2C.OPEN_UI, { ui: LEAF_WAR.ui, param: 0 }]);
    return undefined;
  }

  // ---- Xem chiến trường ----

  open() {
    const field = this.war.field();
    if (!field || this.session.character.level < this.#rules.level) return void this.session.notify('Đại chiến Làng Lá', 'Chiến trường chưa mở, hoặc bạn chưa đủ cấp.');
    const isNew = !field.players.has(this.session.character.id);
    this.me = this.war.join(this.session);
    const { streak, best } = this.#state(field);
    if (isNew) Object.assign(this.me, { streak, best }); // server vừa khởi động lại giữa lượt
    this.#show(field);
    if (!this.watching) this.#follow();
  }

  #show(field) {
    const people = this.war.people(field);
    this.session.send(campsPacket(people.filter((p) => p.camp === this.me.camp), people.filter((p) => p.camp !== this.me.camp), Math.max(0, Math.round((field.until - this.now()) / 1000))));
    this.session.send(selfPacket(this.#state(field)));
    this.session.send(topPacket(this.war.top(field)));
  }

  /** Lúc đang mở bảng thì tin chiến sự tới đều. */
  #follow() {
    this.watching = true;
    const step = () => {
      const field = this.war.field();
      if (!this.watching || !field) { this.watching = false; return; }
      const { winner, loser, streak, ended } = this.war.botFight(field);
      if (!this.session.battle) {
        this.#report({ winner, loser, streak, ended, reward: fightPrize(this.#rules, winner.level, streak, true) });
        this.session.send(topPacket(this.war.top(field)));
      }
      this.session.later(step, LEAF_WAR.botFightMs * (0.6 + this.random() * 0.8));
    };
    this.session.later(step, LEAF_WAR.botFightMs / 2);
  }

  #report({ winner, loser, streak, ended, reward }) {
    const mine = winner.camp === this.me.camp;
    this.session.send(reportPacket({ ours: (mine ? winner : loser).name, theirs: (mine ? loser : winner).name, result: Number(!mine) + (ended ? 2 : 0), streak, reward }));
  }

  leave() { this.watching = false; }

  // ---- Cổ vũ ----

  /** type: 0 bằng bí kỹ, có thể trượt; 1 bằng nguyên bảo, từ VIP 4. */
  powerUp({ type }) {
    const field = this.war.field();
    if (!field || !this.me) return;
    const state = this.#state(field);
    const { session } = this;
    const { cheerGold, cheerArcana, cheerChance } = this.#rules;
    if (state.power >= POWER_UP.most) return void session.notify('Cổ vũ', 'Đã cổ vũ tới mức cao nhất.');
    if (type === 1 ? session.wallet.vip.level < POWER_UP.vip || !session.team.pay({ gold: cheerGold }) : !session.team.pay({ arcana: cheerArcana })) return void session.notify('Cổ vũ', type === 1 ? `Cần VIP ${POWER_UP.vip} và ${cheerGold} nguyên bảo.` : `Cần ${cheerArcana} bí kỹ.`);
    if (type !== 1 && this.random() >= cheerChance) return void session.notify('Cổ vũ', 'Lần này chưa lĩnh hội được, thử lại nhé.');
    state.power += 1;
    this.#save(state);
    session.send(selfPacket(state));
  }

  // ---- Đánh ----

  #refuse(why) {
    this.session.notify('Đại chiến Làng Lá', why);
    this.session.send(fightRefused());
  }

  fight() {
    const { session, war } = this;
    const field = war.field();
    if (!field || !this.me || session.battle) return this.#refuse('Chiến trường đã đóng.');
    const state = this.#state(field);
    const rival = war.rivalOf(field, this.me);
    const person = rival.rank ? null : rivalOf(session.game, rival.guid);
    const hpOf = (id) => state.hp[id] ?? FULL;
    const bonus = { attack: POWER_UP.attack * state.power, special: POWER_UP.specialAttack * state.power };
    let prize = null;
    return session.fight({
      foes: person ? teamOf(person) : session.game.arenaBots.fighters(rival.rank).map((data) => ({ data, ready: true })),
      background: BACKGROUND,
      red: (spec) => hpOf(spec.battleId) > 0 && {
        ...spec, startHp: Math.max(1, Math.round((spec.hp * hpOf(spec.battleId)) / FULL)), attack: spec.attack.map((v) => v + bonus.attack), specialAttack: spec.specialAttack + bonus.special,
      },
      always: true,
      pvp: true,
      spoils: (battle) => {
        prize = fightPrize(this.#rules, session.character.level, this.me.streak + 1, battle.result === RED_WIN);
        return { reward: prize, items: [] };
      },
      won: (battle) => this.#after(field, state, rival, battle, true, () => prize),
      lost: (battle) => this.#after(field, state, rival, battle, false, () => prize),
    });
  }

  #after(field, state, rival, battle, won, prize) {
    const { me, war, session } = this;
    const result = won ? war.settle(me, rival) : war.settle(rival, me);
    // Thua thì được chữa lành để vào lại; thắng thì máu còn bao nhiêu giữ bấy nhiêu.
    state.hp = won ? Object.fromEntries(battle.teams.red.map((f) => [f.id, Math.floor((f.hp / f.maxHp) * FULL)])) : {};
    state[won ? 'won' : 'lost'] += 1;
    state.streak = me.streak;
    state.best = Math.max(state.best, me.best);
    me.best = state.best;
    if (won) session.game.herald.leafWarStreak(session.character.name, me.streak);
    const reward = prize();
    for (const key of ['silver', 'fame']) state.earned[key] += reward[key];
    this.#save(state);
    if (!rival.rank) this.#tellRival(field, rival, !won);
    session.sendProgress();
    this.#report({ winner: won ? me : rival, loser: won ? rival : me, ...result, reward });
    this.#show(field);
  }

  /** Người thật ở phe kia vừa bị mình gặp: thành tích của họ cũng đổi, dù họ có đang ở trong game hay không. */
  #tellRival(field, rival, won) {
    const change = (state) => (state.key !== field.key ? state : { ...state, streak: rival.streak, best: Math.max(state.best, rival.best), [won ? 'won' : 'lost']: state[won ? 'won' : 'lost'] + 1 });
    const other = playing(this.session.game, rival.guid);
    if (other) other.leafWar.met(field, change);
    else editAway(rival.guid, FEATURE, change);
  }

  met(field, change) {
    this.#save(change(this.#state(field)));
    if (this.watching && !this.session.battle) this.#show(field);
  }

  /** Lượt vừa tham gia đã kết thúc: ba người có chuỗi thắng dài nhất được thêm quà. */
  #payTop() {
    const { session, war } = this;
    const state = session.features.get(FEATURE, {});
    if (!state.key || state.paid || state.key === war.window()?.key) return;
    this.#save({ ...state, paid: true });
    const field = war.round?.key === state.key ? war.round : null;
    const place = field ? war.top(field).findIndex((p) => p.guid === session.character.id) : -1;
    const won = this.#rules.top[place];
    if (!won) return;
    const items = thingsOf(session.game, won.items);
    session.reward({}, items);
    session.notify('Đại chiến Làng Lá', `Bạn có chuỗi thắng dài thứ ${place + 1} trong lượt vừa rồi (${state.best} trận). Quà đã vào túi.`);
  }
}
