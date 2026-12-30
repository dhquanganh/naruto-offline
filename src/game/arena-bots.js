import { ENEMY_BATTLE_ID } from './battle/battle.js';
import { upgraded } from './best-gear.js';
import { Bonds } from './bonds.js';
import { isBotBoost } from './boosts.js';
import { BOT_COUNT, ELITE_BOTS, ELITE_NAMES, FIRST_TITLE, META_BOTS, META_NINJAS, META_TEAMS, NAME_HEADS, NAME_TAILS, START_POINTS, TITLE_POINTS } from './data/arena.js';
import { isNewStep } from './data/ladder.js';
import { CUP_POOL, cupNo, cupShare, holdBack, isCupRank } from './cup-bots.js';
import { ITEM } from './data/tables.js';
import { gemAt, ordinaryGem } from './equipment.js';
import { Features } from './features.js';
import { MAX_LEVEL, battleScore, ninjaStats } from './formulas.js';
import { Foster, fosterCap } from './foster.js';
import { mixedSet, redPieces } from './gear-mix.js';
import { Gates, MAX_RANK, gateLimit } from './gates.js';
import { Kekkei } from './kekkei.js';
import { MAIN_FIGHTER_ID as MAIN } from './messages.js';
import { Pets, petPower } from './pets.js';
import { PowerDesk, SYSTEMS } from './power-desk.js';
import { sideOf } from './rivals.js';
import { ART_SLOT_LEVELS, SKILL_LIMITS, UNLOCKED } from './skill-book.js';
import { Team } from './team.js';
import { Transform } from './transform.js';

const HEROES = 6;
const LOWEST_LEVEL = 22;
const LEAD = 5; // người đứng cuối vẫn hơn người mới chừng này điểm
const EQUIP_SLOTS = 6;
const PET_CHOICES = 6; // chọn ngẫu nhiên trong mấy loài ngang sức, để các bot cùng cấp không giống hệt nhau
const FOREVER = Number.MAX_SAFE_INTEGER;
const MATES = 2;
const THIRD_ART_FROM = 40; // từ cấp này bot đã mở ô cấm thuật thứ ba
const RANKS_BELOW = 2; // đồng đội có thể kém người giỏi nhất chiêu mộ được chừng này hạng, rồi nâng lên cho bằng sức
/** Tên một bot luôn nằm trong giới hạn này, mã thì có dạng bot-<hạng>. */
const guidOf = (rank) => `bot-${rank}`;

