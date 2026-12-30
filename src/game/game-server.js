import net from 'node:net';
import path from 'node:path';
import * as teamModel from '../models/team.model.js';
import * as characterService from '../services/character.service.js';
import { FrameReader, encodeFrame } from './codec.js';
import { BattleEffects } from './art/battle-effects.js';
import { EffectGallery } from './art/effect-gallery.js';
import { InsigniaArt } from './art/insignia-art.js';
import { Portraits } from './art/portraits.js';
import { RecruitCards } from './art/recruit-cards.js';
import { Icons, buildCatalog } from './catalog.js';
import { S2C } from './commands.js';
import { backgroundExists, backgroundOf, fixRaidBackgrounds, loadMap } from './data/maps.js';
import { ArenaBots } from './arena-bots.js';
import { ArtLibrary } from './data/art.js';
import { markDrains } from './battle/drains.js';
import { CARD_SAMPLES } from './data/camp.js';
import { loadGameData } from './data/tables.js';
import { BOSS_PLACES } from './data/boss.js';
import { EXPEDITION_PLACES } from './data/expeditions.js';
import { GUILD_PLACES, LORD_SCENE, ZONE_MAPS, zoneFoe } from './data/guilds.js';
import { MAP_UI, PLACES } from './data/world.js';
import { CHAPTERS, stageKey } from './data/chapters.js';
import { Crowd } from './crowd.js';
import { CustomBuffs } from './custom-buffs.js';
import { Herald } from './herald.js';
import { Dictionary } from './dictionary.js';
import { GameMaster } from './game-master.js';
import { createItemWriter } from './item-messages.js';
import { ItemPictures } from './item-pictures.js';
import { rankItems, starItems } from './loot.js';
import { planPace } from './pace.js';
import { FlowerBoard } from './events/flowers.js';
import { LeafWar } from './leaf-war.js';
import { LORD } from './data/tournament.js';
import { Tournament } from './tournament/tournament.js';
import { Guilds } from './guild/guilds.js';
import { Peaks } from './peaks.js';
import { Recruitable } from './recruitable.js';
import { PlayerSession } from './player-session.js';
import { EventSettings } from './settings/settings.js';
import { TicketStore } from './tickets.js';
import { EliteRanking } from './elite-ranking.js';
import { WarMap } from './war-map.js';
import { WorldBoss } from './world-boss.js';

const POLICY_REQUEST = Buffer.from('<policy-file-request/>\0');
const LOGIN_TIMEOUT_MS = 30_000;
const KICK_OTHER_LOGIN = 1;

/** Flash Player hỏi file này trên chính cổng game trước khi cho mở socket. */
const policyFile = (hosts, port) =>
  `<?xml version="1.0"?><cross-domain-policy>${hosts
    .map((h) => `<allow-access-from domain="${h}" to-ports="${port}" secure="false"/>`)
    .join('')}</cross-domain-policy>\0`;

const SPARE_MAP = 7; // bãi thí luyện, dùng thay cho những bản đồ mà launcher chưa từng tải
const FOE_SPOTS = [[17, 8], [14, 10], [19, 6]];
const median = (list) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)];
const clean = (name) => name.replace(/<[^>]*>/g, '').replace(/^Khu [vV]ực[- ]*| \((?:trùm|Boss|boss|\d+)\)$| Boss$| \d+$/g, '');

/** Trả về hàm dựng quái từ { id, level, at, power, boss }. */
function createFoes({ monsters }, recruitable) {
  const story = CHAPTERS.flatMap((c) => c.stages.flatMap((s) => s.foes.map((f) => monsters.get(f.id)))).filter(Boolean);
  const cards = new Map(recruitable.sparring.map((s) => [s.ninja.appr, s.card]));
  return ({ id, level, at, power = 1, boss = false }) => {
    const monster = monsters.get(id);
    if (!monster) throw new Error(`Bảng dữ liệu không có quái ${id}`);
    const peers = story.filter((m) => Math.abs(m.level - monster.level) <= 3).map((m) => m.hp);
    const tough = peers.length ? Math.min(1.35, Math.max(0.8, (monster.hp / median(peers)) ** 0.35)) : 1;
    return { data: { ...monster, name: clean(monster.name) }, level: level ?? monster.level, at, power, boss, tough, card: cards.get(monster.appr) };
  };
}

