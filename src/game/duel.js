import { Battle, ENEMY_BATTLE_ID } from './battle/battle.js';
import { encodeArtAck, encodeSkillAck, encodeStart, encodeTurn } from './battle/encode.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { award, warning } from './messages.js';

const TITLE = 'Khiêu chiến';
const OPEN_LEVEL = 20; // client hiện dòng Đấu tập từ cấp này
const ANSWER_MS = 30_000; // client tự đóng hộp mời sau chừng này
const BOT_ANSWER_MS = 2000;
const SLOWEST_MS = 15_000; // một bên treo máy hay mạng chậm thì bên kia không phải đợi quá lâu
/** Mã câu cảnh báo trong bảng của game. */
const [NOT_HERE, BUSY, REFUSED] = [664, 665, 667];
const STATUS = { ASKING: 1, ASKED: 2, CLOSE: 3 };

const invitation = (status, name = '') => [S2C.DUEL_STATUS, new BinaryWriter().int(status).str(name).end()];
const playerOf = ({ character: { id, name, level }, look, team }) => ({ guid: id, name, level, appr: look, boosts: team.boosts.list() });

/** Trận đấu tập giữa hai người chơi. Mỗi bên bấm kỹ năng của đội mình; server tính lượt kế tiếp khi cả hai client đã diễn xong lượt trước. */
export class Duel {
  constructor(red, blue) {
    this.sides = { red, blue };
    this.ready = new Set();
    const rivals = blue.team.battleSpecs({ pvp: true }).map((spec) => ({ ...spec, battleId: ENEMY_BATTLE_ID + spec.battleId }));
    this.battle = new Battle({ red: red.team.battleSpecs({ pvp: true }), blue: rivals, arts: red.team.battleArts(), rivalArts: blue.team.battleArts(), data: red.game.data });
    const start = encodeStart(this.battle, { player: playerOf(red), rival: playerOf(blue), background: red.place.map.background });
    for (const session of this.#players) {
      Object.assign(session, { battle: this.battle, duel: this });
      session.send([S2C.BATTLE_DATA, start]);
    }
  }

  get #players() { return Object.values(this.sides).filter(Boolean); }
  #sideOf = (session) => (this.sides.red === session ? 'red' : 'blue');
  #other = (session) => this.sides[this.sides.red === session ? 'blue' : 'red'];
  #tell(packet) { for (const session of this.#players) session.send([S2C.BATTLE_DATA, packet]); }

  /** Client đợi đối thủ nạp hình xong mới bắt đầu, và đợi lại sau mỗi lần đổi người. */
  loaded(session) {
    const other = this.#other(session);
    const done = (guid) => [S2C.BATTLE_PRELOADED, new BinaryWriter().str(guid).end()];
    if (other) other.send(done(session.character.id));
    else session.send(done('')); // đối thủ đã thoát
  }

