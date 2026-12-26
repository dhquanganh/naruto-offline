import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { FACING } from './data/art.js';
import { stageKey } from './data/chapters.js';
import { TOWN } from './data/world.js';
import { battleScore, expToNext } from './formulas.js';
import { EQUIP_SLOTS } from './equipment.js';
import { writeGates } from './gate-messages.js';
import { PERK } from './vip.js';

const INT_MAX = 2_147_483_647; // phần thưởng ghi bằng số 32 bit, chỉ số hiện ra bị cắt chứ số nhận được vẫn đủ
/** Client luôn coi nhân vật chính có mã 1, bất kể giới tính và hệ phái. */
export const MAIN_FIGHTER_ID = 1;
const NO_STATUS = { campaignHp: 0, campaignHeals: 0, vip: 0, vigourMax: 200, vigourBought: 0, cats: 0, gestures: 0, gestureRounds: 0 };

/** Phần chỉ số chung của ROLE_INFO và PLAYER_PART. status: xem Wallet.status. */
function writeRole(w, c, hero, withGuid, status = NO_STATUS) {
  w.str(c.name);
  if (withGuid) w.str(c.id);
  w.str('').ints(hero.school, c.sex);
  w.int(status.vip).int(c.gold).str(c.silver);
  w.ints(c.gift, c.fame, c.arcana, 0, 0, 0); // phiếu, uy danh, bí kỹ, pcc, sở thích, cs
  w.ints(0, c.tribute); // tu luyện, cống hiến bang
  w.ints(c.vigour, status.vigourMax, 0, 0, 0, status.vigourBought); // tinh lực, tối đa, luyện tập, tối đa, hồi phục, đã mua
  w.ints(status.cats, status.gestures, status.gestureRounds).bool(status.alone ?? false); // mèo chiêu tài, kết ấn, vòng kết ấn, ẩn người chơi khác
  w.ints(status.appr ?? hero.appr, c.level).str(c.exp).str(expToNext(c.level));
  w.ints(status.arenaPoints ?? 0, status.arenaRank ?? 0).bool(status.formSkills ?? true); // điểm và hạng đấu trường, dùng chiêu của hình đang biến
  w.ints(0, status.fosters ?? 0, 0, status.campaignHp, status.campaignHeals, c.cards, c.points); // hộ tống, luyện tướng, luyện thú, tinh huyết, bhet, số thẻ, điểm thưởng
}

const NO_GATES = { left: 0, gates: [] };
const NO_POINTS = [0, 0, 0, 0];
/** member: { id, name, appr, ninja, stats, skills, worn, gates }, xem Team.members. */
function writeStats(w, { id, name, appr, ninja, stats: s, skills, gates = NO_GATES, pet = null, bonds = [], foster = NO_POINTS }) {
  w.int(id).str(name).ints(appr, s.hp, s.chakra, ninja.school, s.speed);
  const { body, ninjutsu, genjutsu, special } = ninja.rates;
  w.ints(body, ninjutsu, genjutsu, special);
  // Client đọc thủ trước, công sau.
  for (let i = 0; i < 3; i += 1) w.ints(s.defense[i], s.attack[i]);
  w.ints(s.specialDefense, s.specialAttack);
  w.ints(s.crit, s.toughness, s.hit, s.dodge, s.block, s.pierce, s.lethal);
  w.ints(battleScore(s), 0).bool(false); // lực chiến, ds, hồn
  w.ints(...foster); // điểm bồi dưỡng, bảng Truyền thừa cần tới
  writeGates(w, gates);
  w.list(ninja.talents, (_, t) => w.int(t)).list(skills, (_, k) => w.int(k));
  w.str(pet?.guid ?? '').ints(pet?.kind ?? 0, pet?.level ?? 0);
  return w.int(bonds.length).list(bonds, (_, b) => w.ints(b.use, b.id));
}

const writeFighter = (writeItem) => (w, member) => {
  writeStats(w, member);
  w.int(EQUIP_SLOTS);
  for (let slot = 0; slot < EQUIP_SLOTS; slot += 1) {
    const entry = member.worn.find((e) => e.pos === slot);
    w.bool(!entry);
    if (entry) writeItem(w, entry);
  }
};