export class GameServer {
  #bots = null;
  #sessions = new Map();
  #steps = new Map(); // tài khoản -> những bậc nhẫn giả mà client của họ biết
  #connections = new Map();
  #catalog = null;
  #worldBosses = {};
  #warMap = null;
  #ranking = null;
  #peaks = null;
  #guilds = null;
  #flowers = null;
  #leafWar = null;
  #tournament = null;

  /** clock: giờ dùng cho sự kiện hằng tuần và ngày lễ; test đặt cố định để kết quả không đổi theo ngày chạy. */
  constructor({ data, resourceDir, places, allowedHosts, onUnknown = () => {}, clock = Date.now }) {
    this.data = data;
    this.clock = clock;
    this.insigniaArt = new InsigniaArt(resourceDir);
    this.effects = new EffectGallery(resourceDir, data);
    this.#dressLord();
    this.battleEffects = new BattleEffects(resourceDir);
    this.art = new ArtLibrary(resourceDir, [...data.pets.kinds.values()].map(([row]) => row.appr));
    this.portraits = new Portraits(resourceDir);
    this.recruitCards = new RecruitCards(resourceDir, { data, portraits: this.portraits, samples: CARD_SAMPLES });
    this.recruitable = new Recruitable(data, this.art);
    this.settings = new EventSettings(this);
    this.crowd = new Crowd();
    this.herald = new Herald(this);
    this.dictionary = new Dictionary(this, resourceDir);
    // Thư mục game nằm trong thư mục web, nên tên của nó cũng là địa chỉ, ví dụ /cdn_rus.
    this.icons = new Icons({ resourceDir, root: `/${path.basename(path.dirname(resourceDir))}`, data, recruitable: this.recruitable, portraits: this.portraits });
    this.master = new GameMaster(this);
    this.itemMsg = createItemWriter(data);
    this.buffs = new CustomBuffs(this);
    this.pictures = new ItemPictures(this);
    this.foeOf = createFoes(data, this.recruitable);
    this.places = this.#withStages(places);
    // foes ghi trong nhiệm vụ được ưu tiên hơn quái có sẵn của ải.
    this.pace = planPace((q) => {
      const own = q.objective?.acts.flatMap((act) => act.foes ?? []) ?? [];
      return own.length ? own.map((f) => this.foeOf(f)) : this.places.get(stageKey(q.objective?.stage ?? q.id)).foes;
    });
    this.allowedHosts = allowedHosts;
    this.onUnknown = onUnknown;
    this.tickets = new TicketStore();
    this.startedAt = Date.now();
    this.server = net.createServer((socket) => this.#accept(socket));
  }

  /** Buff của bot hay một buff tự tạo vừa đổi: dựng lại bot ở lần cần tới kế tiếp. */
  forgetBots() { this.#bots?.forget(); }

  /** Bot của đấu trường, dựng khi có người cần tới. */
  get arenaBots() {
    this.#bots ??= new ArenaBots(this);
    return this.#bots;
  }

  static async load({ resourceDir, ...options }) {
    const stages = CHAPTERS.flatMap((chapter) =>
      chapter.stages.map((stage) => [stageKey(stage.id), { no: stage.id, name: stage.name, res: stage.res, ui: MAP_UI.STAGE, stage }]),
    );
    const maps = new Map(); // nhiều ải dùng chung một hình
    const load = (res) =>
      loadMap(resourceDir, res).catch((err) => {
        if (err.code !== 'ENOENT' || res === SPARE_MAP) throw err;
        console.warn(`Thiếu hình bản đồ ${res}, dùng tạm bản đồ ${SPARE_MAP}`);
        return loadMap(resourceDir, SPARE_MAP);
      });
    const mapOf = (res) => maps.get(res) ?? maps.set(res, load(res)).get(res);
    const [data, ...places] = await Promise.all([
      loadGameData(resourceDir),
      ...[...Object.entries(PLACES), ...Object.entries(EXPEDITION_PLACES), ...Object.entries(BOSS_PLACES), ...Object.entries(GUILD_PLACES), ...stages].map(async ([key, place]) => [key, { ...place, key, map: await mapOf(place.res) }]),
    ]);
    await Promise.all(data.tower.map(async (floor) => { floor.background = String(await backgroundOf(resourceDir, floor.scene)); }));
    await fixRaidBackgrounds(resourceDir, data.raids);
    markDrains(data);
    data.zones = 0; // số bậc khu cấm địa có đủ quái trong bảng dữ liệu
    while (ZONE_MAPS.every((_, step) => data.monsters.has(zoneFoe(data.zones + 1, step)))) data.zones += 1;
    data.lordScene = (await backgroundExists(resourceDir, LORD_SCENE)) ? String(LORD_SCENE) : null;
    return new GameServer({ data, resourceDir, places: new Map(places), ...options });
  }

  /** Danh hiệu của nhà vô địch liên server tự hiện trên đầu; thiếu hình gốc thì mượn hình danh hiệu khác. */
  #dressLord() {
    const lord = this.data.boosts.get(LORD.boost);
    if (lord) Object.assign(lord, { showsItself: true, effect: [lord.effect, ...LORD.looks].find(this.insigniaArt.canShow) ?? lord.effect });
  }

  /** Gắn quái, chỗ đứng và vật phẩm rơi cho từng ải. */
  #withStages(places) {
    const dropsOf = new Map();
    for (const item of this.data.items.values()) for (const id of item.stages) dropsOf.set(id, [...(dropsOf.get(id) ?? []), item]);
    for (const place of places.values()) {
      const { stage, map } = place;
      if (!stage) continue;
      place.foes = this.placeFoes(stage.foes.map((f) => this.foeOf({ ...f, boss: stage.boss })), map);
      const [x, y] = place.foes[0].at;
      place.spawn = map.nearest([x + (x < 10 ? 8 : -7), y + 1], map.connected(place.foes[0].at));
      place.drops = [...(dropsOf.get(stage.id) ?? []), ...new Set(place.foes.map((f) => f.card).filter(Boolean))];
    }
    return places;
  }

