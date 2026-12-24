import * as User from '../models/user.model.js';
import * as characterService from '../services/character.service.js';
import { HttpError } from '../utils/http-error.js';
import { createCharacterSchema, parse } from '../utils/validators.js';
import { Battle, RED_WIN } from './battle/battle.js';
import { encodeResult, encodeSkillAck, encodeStart, encodeTurn } from './battle/encode.js';
import { C2S, S2C } from './commands.js';
import { cellCenter } from './data/maps.js';
import { TOWN } from './data/world.js';
import { heroStats, monsterReward } from './formulas.js';
import * as msg from './messages.js';
import { Story } from './story.js';

const UI_CREATE_ROLE = 41;
// Nút chức năng được mở. Chỉ mở những bảng server đã phục vụ; danh sách rỗng làm client báo lỗi.
const UI_PACKET = 8;
const UI_ROLE = 9;
const UI_TASK = 18; // nơi nhận thưởng nhiệm vụ phụ, và nhiệm vụ đã xong từ lần chơi trước
const OPENED_UIS = [UI_PACKET, UI_ROLE, UI_TASK];
const RESPAWN_MS = 15_000;
const PLAYER_UID = 1;
const FIRST_MONSTER_UID = 1000;
const FIRST_NPC_UID = 500;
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
    [C2S.LEAVE_SCENE]: this.#leaveScene,
    [C2S.CLICK_NPC]: this.#clickNpc,
    [C2S.CLAIM_QUEST]: this.#claimQuest,
    [C2S.CALL_FUNCTION]: this.#callFunction,
    [C2S.DRAMA_COMPLETE]: this.#dramaComplete,
    [C2S.DRAMA_BATTLE]: this.#startBattle,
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
    this.story = null;
    this.place = null;
    this.position = null;
    this.townPosition = null; // chỉ vị trí trong làng được lưu lại
    this.monsters = new Map();
    this.npcs = new Map();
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
    this.#clearTimers();
    this.#savePosition();
  }

  #clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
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
    for (const m of msg.worldMap(this.game.places.get(TOWN))) this.send(m);
    if (this.character) {
      this.townPosition = this.character.position;
      this.#startPlaying();
    } else if (this.pendingSex !== null) {
      // Chưa đặt tên: cho đứng tạm trong làng với hình mặc định, mở bảng tạo nhân vật đè lên.
      const heroId = characterService.heroIdFor(0, this.pendingSex);
      this.character = characterService.draft(heroId, this.pendingSex);
      this.#sendRole();
      this.enterPlace(TOWN);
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
    this.#startPlaying();
  }

  #startPlaying() {
    this.story = new Story(this);
    this.#sendRole();
    this.enterPlace(TOWN);
    this.story.sendTasks(); // client cần có bản đồ rồi mới nhận nhiệm vụ
  }

  #sendRole() {
    this.send(msg.openedUis(OPENED_UIS));
    this.send(msg.roleInfo(this.character, this.#hero));
    this.send(msg.emptyPacket());
    this.send(msg.emptyStorage());
    this.send([S2C.BUFF_LIST, { buffs: [] }]);
  }

  // ---- Bản đồ ----

  enterPlace(key) {
    const place = this.game.places.get(key);
    const { map } = place;
    const saved = key === TOWN ? this.townPosition : null;
    this.position = saved && map.canStand(saved.x, saved.y) ? saved : cellCenter(...place.spawn);
    this.place = place;
    this.#clearTimers();
    this.#clearScene();

    const monsters = [...(place.monsters ?? []), ...(place.boss ? [place.boss] : [])];
    this.monsters = new Map(monsters.map((m, i) => [FIRST_MONSTER_UID + i, { uid: FIRST_MONSTER_UID + i, data: m.data, team: m.team, ...cellCenter(...m.at), alive: true }]));
    this.npcs = new Map((place.npcs ?? []).map((n, i) => [FIRST_NPC_UID + i, { ...n, uid: FIRST_NPC_UID + i, ...cellCenter(...n.at) }]));

    this.send(msg.sceneInfo(place, this.position));
    this.send([S2C.SCENE_NPCS, { npces: [...this.npcs.values()].map((n) => ({ npcId: n.id, x: n.at[0], y: n.at[1] })) }]);
    this.send([S2C.SCENE_MONSTERS, { monsters: monsters.map((m, i) => ({ id: FIRST_MONSTER_UID + i, x: m.at[0], y: m.at[1] })) }]);
    this.send(msg.selfObject(PLAYER_UID, this.character, this.#hero, this.position));
    for (const n of this.npcs.values()) this.#showNpc(n);
    for (const m of this.monsters.values()) this.send(msg.monsterAppear(m));
    this.story?.placeEntered(place);
  }

  /** Đổi bản đồ mà không báo thì client để nguyên NPC và quái của bản đồ cũ. */
  #clearScene() {
    for (const uid of this.npcs.keys()) this.send(msg.npcDisappear(uid));
    for (const m of this.monsters.values()) if (m.alive) this.send(msg.monsterDisappear(m.uid));
  }

  #showNpc(npc) {
    npc.marked = this.story?.hasQuestFor(npc.id) ?? false;
    this.send(msg.npcAppear(npc, npc.marked));
  }

  /** Cập nhật mũi tên nhiệm vụ. Client không gỡ được mũi tên, nên phải cho NPC hiện lại. */
  refreshNpcs() {
    for (const n of this.npcs.values()) {
      if (n.marked === this.story.hasQuestFor(n.id)) continue;
      this.send(msg.npcDisappear(n.uid));
      this.#showNpc(n);
    }
  }

  #leaveScene() {
    if (this.battle || !this.story || this.place.key === TOWN) return;
    this.enterPlace(TOWN);
  }

  #move({ x, y, pet }) {
    if (pet || this.battle || !this.position) return;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.place.map.canStand(x, y)) {
      this.send(msg.adjustSelf(PLAYER_UID, this.position));
      return;
    }
    this.position = { x: Math.round(x), y: Math.round(y) };
    if (this.place.key === TOWN) this.townPosition = this.position;
  }

  #savePosition() {
    if (this.character && this.townPosition) characterService.savePosition(this.character, this.townPosition);
  }

  // ---- NPC và nhiệm vụ (chi tiết ở story.js) ----

  #clickNpc({ id, command }) {
    const npc = this.npcs.get(id);
    if (npc && this.story && !this.battle) this.story.clickNpc(npc, command);
  }

  #claimQuest({ id }) {
    if (!this.battle) this.story?.claim(id);
  }

  #callFunction({ guide }) {
    if (!this.battle) this.story?.callFunction(guide);
  }

  #dramaComplete({ dId }) {
    this.story?.dramaComplete(dId);
  }

  /** Cộng thưởng và cập nhật thanh trạng thái. */
  reward(reward) {
    characterService.addReward(this.character, reward);
    this.#sendProgress();
  }

  #sendProgress() {
    this.send(msg.levelExp(this.character));
    this.send(msg.playerPart(this.character, this.#hero));
  }

  // ---- Trận đấu ----

  #startBattle({ id }) {
    const monster = this.monsters.get(id);
    if (this.battle || !this.story || !monster?.alive) return;
    if (this.#distanceTo(monster) > FIGHT_RANGE) return;
    this.#fight(monster);
  }

  #distanceTo = ({ x, y }) => Math.hypot(x - this.position.x, y - this.position.y);

  /** Vào trận với quái còn sống gần nhất, bất kể xa gần. */
  fightNearest() {
    const [monster] = [...this.monsters.values()].filter((m) => m.alive).sort((a, b) => this.#distanceTo(a) - this.#distanceTo(b));
    if (monster && !this.battle) this.#fight(monster);
  }

  #fight(monster) {
    const hero = this.#hero;
    const { level, name } = this.character;
    const red = { ...hero, ...heroStats(hero, level), battleId: msg.MAIN_FIGHTER_ID, name, level };
    const blue = { ...monster.data, battleId: monster.uid };
    this.battle = new Battle({ red, blue, skills: this.game.data.skills });
    this.battle.monster = monster;
    this.send([S2C.BATTLE_DATA, encodeStart(this.battle, { guid: this.character.id, playerName: name, background: this.place.map.res })]);
  }

  #nextTurn() {
    const { battle } = this;
    if (!battle || battle.result !== null) return;
    const turn = battle.nextTurn();
    for (const b of turn.buffs) b.info = this.game.data.buffs.get(b.buff);
    // Kỹ năng do người chơi bấm đã báo lúc bấm, chỉ báo thêm kỹ năng do máy chọn.
    const announce = !turn.isRed || battle.auto;
    const packet = encodeTurn(battle, turn, announce);
    if (battle.result !== null) this.#battleReward();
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
    this.#battleReward();
    this.send([S2C.BATTLE_DATA, encodeResult(this.battle.result)]);
    this.#endBattle();
  }

  #leaveBattle() {
    this.battle = null;
  }

  /** Gửi phần thưởng trước kết quả. Thua cũng phải gửi (rỗng), nếu không client kẹt ở màn hình K.O. */
  #battleReward() {
    const { result, monster } = this.battle;
    if (result !== RED_WIN) {
      this.send(msg.award({ exp: 0, silver: 0 }));
      return;
    }
    monster.alive = false;
    const reward = monsterReward(monster.data);
    characterService.addReward(this.character, reward);
    this.send(msg.award(reward));
  }

  #endBattle() {
    const { result, monster } = this.battle;
    this.battle = null;
    if (result !== RED_WIN) return;
    this.#sendProgress();
    this.send(msg.monsterDisappear(monster.uid));
    if (this.place.respawn) this.#respawn(monster);
    this.story.battleWon(this.place);
  }

  #respawn(monster) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      monster.alive = true;
      this.send(msg.monsterAppear(monster));
    }, RESPAWN_MS);
    this.timers.add(timer);
  }
}
