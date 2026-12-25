import { randomInt } from 'node:crypto';
import * as characterModel from '../../models/character.model.js';
import * as worldModel from '../../models/world.model.js';
import { BOT_COUNT } from '../data/arena.js';
import { BOT_DAILY_EXP, HONOR_TOP, NOTICES, TOP_LEVEL, VICES, expNeed, memberCap } from '../data/guilds.js';
import { GUILDS } from '../data/ranking.js';
import { midnight, weekStart } from '../metrics.js';
import { sessionFor } from '../roster.js';

const STORE = 'guilds';
export const POST = { MEMBER: 0, MASTER: 1, VICE: 2 };
const DAY = 86_400_000;
const APPLICANTS = 8; // số bot xin vào một bang của người chơi mỗi ngày
const MISSED_DAYS = 30;
const BOT_KEY = /^bot-(\d+)$/;
const botKey = (rank) => `bot-${rank}`;
export const rankOfKey = (key) => Number(BOT_KEY.exec(key)?.[1] ?? 0);
const homeOf = (rank) => (rank * 7 + Math.floor(rank / GUILDS.length)) % GUILDS.length;

/**
 * Mọi bang hội của server: hai mươi bang của tài khoản bot và các bang do người chơi lập. Trạng thái nằm trong database, đọc lại mỗi lần dùng.
 * guild: { id, name, notice, level, exp, members: { khóa: { tribute, at } }, posts: { khóa: chức vụ }, applies: [khóa] }. Khóa của bot là "bot-<hạng>", của người chơi là mã nhân vật.
 */
export class Guilds {
  constructor(game) {
    this.game = game;
  }

  now = () => this.game.clock();

  // ---- Đọc và lưu ----