/** Vị trí trống có mã 0, client cần đủ các vị trí để cho xếp người vào. */
const writeFormation = (w, formation) => w.list([...formation.entries()], (_, [pos, id]) => w.ints(pos, id));

/** Cả đội kèm đồ đang mặc, rồi tới đội hình. */
export const writeMembers = (w, members, formation, { writeItem }) => writeFormation(w.list(members, writeFighter(writeItem)), formation);

export function roleInfo(c, hero, members, formation, itemMsg, status) {
  const w = new BinaryWriter();
  writeRole(w, c, hero, true, status);
  return [S2C.ROLE_INFO, writeMembers(w, members, formation, itemMsg).end()];
}

export const allFighters = (members, { writeItem }) => [S2C.ALL_FIGHTERS, new BinaryWriter().list(members, writeFighter(writeItem)).end()];
/** Chỉ số mới của một người. Client cũng vẽ lại bảng Nhân vật và Cường hóa khi nhận gói này. */
export const fighterChanged = (member) => [S2C.FIGHTER, writeStats(new BinaryWriter(), member).end()];
export const formationInfo = (formation) => [S2C.FORMATION, writeFormation(new BinaryWriter(), formation).end()];

/** Cập nhật tiền, cấp và các chỉ số trên thanh trạng thái. */
export function playerPart(c, hero, status) {
  const w = new BinaryWriter();
  writeRole(w, c, hero, false, status);
  return [S2C.PLAYER_PART, w.end()];
}

export const levelExp = (c) => [
  S2C.LEVEL_EXP,
  { id: MAIN_FIGHTER_ID, level: c.level, exp: String(c.exp), maxExp: String(expToNext(c.level)), ft: false },
];

/** Những bảng đã mở, kèm các bước hướng dẫn đã xem của từng bảng: [[mã bảng, [số thứ tự]]]. */
export const openedUis = (uis) => [
  S2C.OPENED_UIS,
  new BinaryWriter().list(uis, (w, [id, seen]) => w.int(id).list(seen, (_, guide) => w.int(guide))).end(),
];

export function baseTime(startedAt) {
  const now = Date.now();
  return [S2C.BASE_TIME, { base: String(now - startedAt), abs: String(Math.floor(now / 1000)), tz: -new Date(now).getTimezoneOffset() / 60 }];
}

export const sceneInfo = (place, { x, y }) => [
  S2C.SCENE_INFO,
  {
    name: place.name, no: place.no, res: place.map.res, resRow: place.map.tilesX, resCol: place.map.tilesY,
    dup: place.key !== TOWN, dupId: place.stage?.id ?? 0, x, y, ui: place.ui,
  },
];

// ---- Bản đồ thế giới và các chương ----

export const TOWN_POINT = 1; // số điểm của làng trên bản đồ thế giới

/** Đọc bởi CommonAward.parserBinary của client. */
export function writeAward(w, { exp = 0, gold = 0, gift = 0, silver = 0, arcana = 0, fame = 0, cards = 0, vigour = 0, gateChakra = 0, gateShards = 0, transform = 0, tribute = 0, points = 0 }, items, writeItem) {
  // Bạc là chuỗi; gửi "0" thì client vẫn vẽ ra một ô bạc.
  w.ints(Math.min(INT_MAX, exp), gold).str(silver || '').ints(gift, fame, arcana);
  w.ints(0, 0, 0, 0, vigour, gateChakra, gateShards, 0, tribute, transform, 0, 0, 0, 0); // pcc, sở thích, cs, tu luyện, ..., cống hiến bang, ..., đấu trường
  w.list(items, (_, i) => writeItem(w, i).int(i.count));
  return w.ints(cards, points);
}

const worldPoint = (seq, mapNo, name, desc, [x, y], icon, isChapter, open) =>
  new BinaryWriter().ints(seq, mapNo).str(name).str(desc).ints(x, y, icon).bool(isChapter).bool(open);

