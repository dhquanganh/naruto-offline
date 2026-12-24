import * as User from '../models/user.model.js';
import * as characterService from '../services/character.service.js';
import { HttpError } from '../utils/http-error.js';
import { createCharacterSchema, parse } from '../utils/validators.js';
import { Battle, RED_WIN } from './battle/battle.js';
import { encodeResult, encodeSkillAck, encodeStart, encodeTurn } from './battle/encode.js';
import { C2S, S2C } from './commands.js';
import { cellCenter } from './data/maps.js';
import { START_MAP } from './data/world.js';
import { heroStats, monsterReward } from './formulas.js';
import * as msg from './messages.js';

const UI_CREATE_ROLE = 41;
// Nút chức năng được mở. Chỉ mở những bảng server đã phục vụ; danh sách rỗng làm client báo lỗi.
const UI_PACKET = 8;
const UI_ROLE = 9;
const OPENED_UIS = [UI_PACKET, UI_ROLE];
const RESPAWN_MS = 15_000;
const PLAYER_UID = 1;
const FIRST_MONSTER_UID = 1000;
const FIGHT_RANGE = 250; // px; client tự gửi yêu cầu đánh khi đứng sát quái

/** Một người chơi đang kết nối. Mỗi người có bản đồ và quái riêng, vì đây là bản chơi một mình. */
export class PlayerSession {
  #handlers = {
    [C2S.LOGIN]: this.#login,
    [C2S.SELECT_SEX]: this.#selectSex,
    [C2S.ENTER_GAME]: this.#enterGame,
    [C2S.CREATE_ROLE]: this.#createRole,
    [C2S.MOVE]: this.#move,
    [C2S.MOVE_END]: this.#move,
    [C2S.BATTLE_REQUEST]: this.#startBattle,
    [C2S.BATTLE_NEXT_ROUND]: this.#nextTurn,
    [C2S.BATTLE_USE_SKILL]: this.#useSkill,
    [C2S.BATTLE_AUTO]: this.#setAuto,
    [C2S.BATTLE_SKIP]: this.#skipBattle,
    [C2S.BATTLE_CANCEL]: this.#leaveBattle,
    [C2S.BATTLE_ESCAPE]: this.#leaveBattle,
    [C2S.BATTLE_PRELOADED]: () => {},
    [C2S.BATTLE_NEXT_MATCH]: () => {},
  };

  constructor({ game, send, close }) {
    this.game = game;
    this.close = close;
    this.send = ([cmd, payload]) => send(cmd, payload);
    this.userId = null;
    this.character = null;
    this.pendingSex = null;
    this.monsters = new Map();
    this.position = null;
    this.battle = null;
    this.timers = new Set();
    this.disposed = false;
  }

  /** Trả về false nếu server chưa biết xử lý mã này. */
  handle(cmd, data) {
    if (this.disposed) return true;
    if (!this.userId && cmd !== C2S.LOGIN) throw new Error('chưa đăng nhập');
    const handler = this.#handlers[cmd];
    if (!handler) return false;
    handler.call(this, data);
    return true;
  }

  /** Kết thúc phiên. Gọi nhiều lần cũng được. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.#savePosition();
  }

  get #hero() {
    return this.game.data.heroes.get(this.character.heroId);
  }

  // ---- Đăng nhập và tạo nhân vật ----

  #login({ token }) {
    if (this.userId) return;
    const userId = typeof token === 'string' ? this.game.tickets.redeem(token) : null;
    const user = userId && User.findById(userId);
    if (!user || user.disabled) {
      this.send([S2C.LOGIN, { success: false, errorCode: 1, first: false }]);
      this.close();
      return;
    }
    this.userId = user.id;
    this.game.replaceSession(this);
    this.character = characterService.findByOwner(user.id);
    if (this.character) this.#loggedIn(false);
    else this.send([S2C.SELECT_SEX, {}]);
  }

  #loggedIn(first) {
    this.send([S2C.LOGIN, { success: true, errorCode: 0, first }]);
  }

  #selectSex({ sex }) {
    if (this.character || this.pendingSex !== null) return;
    this.pendingSex = sex === 1 ? 1 : 0;
    this.#loggedIn(true);
  }

  #enterGame() {
    if (this.position) return;
    this.send(msg.baseTime(this.game.startedAt));
    this.send([S2C.CONFIRM_CHECK, { checks: [] }]);
    if (this.character) {
      this.#sendRole();
      this.#enterMap(this.character.mapId, this.character.position);
    } else if (this.pendingSex !== null) {
      // Chưa đặt tên: cho đứng tạm trong làng với hình mặc định, mở bảng tạo nhân vật đè lên.
      const heroId = characterService.heroIdFor(0, this.pendingSex);
      this.character = characterService.draft(heroId, this.pendingSex);
      this.#sendRole();
      this.#enterMap(START_MAP);
      this.character = null;
      this.send([S2C.OPEN_UI, { ui: UI_CREATE_ROLE, param: 0 }]);
    }
  }

  #createRole({ playername, type }) {
    if (this.character || this.pendingSex === null) return;
    try {
      const { name, school } = parse(createCharacterSchema, { name: playername, school: type });
      this.character = characterService.createCharacter(this.userId, { name, school, sex: this.pendingSex });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      this.send([S2C.CREATE_ROLE_ERROR, { why: 1 }]);
      return;
    }
    this.pendingSex = null;
    this.send([S2C.CREATE_ROLE_OK, {}]);
    this.#sendRole();
    this.send(msg.selfObject(PLAYER_UID, this.character, this.#hero, this.position));
  }

  #sendRole() {
    this.send(msg.openedUis(OPENED_UIS));
    this.send(msg.roleInfo(this.character, this.#hero));
    this.send(msg.emptyPacket());
    this.send(msg.emptyStorage());
    this.send([S2C.BUFF_LIST, { buffs: [] }]);
  }

  // ---- Bản đồ ----

  #enterMap(mapId, saved) {
    const world = this.game.maps.get(mapId) ?? this.game.maps.get(START_MAP);
    const { map } = world;
    this.position = saved && map.canStand(saved.x, saved.y) ? { x: saved.x, y: saved.y } : cellCenter(...world.spawn);
    this.map = map;
    this.monsters.clear();
    world.monsters.forEach(({ monsterId, at }, i) => {
      const data = this.game.data.monsters.get(monsterId);
      if (data) this.monsters.set(FIRST_MONSTER_UID + i, { uid: FIRST_MONSTER_UID + i, data, ...cellCenter(...at), alive: true });
    });
    this.send(msg.sceneInfo(world.id, world, map, this.position));
    this.send([S2C.SCENE_NPCS, { npces: [] }]);
    this.send([S2C.SCENE_MONSTERS, { monsters: [...this.monsters.values()].map((m) => ({ id: m.uid, ...this.#cellOf(m) })) }]);
    this.send(msg.selfObject(PLAYER_UID, this.character, this.#hero, this.position));
    for (const m of this.monsters.values()) this.send(msg.monsterAppear(m));
    this.send(msg.emptyTasks()); // client cần có bản đồ rồi mới nhận nhiệm vụ
  }

  #cellOf = ({ x, y }) => ({ x: Math.floor(x / 50), y: Math.floor((y - 1) / 50) });

  #move({ x, y, pet }) {
    if (pet || this.battle || !this.position) return;
    if (Number.isFinite(x) && Number.isFinite(y) && this.map.canStand(x, y)) this.position = { x: Math.round(x), y: Math.round(y) };
    else this.send(msg.adjustSelf(PLAYER_UID, this.position));
  }

  #savePosition() {
    if (!this.character || !this.position) return;
    characterService.savePosition(this.character, this.position);
  }

  // ---- Trận đấu ----

  #startBattle({ id }) {
    const monster = this.monsters.get(id);
    if (this.battle || !this.character || !monster?.alive) return;
    if (Math.hypot(monster.x - this.position.x, monster.y - this.position.y) > FIGHT_RANGE) return;
    const hero = this.#hero;
    const { level, name } = this.character;
    const red = { ...hero, ...heroStats(hero, level), battleId: msg.MAIN_FIGHTER_ID, name, level };
    const blue = { ...monster.data, battleId: monster.uid };
    this.battle = new Battle({ red, blue, skills: this.game.data.skills });
    this.battle.monster = monster;
    this.send([S2C.BATTLE_DATA, encodeStart(this.battle, { guid: this.character.id, playerName: name, background: 1 })]);
  }

  #nextTurn() {
    const { battle } = this;
    if (!battle || battle.result !== null) return;
    const turn = battle.nextTurn();
    for (const b of turn.buffs) b.info = this.game.data.buffs.get(b.buff);
    // Kỹ năng do người chơi bấm đã báo lúc bấm, chỉ báo thêm kỹ năng do máy chọn.
    const announce = !turn.isRed || battle.auto;
    const packet = encodeTurn(battle, turn, announce);
    if (battle.result !== null) this.#reward();
    this.send([S2C.BATTLE_DATA, packet]);
    if (battle.result !== null) this.#endBattle();
  }

  #useSkill({ idx, powerup }) {
    if (this.battle) this.send([S2C.BATTLE_DATA, encodeSkillAck(this.battle.queueSkill(idx, powerup))]);
  }

  #setAuto({ enable }) {
    if (this.battle) this.battle.auto = Boolean(enable);
  }

  #skipBattle() {
    if (!this.battle || this.battle.result !== null) return;
    this.battle.finish();
    this.#reward();
    this.send([S2C.BATTLE_DATA, encodeResult(this.battle.result)]);
    this.#endBattle();
  }

  #leaveBattle() {
    this.battle = null;
  }

  #reward() {
    const { result, monster } = this.battle;
    if (result !== RED_WIN) return;
    monster.alive = false;
    const reward = monsterReward(monster.data);
    characterService.addReward(this.character, reward);
    this.send(msg.award(reward));
  }

  #endBattle() {
    const { result, monster } = this.battle;
    this.battle = null;
    if (result !== RED_WIN) return;
    this.send(msg.levelExp(this.character));
    this.send(msg.playerPart(this.character, this.#hero));
    this.send(msg.monsterDisappear(monster.uid));
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      monster.alive = true;
      this.send(msg.monsterAppear(monster));
    }, RESPAWN_MS);
    this.timers.add(timer);
  }
}