  #seed() {
    const guilds = GUILDS.map((name, i) => ({ id: `guild-${i + 1}`, name, notice: NOTICES[i % NOTICES.length], level: 1, exp: 0, members: {}, posts: {}, applies: [] }));
    for (let rank = 1; rank <= BOT_COUNT; rank += 1) guilds[homeOf(rank)].members[botKey(rank)] = { tribute: Math.round((BOT_COUNT - rank) * 12 + 200), at: 0 };
    for (const guild of guilds) {
      const [first, ...rest] = Object.keys(guild.members);
      guild.posts = { [first]: POST.MASTER, ...Object.fromEntries(rest.slice(0, VICES).map((key) => [key, POST.VICE])) };
      guild.level = Math.max(1, 6 - Math.floor(rankOfKey(first) / 4));
    }
    return { serial: guilds.length, day: midnight(this.now()), guilds };
  }

  #read() {
    const state = worldModel.get(STORE) ?? this.#seed();
    const today = midnight(this.now());
    if (state.day < today) {
      const days = Math.min(MISSED_DAYS, Math.round((today - state.day) / DAY));
      state.day = today;
      for (const guild of state.guilds) {
        const bots = Object.entries(guild.members).filter(([key]) => rankOfKey(key));
        for (const [, member] of bots) member.tribute += BOT_DAILY_EXP * 5 * days;
        this.#grow(guild, bots.length * BOT_DAILY_EXP * days);
        if (!rankOfKey(this.masterOf(guild))) this.#invite(state, guild);
      }
      this.#write(state);
    }
    return state;
  }

  #write = (state) => worldModel.save(STORE, state);

  /** Sửa một bang rồi lưu. work trả về false thì không lưu. */
  #change(id, work) {
    const state = this.#read();
    const guild = state.guilds.find((g) => g.id === id);
    if (!guild || work(guild, state) === false) return null;
    this.#write(state);
    return guild;
  }

  // ---- Tra cứu ----

  masterOf = (guild) => Object.keys(guild.posts).find((key) => guild.posts[key] === POST.MASTER);
  postOf = (guild, key) => guild.posts[key] ?? POST.MEMBER;
  get = (id) => this.#read().guilds.find((g) => g.id === id) ?? null;
  of = (key) => this.#read().guilds.find((g) => g.members[key]) ?? null;
  isFull = (guild) => Object.keys(guild.members).length >= memberCap(guild.level);

  /** Người chơi trong bang đang ở trong game. */
  online = (guild) => this.game.players().filter((s) => guild.members[s.character.id]);

  #power = (key) => {
    const rank = rankOfKey(key);
    if (rank) return this.game.ranking.powerOfBot(rank);
    const character = characterModel.findById(key);
    return character ? sessionFor(this.game, character).team.score : 0;
  };

  /** Mọi bang, mạnh nhất đứng trước. */
  table() {
    return this.#read().guilds.map((guild) => ({ guild, power: Math.round(Object.keys(guild.members).reduce((sum, key) => sum + this.#power(key), 0)) }))
      .sort((a, b) => b.power - a.power).map((row, i) => ({ ...row, place: i + 1 }));
  }

  nameOf(key) {
    const rank = rankOfKey(key);
    return rank ? this.game.arenaBots.nameOf(rank) : characterModel.findById(key)?.name ?? '';
  }

  /** Hồ sơ ngắn của một thành viên hay người xin vào. */
  person(key) {
    const rank = rankOfKey(key);
    if (rank) {
      const { name, level, appr, score } = this.game.arenaBots.get(rank);
      return { key, name, level, appr, place: rank, score: Math.round(score), online: true, away: 0 };
    }
    const character = characterModel.findById(key);
    if (!character) return null;
    const playing = this.game.players().some((s) => s.character.id === key);
    const { team, transform, features } = sessionFor(this.game, character);
    const hero = this.game.data.ninjas.get(character.heroId);
    return { key, name: character.name, level: character.level, appr: transform.form?.appr ?? hero.appr, place: 0, score: Math.round(team.score), online: playing, away: playing ? 0 : Math.max(0, Math.floor((this.now() - (features.get('guild', {}).seen ?? 0)) / 1000)) };
  }

  // ---- Lập bang, vào bang ----

  create(name, key) {
    const state = this.#read();
    if (state.guilds.some((g) => g.name.toLowerCase() === name.toLowerCase())) return null;
    state.serial += 1;
    const guild = { id: `guild-${state.serial}`, name, notice: '', level: 1, exp: 0, members: { [key]: { tribute: 0, at: this.now() } }, posts: { [key]: POST.MASTER }, applies: [] };
    state.guilds.push(guild);
    for (const other of state.guilds) other.applies = other.applies.filter((k) => k !== key);
    this.#invite(state, guild);
    this.#write(state);
    return guild;
  }

  /** Vài bot xin vào bang của người chơi, chọn trong nửa dưới của bảng đấu trường và không giữ chức ở bang cũ. */
  #invite(state, guild) {
    const taken = new Set(state.guilds.flatMap((g) => [...Object.keys(g.posts), ...g.applies]));
    for (let tries = 0; tries < 60 && guild.applies.length < APPLICANTS; tries += 1) {
      const key = botKey(randomInt(100, BOT_COUNT + 1));
      if (guild.members[key] || taken.has(key)) continue;
      taken.add(key);
      guild.applies.push(key);
    }
  }

  appliesOf = (key) => this.#read().guilds.filter((g) => g.applies.includes(key)).map((g) => g.id);
  apply = (id, key) => this.#change(id, (guild) => !guild.applies.includes(key) && guild.applies.push(key) > 0);
  withdraw = (id, key) => this.#change(id, (guild) => {
    const at = guild.applies.indexOf(key);
    if (at < 0) return false;
    guild.applies.splice(at, 1);
    return true;
  });

  /** Nhận người đã xin vào. Bot thì bỏ bang cũ. */
  accept = (id, key) => this.#change(id, (guild, state) => {
    if (!guild.applies.includes(key) || this.isFull(guild)) return false;
    const old = state.guilds.find((g) => g.members[key]);
    if (old && !rankOfKey(key)) return false;
    if (old) delete old.members[key];
    for (const other of state.guilds) other.applies = other.applies.filter((k) => k !== key);
    guild.members[key] = { tribute: 0, at: this.now() };
    return true;
  });

  // ---- Quản lý ----

  setNotice = (id, notice) => this.#change(id, (guild) => { guild.notice = notice; });
  /** Đặt chức cho một thành viên. Nhường chức bang chủ thì người cũ thành thành viên. */
  setPost = (id, key, post) => this.#change(id, (guild) => {
    if (!guild.members[key]) return false;
    if (post === POST.VICE && Object.values(guild.posts).filter((p) => p === POST.VICE).length >= VICES) return false;
    if (post === POST.MASTER) delete guild.posts[this.masterOf(guild)];
    if (post === POST.MEMBER) delete guild.posts[key];
    else guild.posts[key] = post;
    return true;
  });

  /** Một người rời bang. Người cuối cùng đi thì bang giải tán. */
  leave = (id, key) => this.#change(id, (guild, state) => {
    if (!guild.members[key]) return false;
    delete guild.members[key];
    delete guild.posts[key];
    if (!Object.keys(guild.members).length) state.guilds = state.guilds.filter((g) => g !== guild);
    return true;
  });

  #grow(guild, exp) {
    guild.exp += exp;
    while (guild.level < TOP_LEVEL && guild.exp >= expNeed(guild.level)) {
      guild.exp -= expNeed(guild.level);
      guild.level += 1;
    }
  }

  /** Góp kinh nghiệm cho bang; tribute là cống hiến ghi vào sổ của người góp. */
  contribute = (id, key, { exp = 0, tribute = 0 }) => this.#change(id, (guild) => {
    this.#grow(guild, exp);
    if (guild.members[key]) guild.members[key].tribute += tribute;
  });

  // ---- Danh dự ----

  /** Điểm danh dự của một tuần. days: số ngày đã so tài. Mỗi ngày sức các bang xê dịch chút ít nên hạng thay đổi. */
  honor(week, days) {
    const rows = this.table();
    const points = new Map(rows.map((r) => [r.guild.id, 0]));
    for (let day = 0; day < days; day += 1) {
      const luck = (i) => 0.75 + (((i * 7919 + (week / DAY + day) * 104_729) % 1000) / 1000) * 0.5;
      [...rows].map((r, i) => ({ id: r.guild.id, power: r.power * luck(i) })).sort((a, b) => b.power - a.power).slice(0, HONOR_TOP)
        .forEach(({ id }, i) => points.set(id, points.get(id) + HONOR_TOP - i));
    }
    return rows.map((r) => ({ guild: r.guild, honor: points.get(r.guild.id) })).filter((r) => r.honor > 0).sort((a, b) => b.honor - a.honor).map((r, i) => ({ ...r, place: i + 1 }));
  }

  /** Bảng danh dự tuần này, tính tới hôm nay. */
  honorNow() {
    const week = weekStart(this.now());
    return this.honor(week, 1 + Math.round((midnight(this.now()) - week) / DAY));
  }
  honorLastWeek = () => this.honor(midnight(weekStart(this.now()), -7), 7);
}
