import * as characterModel from '../models/character.model.js';
import * as featureModel from '../models/feature.model.js';
import { twoDigits } from './calendar.js';
import { S2C } from './commands.js';
import { sessionFor } from './roster.js';

const FEATURE = 'friends';
const MOST = 100;
const INBOX_MOST = 50;
const MESSAGE_MOST = 4000; // client gửi cả định dạng chữ và hình trong lời nhắn
const TALK_MS = 1000;
const CHANNEL = { PRIVATE: 0, WORLD: 1, ECHO: 5, GUILD: 6, HORN: 7 };
const INBOX_WAIT_MS = 6000; // đợi giao diện của client dựng xong
export const HORN = 119_737;
const EMPTY = { friends: [], blacks: [], inbox: [] };

const clock = (time) => { const d = new Date(time); return `${d.getFullYear()}-${twoDigits(d.getMonth() + 1)}-${twoDigits(d.getDate())} ${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}:${twoDigits(d.getSeconds())}`; };

/** Danh sách bạn, danh sách chặn, nhắn tin riêng và các kênh chat. Kết bạn được với cả tài khoản bot. */
export class Friends {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, talkedAt: 0 });
    this.state = { ...EMPTY, ...session.features.get(FEATURE, {}) };
  }

  #save() { this.session.features.set(FEATURE, this.state); }
  #player = (name) => characterModel.listActive().find((c) => c.name === name);
  #playing = (name) => this.session.game.players().find((s) => s.character.name === name);
  has = (name) => this.state.friends.includes(name);
  get names() { return this.state.friends; }

  /** Người này trong mắt mình, null nếu không có ai tên như vậy. */
  person(name) {
    const { arenaBots, data } = this.session.game;
    const rank = arenaBots.rankOfName(name);
    if (rank) {
      const bot = arenaBots.get(rank);
      return { playername: name, level: bot.level, sex: bot.sex, online: true, appr: bot.appr, leftescortguardnum: this.session.escort?.guardsLeft(name) ?? 0, otherfriend: true };
    }
    const character = this.#player(name);
    if (!character) return null;
    const { transform, features } = sessionFor(this.session.game, character);
    const hero = data.ninjas.get(character.heroId);
    return {
      playername: name, level: character.level, sex: character.sex, online: Boolean(this.#playing(name)), appr: transform.form?.appr ?? hero.appr, leftescortguardnum: Math.max(0, this.session.escort?.guardsLeft(name) ?? 0),
      otherfriend: features.get(FEATURE, EMPTY).friends.includes(this.session.character.name),
    };
  }

  #people = (names) => names.map(this.person, this).filter(Boolean);

  start() {
    this.send();
    this.#tellStatus();
    this.session.later(() => this.readInbox(), INBOX_WAIT_MS);
  }
  stop() { this.#tellStatus(); }

  send() { this.session.send([S2C.FRIENDS, { friends: this.#people(this.state.friends), blacks: this.#people(this.state.blacks) }]); }

  /** Báo cho những người coi mình là bạn rằng mình vừa vào hay vừa thoát. */
  #tellStatus() {
    const { name } = this.session.character;
    for (const other of this.session.game.players()) if (other !== this.session && other.friends?.has(name)) other.send([S2C.FRIEND_STATUS, { player: other.friends.person(name) }]);
  }

  add({ name }) {
    const refused = this.#cannotList(name, this.state.friends);
    if (refused) return this.session.notify('Kết bạn', refused);
    this.state.friends.push(name);
    if (this.state.blacks.includes(name)) this.unblock({ name });
    this.#save();
    return this.session.send([S2C.FRIEND_ADDED, { player: this.person(name) }]);
  }

  #cannotList(name, list) {
    if (name === this.session.character.name) return 'Đây là tên của chính bạn.';
    if (typeof name !== 'string' || !this.person(name)) return 'Không có người chơi nào tên như vậy.';
    if (list.includes(name)) return 'Người này đã có trong danh sách.';
    return list.length >= MOST ? `Danh sách chỉ chứa được ${MOST} người.` : null;
  }

  remove({ name }) {
    if (!this.has(name)) return;
    this.state.friends = this.state.friends.filter((n) => n !== name);
    this.#save();
    this.session.send([S2C.FRIEND_REMOVED, { name }]);
  }

  block({ name }) {
    const refused = this.#cannotList(name, this.state.blacks);
    if (refused) return this.session.notify('Danh sách chặn', refused);
    this.remove({ name });
    this.state.blacks.push(name);
    this.#save();
    return this.session.send([S2C.BLOCKED, { player: this.person(name) }]);
  }

  unblock({ name }) {
    if (!this.state.blacks.includes(name)) return;
    this.state.blacks = this.state.blacks.filter((n) => n !== name);
    this.#save();
    this.session.send([S2C.UNBLOCKED, { name }]);
  }

  // ---- Chat ----

  #letter(type, text) {
    const { character, transform, game } = this.session;
    return { t: type, f: character.name, s: character.sex, m: text, o: true, appr: transform.form?.appr ?? game.data.ninjas.get(character.heroId).appr, level: character.level, time: clock(this.now()) };
  }

  talk({ t: type, to, m: text }) {
    if (typeof text !== 'string' || !text || text.length > MESSAGE_MOST || this.now() - this.talkedAt < TALK_MS) return;
    this.talkedAt = this.now();
    const letter = this.#letter(type, text);
    const { game, guild, team, character } = this.session;
    if (type === CHANNEL.PRIVATE) return this.#whisper(to, letter);
    if (type === CHANNEL.HORN) {
      if (!team.inventory.count(HORN)) return;
      team.inventory.take(HORN, 1);
    } else if (type !== CHANNEL.WORLD && type !== CHANNEL.GUILD) return;
    const mine = type === CHANNEL.GUILD ? guild.mine : null;
    if (type === CHANNEL.GUILD && !mine) return void this.session.notify('Bang hội', 'Bạn chưa có bang.');
    const readers = mine ? game.guilds.online(mine) : game.players();
    for (const reader of readers) if (!reader.friends?.state.blacks.includes(character.name)) reader.send([S2C.CHAT, letter]);
  }

  /** Người nhận không ở trong game thì lời nhắn nằm chờ. */
  #whisper(to, letter) {
    const { character } = this.session;
    const reader = this.#playing(to);
    this.session.send([S2C.CHAT, { ...letter, t: CHANNEL.ECHO, f: to }]); // khung chat của mình chỉ hiện câu vừa gõ khi server báo lại
    if (reader) {
      if (!reader.friends.state.blacks.includes(character.name)) reader.send([S2C.CHAT, letter]);
      return;
    }
    const other = this.#player(to);
    if (!other) return;
    const state = { ...EMPTY, ...featureModel.list(other.id).get(FEATURE) };
    if (state.blacks.includes(character.name)) return;
    featureModel.save(other.id, FEATURE, { ...state, inbox: [...state.inbox, letter].slice(-INBOX_MOST) });
  }

  /** Lời nhắn nhận được lúc vắng mặt, xem xong thì xóa. */
  readInbox() {
    const { inbox } = this.state;
    if (!inbox.length) return;
    this.session.send([S2C.INBOX, { msglist: inbox }]);
    this.state.inbox = [];
    this.#save();
  }
}