/** foes: { name, level, id }; drops: vật phẩm có thể rơi. */
function writeStage(w, { stage, desc, open, stars, foes, drops }, writeItem) {
  w.int(stage.id).str(stage.name).str(desc).str('').ints(0, stage.id).bool(open).int(stars);
  w.list([stage.id], (_, no) => w.int(no));
  w.list(foes, (_, f) => w.str(f.name).ints(f.level, 1, f.id));
  return w.list(drops, (_, item) => writeItem(w, { item }));
}

/** chapters: { chapter, open, claimed, stages, prizes: [{ stars, reward, items }] }. Client chỉ nhận được các gói này một lần mỗi phiên. */
export const worldMap = (town, chapters, latest, { writeItem }) => [
  [S2C.WORLD_MAP_START, Buffer.alloc(0)],
  [S2C.WORLD_MAP_POINT, worldPoint(TOWN_POINT, town.no, town.name, town.name, town.worldAt, town.worldIcon, false, true).end()],
  ...chapters.map(({ chapter, open, claimed, stages, prizes }) => {
    const w = worldPoint(chapter.seq, 0, chapter.title, chapter.desc, chapter.at, chapter.icon, true, open).int(claimed);
    w.list(stages, (_, s) => writeStage(w, s, writeItem));
    w.list(prizes, (_, p) => writeAward(w.int(p.stars), p.reward, p.items, writeItem));
    return [S2C.WORLD_MAP_POINT, w.end()];
  }),
  [S2C.WORLD_MAP_END, new BinaryWriter().int(latest).end()],
];

export const chapterOpened = (seq) => [S2C.CHAPTER_OPENED, { id: seq }];
export const stageOpened = (stage) => [S2C.STAGE_OPENED, { pid: stage.seq, id: stage.id }];
export const latestStage = (id) => [S2C.LATEST_STAGE, { dupId: id }];
export const stageStars = (stage, stars) => [S2C.STAGE_STARS, { pid: stage.seq, id: stage.id, eva: stars }];
export const starsClaimed = (seq, stars) => [S2C.STARS_CLAIMED, { pid: seq, score: stars }];
/** Thả rương xuống bản đồ. Người chơi bấm vào thì client gửi OPEN_CHEST. */
export const stageCleared = (stars) => [S2C.STAGE_CLEARED, { exp: 0, rp: 0, eva: stars, awards: [] }];
export const chest = (reward, items, { itemObject }) => [S2C.CHEST, { awards: awardObject(reward, items, itemObject) }];
export const sweepStarted = (id, count) => [S2C.SWEEP_STARTED, { id, count, time: 0, gold: 0, sell: false }];
export const sweepStopped = (id) => [S2C.SWEEP_STOPPED, { id }];

/** Phần thưởng qua trọn chương: chưa được nhận, nhận được, đã nhận. */
export const RANK_AWARD = { LOCKED: 0, READY: 1, TAKEN: 2 };

/** Bảng xếp hạng một chương. player: người duy nhất trên bảng { id, name, school, level, appr, finishedAt }, null nếu chưa qua hết chương. */
export function chapterRank(seq, player, { state, items }, { writeItem }) {
  const seconds = player ? Math.floor(player.finishedAt / 1000) : 0;
  const w = new BinaryWriter().int(seq);
  w.list(player ? [player] : [], (_, p) => w.str(p.id).str(p.name).ints(p.school, p.level, seconds, p.appr)).int(state);
  writeAward(w, {}, items, writeItem);
  return [S2C.CHAPTER_RANK, w.ints(player ? 1 : 0, seconds).end()];
}

export const selfObject = (uid, { appr, pet }, { x, y }) => [
  S2C.SELF_OBJECT,
  { id: uid, dir: FACING.FRONT, x, y, appr, pet: Boolean(pet), petname: pet?.name ?? '', petappr: pet?.appr ?? 0, petid: pet?.id ?? 0, petlevel: pet?.level ?? 0 },
];

const TYPE_PLAYER = 1;
const TYPE_NPC = 2;
const TYPE_MONSTER = 3;
const QUEST_ARROW = 20110; // Resource/effects/buff
const NPC_REACH = 3; // số ô quanh NPC mà bấm vào là nói chuyện được