  next(session) {
    this.ready.add(session);
    if (this.#players.every((s) => this.ready.has(s))) return this.#turn();
    this.timer ??= setTimeout(() => this.#turn(), SLOWEST_MS).unref();
    return undefined;
  }

  #turn() {
    clearTimeout(this.timer);
    this.timer = null;
    this.ready.clear();
    const { battle } = this;
    if (battle.result !== null) return;
    const side = battle.redActs ? 'red' : 'blue';
    const attacker = battle[side];
    const packet = encodeTurn(battle, battle.nextTurn(), attacker, battle.controls[side].auto);
    if (battle.result !== null) for (const session of this.#players) session.send(award({}, [], session.game.itemMsg)); // không có phần thưởng thì client kẹt ở màn hình K.O.
    this.#tell(packet);
    if (battle.result !== null) this.#end();
  }

  #end() {
    clearTimeout(this.timer);
    for (const session of this.#players) Object.assign(session, { battle: null, duel: null });
  }

  /** Bấm được thì cả hai bên cùng thấy tên chiêu hiện lên. */
  useSkill(session, { idx, powerup }) {
    const side = this.#sideOf(session);
    const skill = this.battle.queueSkill(idx, powerup, side);
    const packet = encodeSkillAck(skill, side === 'red');
    if (skill) this.#tell(packet);
    else session.send([S2C.BATTLE_DATA, packet]);
  }

  useArt(session, { idx }) {
    const side = this.#sideOf(session);
    const art = this.battle.queueArt(idx, side);
    const packet = encodeArtAck(art, side === 'red');
    if (art) this.#tell(packet);
    else session.send([S2C.BATTLE_DATA, packet]);
  }

  setAuto(session, enable) { this.battle.controls[this.#sideOf(session)].auto = Boolean(enable); }

  /** Một người bỏ trận hay thoát game: máy đánh nốt phần của họ. */
  leave(session) {
    const side = this.#sideOf(session);
    this.battle.controls[side].auto = true;
    this.sides[side] = null;
    Object.assign(session, { battle: null, duel: null });
    const [other] = this.#players;
    if (!other) return this.#end();
    other.send([S2C.BATTLE_PRELOADED, new BinaryWriter().str('').end()]);
    if (this.ready.has(other)) this.#turn();
    return undefined;
  }
}

/** Lời mời đấu tập của một người chơi, gửi tới người đang đứng cùng nơi. Bot thì luôn nhận lời. */
export class DuelDesk {
  constructor(session) {
    Object.assign(this, { session, asked: null, asking: null, timer: null });
  }

  #refuse = (why) => this.session.notify(TITLE, why);
  /** Trả về lý do nếu lúc này không đấu được. */
  #busy = ({ battle, duels, leafWar, story }) => Boolean(battle || duels?.asked || duels?.asking || leafWar?.watching || story?.drama);

  request({ cancelOrApply, sceneid }) {
    if (cancelOrApply !== 1) return this.#close();
    const { session } = this;
    const found = session.game.crowd.find(session, sceneid);
    if (session.character.level < OPEN_LEVEL) return this.#refuse(`Đấu tập mở từ cấp ${OPEN_LEVEL}.`);
    if (this.#busy(session)) return undefined;
    if (!found) return void session.send(warning(NOT_HERE));
    if (found.session && this.#busy(found.session)) return void session.send(warning(BUSY));
    const name = found.bot?.name ?? found.session.character.name;
    this.asking = found;
    session.send(invitation(STATUS.ASKING, name));
    if (found.bot) this.timer = setTimeout(() => this.#fightBot(found.bot), BOT_ANSWER_MS).unref();
    else {
      found.session.duels.asked = session;
      found.session.send(invitation(STATUS.ASKED, session.character.name));
      this.timer = setTimeout(() => this.#close(), ANSWER_MS).unref();
    }
    return undefined;
  }

  /** Đóng lời mời mình đã gửi, ở cả hai bên. */
  #close() {
    clearTimeout(this.timer);
    const rival = this.asking?.session;
    if (rival?.duels?.asked === this.session) {
      rival.duels.asked = null;
      rival.send(invitation(STATUS.CLOSE));
    }
    if (this.asking) this.session.send(invitation(STATUS.CLOSE));
    this.asking = null;
  }

  answer({ refuseOrStart }) {
    const { session, asked: rival } = this;
    if (!rival) return;
    this.asked = null;
    rival.duels.#close();
    if (refuseOrStart !== 1) rival.send(warning(REFUSED));
    else if (!this.#busy(session) && !this.#busy(rival)) new Duel(rival, session);
  }

  #fightBot({ rank, name }) {
    const { session } = this;
    this.#close();
    if (session.disposed || this.#busy(session)) return;
    const done = (result) => () => session.notifyLater(TITLE, `Bạn ${result} ${name}.`);
    session.fight({
      foes: session.game.arenaBots.fighters(rank).map((data) => ({ data, ready: true })), background: session.place.map.background,
      pvp: true, free: true, spoils: () => ({ reward: {}, items: [] }), won: done('đã thắng'), lost: done('chưa thắng được'),
    });
  }

  stop() {
    this.#close();
    if (this.asked) this.answer({ refuseOrStart: 0 });
  }
}