/** Bộ sinh số ngẫu nhiên có hạt giống: mỗi hạng luôn ra đúng một người. */
export function seeded(seed) {
  let a = seed * 2_654_435_761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Mọi cách ghép tên, xáo theo một thứ tự cố định để không ai trùng tên ai. */
function shuffledNames() {
  const random = seeded(BOT_COUNT);
  return NAME_HEADS.flatMap((head) => NAME_TAILS.map((tail) => ({ name: `${head} ${tail}`, order: random() }))).filter((n) => !ELITE_NAMES.includes(n.name)).sort((a, b) => a.order - b.order).map((n) => n.name);
}

/** Điểm của người đứng thứ rank: càng lên cao càng cách xa nhau. */
export function pointsOf(rank) {
  if (isCupRank(rank)) return pointsOf(1 + Math.round((1 - cupShare(rank)) * 100)); // danh hiệu ngang với người đứng gần đầu bảng
  const climb = (BOT_COUNT - rank) / (BOT_COUNT - 1);
  return Math.round(START_POINTS + LEAD + 4500 * climb ** 2.2 + (rank <= ELITE_BOTS ? 200 * (ELITE_BOTS + 1 - rank) : 0));
}
export const titleOf = (points) => FIRST_TITLE + TITLE_POINTS.findLastIndex((from) => points >= from);

/**
 * Sức của người đứng thứ rank.
 * level: cấp; growth: đã nâng cấp được bao nhiêu phần của mọi thứ (0 tới 1). Mười người đầu thì nâng hết mức mọi hệ thống, xem #perfect.
 * Không ai được cộng thẳng chỉ số: bot có gì thì người chơi cũng kiếm được thứ đó.
 */
export function profileOf(rank) {
  if (rank <= ELITE_BOTS || isCupRank(rank)) return { level: MAX_LEVEL, growth: 1 };
  const climb = (BOT_COUNT - rank) / (BOT_COUNT - 1);
  return { level: Math.round(LOWEST_LEVEL + (MAX_LEVEL - LOWEST_LEVEL - 1) * climb ** 0.85), growth: 0.85 * climb ** 2.2 };
}

/** Kho dữ liệu trong bộ nhớ, để một bot dùng được đúng những lớp của người chơi mà không đụng tới database. */
function memoryStores({ ninjas, formation, skills, items, boosts, features }) {
  const nothing = () => {};
  let serial = items.length; // mỗi món phải có mã riêng, client phân biệt các món theo mã
  return {
    team: { listNinjas: () => ninjas, getFormation: () => formation, listSkills: () => skills, saveFormation: nothing, saveSkill: nothing, addNinja: nothing, removeNinja: nothing, replaceNinja: nothing },
    items: { list: () => items, insert: () => (serial += 1), update: nothing, remove: nothing },
    boosts: { list: () => boosts, save: nothing, remove: nothing },
    features: { list: () => new Map(Object.entries(features)), save: nothing },
  };
}

/** Dựng và nhớ các tài khoản bot của đấu trường. Bot dùng đúng nhẫn giả, trang bị, bát môn, linh thú... như người chơi. */
export class ArenaBots {
  #known = new Map();
  #steps = new Map(); // gốc -> các bậc có sẵn trong bảng gốc
  #powers = new Map(); // cấp -> (bậc -> lực chiến khi chưa nâng gì)
  #names = new Map();

  constructor(game) {
    this.game = game;
    const { data, recruitable } = game;
    this.partners = recruitable.list.filter((id) => recruitable.familyOf(id) === id);
    this.gemFamilies = [...new Set([...data.items.values()].filter((i) => i.type === ITEM.GEM && ordinaryGem(i.prop.type)).map((i) => i.family))];
    this.equips = [...data.items.values()].filter((i) => i.type === ITEM.EQUIP);
    this.names = shuffledNames();
    for (let rank = 1; rank <= BOT_COUNT; rank += 1) this.#names.set(this.#nameOf(rank), rank);
  }

  /** Tên theo hạng, không cần dựng cả đội của bot. */
  nameOf = (rank) => this.#nameOf(rank);
  #nameOf = (rank) => (rank <= ELITE_BOTS ? ELITE_NAMES[rank - 1] : this.names[isCupRank(rank) ? this.names.length - CUP_POOL + cupNo(rank) : rank - 1]);

  size = BOT_COUNT;

  rankOfGuid(guid) {
    const rank = Number(/^bot-(\d+)$/.exec(guid)?.[1]);
    return (rank >= 1 && rank <= BOT_COUNT) || (isCupRank(rank) && cupNo(rank) < CUP_POOL) ? rank : 0;
  }
  rankOfName = (name) => this.#names.get(name) ?? 0;

  get(rank) {
    if (!this.#known.has(rank)) {
      this.#known.set(rank, this.#build(rank, rank <= ELITE_BOTS ? this.#eliteSeeds[rank - 1] : rank));
      if (isCupRank(rank)) this.#names.set(this.#nameOf(rank), rank);
    }
    return this.#known.get(rank);
  }

  /** Buff vừa đổi ở trang quản lý. */
  forget() {
    this.#known.clear();
    this.eliteSeeds = null;
  }

  /** Mười người đầu đều đã nâng hết mức, chỉ khác nhau ở đồng đội, linh thú, hình biến thân: ai mạnh hơn thì đứng trên. */
  get #eliteSeeds() {
    this.eliteSeeds ??= Array.from({ length: ELITE_BOTS }, (_, i) => ({ seed: i + 1, score: this.#build(ELITE_BOTS, i + 1).score })).sort((a, b) => b.score - a.score).map((e) => e.seed);
    return this.eliteSeeds;
  }

  #build(rank, seed) {
    const random = seeded(seed);
    const { data } = this.game;
    const profile = profileOf(rank);
    const { level } = profile;
    const heroId = 1 + Math.floor(random() * HEROES);
    const points = pointsOf(rank);
    const isCup = isCupRank(rank);
    const isElite = rank <= ELITE_BOTS || isCup;
    const anyMeta = () => META_NINJAS[Math.floor(random() * META_NINJAS.length)];
    const mates = this.#mates(profile, random, isCup ? [...new Set([anyMeta(), anyMeta()])] : isElite ? META_TEAMS[seed - 1] : rank <= META_BOTS ? [anyMeta()] : []);
    const members = [MAIN, ...mates];
    const character = { id: guidOf(rank), name: this.#nameOf(rank), heroId, sex: (heroId - 1) % 2, level, exp: 0, vipExp: 0, silver: 0, gold: 0, gift: 0, fame: 0, arcana: 0, cards: 0, points: 0, tribute: 0, vigour: 0 };
    const transform = this.#transform(profile, random);
    const stores = memoryStores({
      ninjas: mates,
      formation: [MAIN, ...mates, 0, 0].slice(0, 3),
      skills: this.#skills(profile, random),
      items: (isElite ? [] : members.flatMap((id) => this.#gear(id, profile, random, heroId))).map((e, i) => ({ ...e, id: i + 1, count: 1, place: 'worn', refined: null })),
      boosts: [titleOf(points), ...this.#boostsOf(rank, random), transform.boost].filter((id) => data.boosts.has(id)).map((id) => ({ id, endsAt: FOREVER })),
      features: { [UNLOCKED]: level >= THIRD_ART_FROM, transform: transform.state, gates: this.#gates(members, profile), foster: this.#foster(members, profile), pets: this.#pets(members, profile, random), bonds: this.#bonds(members, profile, random) },
    });
    const session = { character, game: this.game, stores, story: null, activity: null, send() {}, notify() {}, sendProgress() {}, appearanceMayChange() {} };
    session.features = new Features(character.id, { store: stores.features });
    session.gates = new Gates(session);
    session.team = new Team(session, stores.team);
    session.transform = new Transform(session);
    session.foster = new Foster(session);
    session.pets = new Pets(session);
    session.bonds = new Bonds(session, { free: true });
    if (isElite) this.#perfect(session, isCup ? cupShare(rank) : 1);
    if (isCup) holdBack(session, cupShare(rank));
    const hero = data.ninjas.get(heroId);
    return { rank, guid: character.id, name: character.name, sex: character.sex, level, points, hero, appr: session.transform.form?.appr ?? hero.appr, score: session.team.members.reduce((sum, m) => sum + battleScore(m.stats), 0), session };
  }

  /** growth: sau đó sẽ hạ xuống còn chừng nào, để chọn cách phối đồ cho hợp. Nâng hết mức mọi hệ thống, như nút "Nâng tất cả" ở trang quản lý: đồng đội SSS+50, bộ đồ mạnh nhất, huyết kế, bát môn, bồi dưỡng, linh thú, ràng buộc. */
  #perfect(session, growth) {
    session.kekkei = new Kekkei(session);
    const desk = new PowerDesk(session);
    desk.setAll({ goal: 'best', systems: SYSTEMS.filter((s) => s !== 'gear') });
    const { team, character: { level, heroId } } = session;
    const { data } = this.game;
    for (const id of team.formation.filter(Boolean)) {
      const set = mixedSet(this.#who(id, heroId), { level, growth }, data);
      if (set) for (const item of set) team.inventory.dressNew(item, id, upgraded(item, level, data));
      else desk.setAll({ goal: 'best', systems: ['gear'], who: id }); // bộ file game không có đủ đồ đỏ
    }
    team.refresh();
  }

  #who = (id, heroId) => (id === MAIN ? { heroId } : { family: this.#key(id) });

  /** Mã các bùa của một bot, theo phần Buff của bot ở trang quản lý. Hai bùa cùng loại thì giữ cái cấp cao hơn, như khi người chơi dùng. */
  #boostsOf(rank, random) {
    const { arena, cupBuffs, cupByShare } = this.game.settings.get('bots');
    if (!isCupRank(rank)) return this.#strongest(arena.filter((r) => r.from <= rank && rank <= r.to).flatMap((r) => r.buffs));
    return this.#strongest(cupBuffs).filter(() => !cupByShare || random() < cupShare(rank));
  }

  #strongest(ids) {
    const { items, boosts } = this.game.data;
    const all = ids.map((id) => boosts.get(items.get(id)?.boost)).filter(isBotBoost);
    return [...Map.groupBy(all, (b) => b.kind).values()].map((same) => same.reduce((best, b) => (b.level > best.level ? b : best)).id);
  }

  /** Lực chiến của một bot nếu có những bùa này, và nếu không có bùa nào, để xem trước ở trang quản lý. */
  sample(rank, ids) {
    const { name, session: { team } } = this.get(rank);
    const { boosts } = team;
    const own = boosts.active;
    const granted = new Set(this.#boostsOf(rank));
    const kept = own.filter((b) => !granted.has(b.id));
    const scoreWith = (active) => { boosts.active = active; team.refresh(); return Math.round(team.score); };
    const plain = scoreWith(kept);
    const buffed = scoreWith([...kept, ...this.#strongest(ids).map((id) => ({ id, endsAt: FOREVER }))]);
    scoreWith(own);
    return { name, plain, buffed };
  }

  /** Các bậc của một nhẫn giả trong bảng gốc: sức của bot đã cân theo thang này, không tính các bậc dựng thêm. */
  #stepsOf(root) {
    const { recruitable } = this.game;
    if (!this.#steps.has(root)) this.#steps.set(root, recruitable.stepsFrom(root).filter((id) => !isNewStep(id) && recruitable.canUse(id)));
    return this.#steps.get(root);
  }

  #powerOf(id, level) {
    if (!this.#powers.has(level)) this.#powers.set(level, new Map());
    const known = this.#powers.get(level);
    if (!known.has(id)) known.set(id, battleScore(ninjaStats(this.game.data.ninjas.get(id), level)));
    return known.get(id);
  }

  /**
   * Hai đồng đội. first: những người chắc chắn có mặt, nếu bảng của game có họ. Còn lại chọn đều trong mọi người mà cấp này chiêu mộ được, trừ những
   * người kém quá xa. Ai cũng được nâng tới bậc có sức ngang nhau, nên đội hình khác nhau mà bot cùng hạng vẫn ngang sức.
   */
  #mates({ level, growth }, random, first) {
    const { ninjas, recruits } = this.game.data;
    const known = this.partners.filter((id) => (recruits.get(id)?.level ?? 0) <= level);
    known.sort((a, b) => ninjas.get(b).rank - ninjas.get(a).rank || (recruits.get(b).level - recruits.get(a).level));
    const powerOf = (id) => this.#powerOf(id, level);
    // Mức sức cần có: người đứng giữa trong nhóm mạnh nhất, nâng tới bậc hợp với mức nâng cấp.
    const best = known.slice(0, Math.round(6 + 10 * (1 - growth))).map((id) => { const steps = this.#stepsOf(id); return powerOf(steps[Math.round(growth * (steps.length - 1))]); }).sort((a, b) => a - b);
    const target = best[Math.floor(best.length / 2)];
    const nearest = (id) => this.game.recruitable.stepsFrom(id).filter((step) => this.game.recruitable.canUse(step) && (recruits.get(step)?.level ?? 0) <= level)
      .map((step) => ({ step, gap: Math.abs(powerOf(step) - target) })).reduce((a, b) => (b.gap < a.gap ? b : a)).step;
    const top = ninjas.get(known[0])?.rank ?? 0;
    const near = known.filter((id) => ninjas.get(this.#stepsOf(id).at(-1)).rank >= top - RANKS_BELOW);
    const pool = near.length < MATES ? [...known] : near;
    const mates = first.filter((id) => known.includes(id));
    while (mates.length < MATES && pool.length) {
      const [id] = pool.splice(Math.floor(random() * pool.length), 1);
      if (!mates.includes(id)) mates.push(id);
    }
    return mates.map(nearest);
  }

  /** Kỹ năng và cấm thuật. Mỗi bot mang những cấm thuật khác nhau, đủ số ô mà cấp đó mở được. */
  #skills({ level, growth }, random) {
    const entries = ['skill', 'art'].flatMap((kind) => SKILL_LIMITS[kind].map(({ min, max }, slot) => {
      const wanted = Math.round(max * Math.max(growth, Math.min(1, level / (MAX_LEVEL * 1.6))));
      return { kind, slot, level: kind === 'art' && level < 15 + slot * 5 ? 0 : Math.max(min, wanted), nodes: 0, equipped: -1 };
    }));
    const arts = entries.filter((e) => e.kind === 'art' && e.level > 0);
    const slots = ART_SLOT_LEVELS.filter((from) => level >= from).length + Number(level >= THIRD_ART_FROM);
    for (let slot = 0; slot < slots && arts.length; slot += 1) arts.splice(Math.floor(random() * arts.length), 1)[0].equipped = slot;
    return entries;
  }

  /** Sáu món đồ tốt nhất hợp với cấp và mức nâng cấp. */
  #gear(wearer, { level, growth }, random, heroId) {
    const red = redPieces(this.#who(wearer, heroId), { level, growth }, this.game.data);
    const tier = 1 + Math.floor(growth * 4.99);
    const worn = [];
    const pieces = growth < 0.002 ? 3 : growth < 0.01 ? 4 : growth < 0.03 ? 5 : EQUIP_SLOTS; // người mới chưa đủ đồ
    for (let slot = 0; slot < pieces; slot += 1) {
      const usable = this.equips.filter((i) => i.slot === slot && i.useLevel <= level);
      const pool = usable.filter((i) => i.tier === tier).length ? usable.filter((i) => i.tier === tier) : usable;
      if (!pool.length) continue;
      const best = Math.max(...pool.map((i) => i.useLevel));
      const choices = pool.filter((i) => i.useLevel === best);
      const item = red.get(slot) ?? choices[Math.floor(random() * choices.length)];
      const sockets = Math.round((item.sockets ?? 0) * Math.min(1, growth * 1.3));
      worn.push({
        itemId: item.id, wearer, pos: slot, level: Math.round(level * (0.3 + 0.7 * growth)),
        quality: item.qualities[Math.floor(growth * (item.qualities.length - 0.01))] ?? 0, gems: this.#gems(sockets, 1 + Math.round(growth * 11), random),
      });
    }
    return worn;
  }

  #gems(count, gemLevel, random) {
    const families = [...this.gemFamilies];
    const picked = Array.from({ length: Math.min(count, families.length) }, () => families.splice(Math.floor(random() * families.length), 1)[0]);
    return picked.map((family) => gemAt(this.game.data, family, gemLevel)?.id).filter(Boolean);
  }

  #key = (id) => this.game.recruitable.familyOf(id);

  #gates(members, { level, growth }) {
    const open = gateLimit(level);
    const rank = Math.round(growth * MAX_RANK);
    const own = Object.fromEntries(Array.from({ length: open }, (_, pos) => [pos, [rank, 0]]));
    return { chakra: 0, shards: 0, gates: Object.fromEntries(members.map((id) => [this.#key(id), own])), crystals: [], refiners: [true, false, false, false], serial: 0 };
  }

  #foster(members, { level, growth }) {
    const points = Math.round(fosterCap(level) * growth);
    return Object.fromEntries(members.map((id) => [this.#key(id), [points, points, points, points]]));
  }

  #transform({ level, growth }, random) {
    const { levels, forms } = this.game.data.transforms;
    const reached = Math.max(1, Math.round(levels.length * growth * (level / MAX_LEVEL)));
    const open = [...forms.values()].filter((f) => f.level <= reached && f.cost > 0).slice(-5);
    const form = growth > 0.15 ? open[Math.floor(random() * open.length)] : null;
    return { state: { level: reached, exp: 0, points: 0, cards: {}, evolved: [], ownSkills: false }, boost: form && (growth > 0.5 ? form.upgradeBoost : form.boost) };
  }

  /** Mọi linh thú có hình, ở mọi số sao và mọi cấp, từ yếu tới mạnh. */
  get #petLadder() {
    this.petLadder ??= [...this.game.data.pets.kinds].filter(([, rows]) => this.game.art.canShowPet(rows[0].appr))
      .flatMap(([kind, rows]) => rows.map((row) => ({ kind, family: Math.floor(kind / 1000), level: row.level, needLevel: rows[0].needLevel, power: petPower(row, this.game.data.pets.skills) })))
      .sort((a, b) => a.power - b.power);
    return this.petLadder;
  }

  /** Từ cấp mở linh thú, ai trong đội cũng mang một con. Sức của thú tăng đều theo cấp bot: vừa đủ cấp thì con yếu nhất, cấp tối đa thì Cửu Vĩ, Bát Vĩ năm sao. */
  #pets(members, { level }, random) {
    const usable = this.#petLadder.filter((p) => p.needLevel <= level);
    if (!usable.length) return { serial: 0, list: [] };
    const [weakest, strongest] = [this.#petLadder[0].power, this.#petLadder.at(-1).power];
    const target = weakest * (strongest / weakest) ** ((level - usable[0].needLevel) / (MAX_LEVEL - usable[0].needLevel));
    // Mỗi loài một con: con mạnh nhất trong mức cho phép. Cấp thấp quá mà chưa đủ ba loài thì thêm con yếu nhất của các loài kế tiếp.
    const suited = new Map(usable.filter((p) => p.power <= target * (1 + 1e-9)).map((p) => [p.family, p]));
    for (const p of usable) if (suited.size < members.length && !suited.has(p.family)) suited.set(p.family, p);
    const best = [...suited.values()].sort((a, b) => a.power - b.power);
    let left = [];
    const list = members.map((id, i) => {
      if (!left.length) left = [...best]; // ít loài hơn số người thì cho trùng
      const from = Math.max(0, left.length - PET_CHOICES);
      const [pet] = left.splice(from + Math.floor(random() * (left.length - from)), 1);
      return { uid: i + 1, kind: pet.kind, level: pet.level, exp: 0, fed: 0, owner: this.#key(id) };
    });
    return { serial: list.length, list };
  }

  #bonds(members, { growth }, random) {
    const ids = [...this.game.data.bonds.keys()];
    const slots = {};
    const active = [];
    const each = Math.floor(growth * 3.2);
    for (const id of members) {
      const own = Array.from({ length: Math.min(3, each, ids.length) }, () => ids.splice(Math.floor(random() * ids.length), 1)[0]);
      active.push(...own);
      slots[this.#key(id)] = [0, 0, 0].map((_, i) => own[i] ?? 0);
    }
    return { active, slots };
  }

  /** Đội ra trận của một bot, đứng bên đối thủ. */
  fighters(rank) {
    return this.get(rank).session.team.battleSpecs({ pvp: true }).map((spec) => ({ ...spec, battleId: ENEMY_BATTLE_ID + spec.battleId }));
  }

  /** Cấm thuật bot mang vào trận. */
  artsOf = (rank) => this.get(rank).session.team.battleArts();

  /** Đội của một bot cho PlayerSession.fight, xem sideOf trong rivals.js. */
  side = (rank) => sideOf(this.get(rank).session);

  /** Cả đội của một bot, để xem thông tin. */
  members = (rank) => this.get(rank).session.team.members;
}