/** status: 1 là đang đánh nhau. */
const sceneObject = (uid, name, type, { x, y, facing = FACING.FRONT }, appr, status = 0) =>
  new BinaryWriter().int(uid).str(name).byte(type).byte(facing).ints(x, y, appr, 0).bool(false).ints(0, 0, status);

// Client dùng mã này để tìm đúng đối thủ khi phân cảnh gọi trận đấu.
export const monsterAppear = (m) => [S2C.OBJECT_APPEAR, sceneObject(m.uid, m.data.name, TYPE_MONSTER, m, m.data.appr).int(m.team ?? m.data.id).end()];

/** marked: hiện mũi tên trên đầu. Client có dấu nhiệm vụ riêng nhưng thiếu hình, bật lên là lỗi. */
export const npcAppear = (npc, marked) => [
  S2C.OBJECT_APPEAR,
  sceneObject(npc.uid, npc.name, TYPE_NPC, npc, npc.appr).ints(npc.id, NPC_REACH, marked ? QUEST_ARROW : 0).bool(false).bool(true).end(),
];

/**
 * Khung hội thoại chỉ hiện đủ ba dòng lời nói và ba dòng lựa chọn, phần thừa bị che mất.
 * options: [{ label, command }], hoặc một mảng con để đặt nhiều lựa chọn trên cùng một dòng. Client gửi lại command (bắt đầu bằng @).
 */
export const npcDialog = (npc, tell, options) => [
  S2C.NPC_DIALOG,
  { id: npc.uid, tell, options: options.map((row) => [row].flat().map((o) => `<${o.label}/${o.command}>`).join('   ')).join('<br>') },
];

/** Một bùa của người chơi trên bản đồ, giống SceneObjectAppearSrvPtl của client: bấm vào người đó thì hiện icon và chỉ số. effect, shown: hình trên đầu và có đang hiện không. mine: của chính mình, bấm đúp thì hủy được. */
const writeWorn = (mine) => (w, { boost: b, left, effect = 0, shown = false }) =>
  w.ints(b.id, b.kind, b.icon, b.location, effect, b.level, b.timing, left, b.clearing).bool(mine).ints(b.scope, 0).str('').list(b.effects, (_, e) => w.int(e.type).float(e.value)).bool(shown);

/** Một người chơi trên bản đồ. player: { name, level, appr, pet, busy, boosts, mine }. */
function playerObject(uid, { name, level, appr, pet, busy = false, boosts = [], mine = false }, at) {
  const w = sceneObject(uid, name, TYPE_PLAYER, at, appr, Number(busy)).bool(false).list(boosts, writeWorn(mine)).int(level).bool(Boolean(pet));
  if (pet) w.str(pet.name).ints(pet.appr, pet.id ?? 0, pet.level ?? 0);
  return w.str('').int(0).end();
}

/** Đổi hình. Với nhân vật chính, gói này xóa danh sách bùa trên màn hình nên phải gửi lại ngay sau đó. */
export const playerChanged = (uid, player, at) => [S2C.OBJECT_CHANGE, playerObject(uid, player, at)];
export const playerAppear = (uid, player, at) => [S2C.OBJECT_APPEAR, playerObject(uid, player, at)];
/** Client không dùng giờ tới nơi để tính tốc độ, nhưng thấy số 0 thì cho là không phải đi: nhân vật bật dáng chạy rồi đứng yên. */
const ARRIVES = 1;
export const playerMove = (uid, { x, y }) => [S2C.OBJECT_MOVE, new BinaryWriter().int(uid).byte(TYPE_PLAYER).byte(FACING.FRONT).ints(x, y, ARRIVES).end()];

const disappear = (type) => (uid) => [S2C.OBJECT_DISAPPEAR, new BinaryWriter().byte(type).ints(uid, 0).end()];
export const monsterDisappear = disappear(TYPE_MONSTER);
export const npcDisappear = disappear(TYPE_NPC);
export const playerDisappear = disappear(TYPE_PLAYER);