  /** Chọn ô đi được gần chỗ đã định nhất cho từng quái; không định thì xếp rải ra giữa bản đồ. */
  placeFoes(foes, map) {
    const first = map.nearest(foes[0].at ?? FOE_SPOTS[0]);
    const area = map.connected(first);
    return foes.map((foe, i) => ({ ...foe, at: i ? map.nearest(foe.at ?? FOE_SPOTS[i], area) : first }));
  }

  starItems = (level, step) => starItems(level, step, this.data);
  rankItems = (level, card) => rankItems(level, card, this.data);

  listen(port, host) {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, host, () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        this.herald.start();
        resolve(this.port);
      });
    });
  }

  /** Dừng server. Vị trí của người đang chơi được lưu ngay, trước khi database đóng. */
  async close() {
    const closed = new Promise((resolve) => this.server.close(resolve));
    this.herald.stop();
    this.#tournament?.stop();
    for (const [socket, session] of this.#connections) {
      session.dispose();
      socket.destroy();
    }
    await closed;
  }

  /** Một tài khoản chỉ chơi ở một nơi: nơi mới đẩy nơi cũ ra. */
  replaceSession(session) {
    const old = this.#sessions.get(session.userId);
    this.#sessions.set(session.userId, session);
    if (old) this.#drop(old);
  }

  /** Trang vào game vừa mở: chọn những bậc nhẫn giả sẽ gửi cho client của tài khoản này. */
  prepareSteps(userId) {
    const character = characterService.findByOwner(userId);
    const steps = character ? this.dictionary.stepsFor(teamModel.listNinjas(character.id), teamModel.getFormation(character.id) ?? []) : this.dictionary.stepsFor([]);
    this.#steps.set(userId, steps);
  }

  stepsOf = (userId) => this.#steps.get(userId) ?? null;

  /** Danh mục sẽ được dựng lại, vì vừa có thêm vật phẩm. */
  forgetCatalog() { this.#catalog = null; }

  /** Danh mục vật phẩm và nhẫn giả cho trang quản lý. */
  get catalog() {
    this.#catalog ??= buildCatalog(this);
    return this.#catalog;
  }

  /** Boss thế giới của cả server. */
  worldBoss(key) {
    this.#worldBosses[key] ??= new WorldBoss(this, key);
    return this.#worldBosses[key];
  }

  /** Bản đồ mỏ của Đại chiến Nhẫn giả. */
  get warMap() {
    this.#warMap ??= new WarMap(this);
    return this.#warMap;
  }

  /** Bảng đỉnh cao hằng tuần. */
  get peaks() {
    this.#peaks ??= new Peaks(this);
    return this.#peaks;
  }

  /** Giải đấu liên server. */
  get tournament() {
    this.#tournament ??= new Tournament(this);
    return this.#tournament;
  }

  /** Đại chiến Làng Lá. */
  get leafWar() {
    this.#leafWar ??= new LeafWar(this);
    return this.#leafWar;
  }

  /** Bảng hoa. */
  get flowers() {
    this.#flowers ??= new FlowerBoard(this);
    return this.#flowers;
  }

  /** Mọi bang hội. */
  get guilds() {
    this.#guilds ??= new Guilds(this);
    return this.#guilds;
  }

  get ranking() {
    this.#ranking ??= new EliteRanking(this);
    return this.#ranking;
  }

  /** Phiên của những người đang chơi. */
  players = () => [...this.#sessions.values()].filter((s) => s.team && s.position);

  /** Phiên chơi đang mở của một tài khoản, null nếu không chơi. */
  sessionOf = (userId) => this.#sessions.get(userId) ?? null;

  /** Cho một tài khoản thoát game. Client báo một câu rồi tự tải lại trang để vào lại. */
  kick(userId) {
    const session = this.sessionOf(userId);
    if (!session) return false;
    this.#sessions.delete(userId);
    this.#drop(session);
    return true;
  }

  #drop(session) {
    session.dispose();
    session.send([S2C.KICK, { why: KICK_OTHER_LOGIN }]);
    session.close();
  }

  #accept(socket) {
    socket.setNoDelay(true);
    const reader = new FrameReader();
    const session = new PlayerSession({
      game: this,
      send: (cmd, payload) => socket.writable && socket.write(encodeFrame(cmd, payload)),
      close: () => socket.end(),
    });
    this.#connections.set(socket, session);
    const loginTimer = setTimeout(() => session.userId || socket.destroy(), LOGIN_TIMEOUT_MS);
    let first = true;

    socket.on('data', (chunk) => {
      if (first && chunk.subarray(0, POLICY_REQUEST.length).equals(POLICY_REQUEST)) {
        socket.end(policyFile(this.allowedHosts, this.port));
        return;
      }
      first = false;
      try {
        for (const frame of reader.push(chunk)) this.#dispatch(session, frame);
      } catch (err) {
        console.error('Ngắt kết nối game:', err);
        socket.destroy();
      }
    });
    socket.on('error', () => {}); // 'close' luôn theo sau
    socket.on('close', () => {
      clearTimeout(loginTimer);
      this.#connections.delete(socket);
      if (this.#sessions.get(session.userId) === session) this.#sessions.delete(session.userId);
      session.dispose();
    });
  }

  #dispatch(session, { cmd, body }) {
    const data = body.length ? JSON.parse(body.toString('utf8')) : {};
    if (!session.handle(cmd, data ?? {})) this.onUnknown({ cmd, data });
  }
}

export const resourceDirOf = (config) => path.join(config.gameFilesDir, config.gameRoot, 'Resource');