/** Từ chối một yêu cầu đánh, để client thôi chờ. Đấu trường và quái trên bản đồ dùng chung. */
export const fightRefused = () => [S2C.FIGHT_REFUSED, { why: true }];

export const adjustPlayer = (uid, { x, y }) => [S2C.OBJECT_ADJUST, new BinaryWriter().int(uid).byte(TYPE_PLAYER).byte(4).ints(x, y).end()];

/** items: mảng { item, count }. */
/** Dạng JSON của CommonAward. gateChakra, gateShards: năng lượng và mảnh bát môn; vigour: tinh lực; transform: sức mạnh biến hình. */
export const awardObject = ({ exp = 0, gold = 0, gift = 0, silver = 0, arcana = 0, fame = 0, cards = 0, vigour = 0, gateChakra = 0, gateShards = 0, transform = 0, tribute = 0 }, items, itemObject) => ({
  exp: Math.min(INT_MAX, exp), gold, silver: silver ? String(silver) : '', gift, // gửi "0" thì client vẫn vẽ ra một ô bạc
  rp: fame, es: arcana, pcc: 0, vg: vigour, tl: 0, ctb: tribute,
  apt: transform, zhaomupt: cards, anpt: 0, bamenexp: gateChakra, bamenspar: gateShards,
  awards: items.map((i) => ({ count: i.count, item: itemObject(i) })),
});
/** Phần thưởng của trận đấu. */
export const award = (reward, items, { itemObject }) => [S2C.AWARD, { mode: 0, award: awardObject(reward, items, itemObject) }];
/** Hiện những gì vừa nhận được khi mở hộp. */
export const awardHint = (reward, items, { itemObject }) => [S2C.AWARD_HINT, { awards: awardObject(reward, items, itemObject), fight: false }];

// ---- Nhiệm vụ ----

const TASK_MAIN = 0;
const TASK_SIDE = 1;
const TASK_EVENT = 3;
const OBJECTIVE_KEY = 1;
// Loại mục tiêu theo client: loại 1 hiện thêm số đếm (x/y).
const STATE_COUNTED = 1;
const STATE_PLAIN = 4;

const writeStates = (w, quest, progress, goal) =>
  w.int(1).ints(OBJECTIVE_KEY, ['kill', 'count'].includes(quest.objective.type) ? STATE_COUNTED : STATE_PLAIN, progress, goal);

/*
 * Dòng theo dõi: "chữ <tên|key="mục tiêu">[bản đồ,kiểu:đích]". Bấm vào tên thì client:
 *   kiểu 2 mở bản đồ chương, chỉ vào ải, vào rồi thì chạy tới quái; kiểu 3 tự chạy tới NPC;
 *   kiểu 5 mở bảng; kiểu 6 gửi chuỗi đích về server (CALL_FUNCTION).
 */
function trace(quest, places) {
  const { type, npc, place, stage, panel, panelName, text } = quest.objective;
  const link = (name, target) => `<${name}|key="${OBJECTIVE_KEY}">[${places.get(TOWN).no},${target}]`;
  if (type === 'stage') {
    const at = places.get(stageKey(stage));
    return `Vượt ải <${at.name}|key="${OBJECTIVE_KEY}">[${at.no},2:0]`;
  }
  if (type === 'count') return link(text, `5:${panel}`);
  if (type === 'do') return `Mở ${link(panelName, `5:${panel}`)}`;
  if (type === 'talk') return `Gặp ${link(places.get(TOWN).npcs.find((n) => n.id === npc).name, `3:${npc}`)}`;
  return `${type === 'kill' ? 'Thắng đối thủ ở ' : 'Đến '}${link(places.get(place).name, `6:quest_${quest.id}`)}`;
}

function writeTask(w, { quest, progress, goal, reward, items }, { places, itemMsg }) {
  const { exp = 0, gold = 0, gift = 0, silver = 0, arcana = 0 } = reward;
  w.ints(quest.id, quest.event ? TASK_EVENT : quest.repeat || quest.side ? TASK_SIDE : TASK_MAIN).str(quest.name).ints(1, 0, 0).bool(false);
  w.str(quest.desc).str(trace(quest, places)).str('0').bool(false).ints(0, 0);
  writeStates(w, quest, progress, goal);
  w.ints(exp, gold, silver, gift, 0, arcana, 0, 0, 0, 0, 0);
  w.list(items, (_, i) => itemMsg.writeItem(w, i).int(i.count));
  return w.bool(false).ints(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
}

export const taskList = (tasks, game) => [S2C.TASK_LIST, new BinaryWriter().list(tasks, (w, t) => writeTask(w, t, game)).end()];
export const addTask = (task, game) => [S2C.ADD_TASK, writeTask(new BinaryWriter(), task, game).end()];
export const deleteTask = (id) => [S2C.DELETE_TASK, { id, why: 0 }];
export const updateTask = ({ quest, progress, goal }) => [
  S2C.UPDATE_TASK,
  writeStates(new BinaryWriter().int(quest.id), quest, progress, goal).bool(false).end(),
];

export const playDrama = (id) => [S2C.PLAY_DRAMA, { dId: id, fa: false }];
const [WARNING, LETTER] = [1, 4];
/** Client có hai cách đọc gói này, một JSON đời cũ và một nhị phân; nó dùng cách nhị phân. */
const systemMessage = (type) => (index, ...params) => [S2C.SYSTEM_MESSAGE, new BinaryWriter().ints(type, index, 0).list(params, (w, p) => w.str(p)).int(0).end()];
/** Dòng cảnh báo ngắn tự tắt, và thư hiện thành biểu tượng ở mép dưới màn hình. Câu chữ nằm trong bảng của game, chọn theo index. */
export const warning = systemMessage(WARNING);
export const letter = systemMessage(LETTER);

export const messageBox = (title, tell) => [S2C.MESSAGE_BOX, { title, tell }];

/** Cấp và quyền lợi VIP, theo VipPropertySrvPtl. next: kinh nghiệm cần để lên cấp kế tiếp; perk(mã) trả về giá trị ở cấp hiện tại. */
export function vipProperties({ level, exp, next, perk }) {
  const w = new BinaryWriter().ints(level, level, exp, next, 0);
  const flags = (...types) => { for (const type of types) w.bool(type !== null && perk(type) > 0); };
  const numbers = (...types) => { for (const type of types) w.int(perk(type)); };
  flags(PERK.SKIP_BATTLE);
  numbers(PERK.BUY_VIGOUR, PERK.FORTUNE_CAT, PERK.CAMPAIGN_HP, PERK.GESTURE_FREE);
  flags(PERK.STRENGTHEN_RATE, PERK.STRENGTHEN_CRIT, PERK.WANTED, null, null, null, null); // null: những thứ bản gốc cũng đã bỏ
  w.int(0);
  flags(PERK.CAMPAIGN_CARD);
  numbers(PERK.GESTURE_ROUNDS);
  flags(null, null);
  numbers(PERK.ESCORTS);
  flags(PERK.FAST_SWEEP, PERK.FAST_GESTURE, PERK.PET_TRAIN);
  numbers(PERK.PET_TRAIN);
  flags(PERK.FAST_FORGE);
  numbers(PERK.ELITE_RESETS, PERK.CAMPAIGN_RESETS);
  flags(PERK.AUTO_GUILD, PERK.CHEER);
  numbers(PERK.ARENA_FAME);
  flags(PERK.SLOT);
  numbers(PERK.ARENA_HP, PERK.TOWER_HP, PERK.TOWER_RESETS);
  flags(PERK.TOWER_AUTO, PERK.PERFECT_INHERIT, PERK.FAST_GEM);
  return [S2C.VIP, w.end()];
}

/** Quà theo cấp VIP. state: 0 chưa đủ cấp, 1 nhận được, 2 đã nhận. */
export const vipPrizes = (prizes, { writeItem }) => [
  S2C.VIP_PRIZES,
  new BinaryWriter().list(prizes, (w, p) => writeAward(w.int(p.rank), p.reward, p.items, writeItem).int(p.state)).end(),
];
