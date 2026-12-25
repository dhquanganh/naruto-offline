import * as Character from '../models/character.model.js';
import { HttpError } from '../utils/http-error.js';
import { bestSet, upgraded } from './best-gear.js';
import { boostWorks } from './boosts.js';
import { EQUIP_SLOTS, propsPower } from './equipment.js';
import { MAX_LEVEL } from './formulas.js';
import { fosterCap } from './foster.js';
import { GATE_COUNT, MAX_RANK } from './gates.js';
import { ALL_POINTS } from './kekkei.js';
import { MAIN_FIGHTER_ID as MAIN } from './messages.js';
import { petPower } from './pets.js';
import { SKILL_LIMITS } from './skill-book.js';
import { plainName } from './text.js';

/** Các hệ thống tạo nên sức mạnh, theo thứ tự phải làm: cấp nhân vật quyết định mức tối đa của bồi dưỡng và cường hóa. */
export const SYSTEMS = ['level', 'ranks', 'skills', 'kekkei', 'gates', 'foster', 'transform', 'gear', 'pets', 'bonds'];
export const GOALS = ['max', 'none', 'best'];
/** Chỉ nâng cho cả nhân vật, không riêng ai. */
const SHARED = new Set(['level', 'skills']);
/** Mỗi món chỉ một người dùng được, nên "cả đội" ở đây là ba người ra trận. */
const LINEUP_ONLY = new Set(['gear', 'pets', 'bonds']);
const STARS = 5;
const BOND_SLOTS = 3;
const LOCKED = -1;

const refuse = (status, code, message) => { throw new HttpError(status, code, message); };

/** Xem và sửa mọi hệ thống sức mạnh của một nhân vật từ trang quản lý. session: phiên thật, hoặc phiên tạm nếu người đó không ở trong game. */
export class PowerDesk {
  constructor(session) {
    Object.assign(this, { session, game: session.game, data: session.game.data, team: session.team });
  }

  // ---- Xem ----

  describe() {
    const { session, team } = this;
    const { kekkei, gates, foster, pets, bonds, transform, arena, character } = session;
    return {
      level: character.level,
      score: team.score,
      members: team.powers().map(({ id, ninja, active, stats, score, shares }) => ({
        id, stats, score, shares,
        kekkei: kekkei.describe(id), gates: gates.ranksOf(id), foster: foster.pointsOf(id), pet: pets.ofFighter(id), bonds: bonds.slotsOf(id),
        talents: ninja.talents.filter((t) => this.data.talents.has(t)).map((t) => ({ id: t, on: active.includes(t) })),
      })),
      fosterCap: fosterCap(character.level),
      stock: { chakra: gates.state.chakra, shards: gates.state.shards },
      transform: { level: transform.state.level, points: transform.state.points, evolved: transform.state.evolved, form: this.#form },
      pets: pets.list(),
      boosts: team.boosts.list().filter(({ boost }) => !this.#isForm(boost.id)).map(({ boost, left }) => ({ id: boost.id, left })),
      arena: { points: arena.state.points, title: arena.titleName },
      lacking: Object.fromEntries([...this.data.bonds.values()].map((bond) => [bond.id, bonds.lacking(bond)])),
    };
  }

  get #forms() { return [...this.data.transforms.forms.values()]; }
  #isForm = (boost) => this.#forms.some((f) => f.boost === boost || f.upgradeBoost === boost);
  /** Mã hình đang biến thành, 0 là hình của mình. */
  get #form() {
    const worn = new Set(this.team.boosts.active.map((b) => b.id));
    return this.#forms.find((f) => worn.has(f.boost) || worn.has(f.upgradeBoost))?.appr ?? 0;
  }

  // ---- Sửa ----

  /** Báo cho client mọi thứ vừa đổi. */
  #sync() {
    const { session, team } = this;
    session.kekkei.send();
    session.gates.sendResources();
    session.pets.send();
    session.bonds.send();
    team.boosts.send();
    session.appearanceMayChange();
    team.refresh();
    session.achievements?.refresh();
  }

  #fighter = (id) => (this.team.has(id) ? id : refuse(404, 'NINJA_NOT_FOUND', 'Nhân vật không có nhẫn giả này'));

  setFighter(id, { kekkei, gates, foster, pet, bonds }) {
    const { session } = this;
    this.#fighter(id);
    if (bonds) this.#checkBonds(bonds);
    if (pet !== undefined && !session.pets.give(pet, id)) refuse(404, 'PET_NOT_FOUND', 'Không có linh thú này');
    if (kekkei) session.kekkei.put([id], kekkei);
    if (gates) session.gates.put([id], gates);
    if (foster) session.foster.put([id], foster);
    if (bonds) session.bonds.put(id, bonds);
    this.#sync();
  }

  #checkBonds(slots) {
    const wanted = slots.filter((s) => s > 0);
    if (slots[0] === LOCKED) refuse(400, 'BAD_BONDS', 'Ô ràng buộc đầu tiên luôn mở');
    if (new Set(wanted).size < wanted.length) refuse(400, 'BAD_BONDS', 'Mỗi ràng buộc chỉ gắn được một lần');
    for (const id of wanted) {
      const bond = this.data.bonds.get(id) ?? refuse(404, 'BOND_NOT_FOUND', 'Không có ràng buộc này');
      const lacking = this.session.bonds.lacking(bond).map((n) => plainName(this.data.ninjas.get(n)?.name ?? `số ${n}`));
      if (lacking.length) refuse(409, 'BOND_LACKING', `${plainName(bond.name)} còn thiếu ${lacking.join(', ')}`);
    }
  }

  /** Những thứ dùng chung: năng lượng và mảnh lõi bát môn, biến hình, điểm đấu trường. */
  setShared({ chakra, shards, transform, form, arena }) {
    const { session } = this;
    if (form !== undefined && form !== 0 && !this.data.transforms.forms.has(form)) refuse(404, 'FORM_NOT_FOUND', 'Không có hình này');
    if (form !== undefined && session.battle) refuse(409, 'IN_BATTLE', 'Nhân vật đang đánh nhau, đợi xong trận rồi đổi hình');
    if (chakra !== undefined || shards !== undefined) session.gates.stock({ ...(chakra !== undefined && { chakra }), ...(shards !== undefined && { shards }) });
    const worn = this.#form;
    const evolves = worn && !session.battle && transform?.evolved?.includes(worn);
    if (transform) session.transform.put(transform);
    if (form !== undefined) session.transform.become(form);
    else if (evolves) session.transform.become(worn); // hình đang mang vừa tiến hóa thì đổi sang bản mạnh hơn
    if (arena !== undefined) session.arena.put(arena);
    this.#sync();
  }

  // ---- Chuồng linh thú ----

  #kind = (kind) => this.data.pets.kinds.get(kind) ?? refuse(404, 'PET_NOT_FOUND', 'Không có loài linh thú này');

  addPet({ kind, level, wearer = 0 }) {
    const { pets } = this.session;
    const rows = this.#kind(kind);
    if (wearer) this.#fighter(wearer);
    if (pets.isFull) refuse(409, 'PETS_FULL', 'Chuồng linh thú đã đầy, hãy bỏ bớt một con');
    const uid = pets.adopt({ kind, level: Math.min(rows.length, level) });
    if (wearer) pets.give(uid, wearer);
    this.#sync();
  }

  setPet(uid, { kind, level }) {
    if (kind) this.#kind(kind);
    if (!this.session.pets.alter(uid, { kind, level })) refuse(404, 'PET_NOT_FOUND', 'Không có linh thú này');
    this.#sync();
  }

  removePet(uid) {
    if (!this.session.pets.release(uid)) refuse(404, 'PET_NOT_FOUND', 'Không có linh thú này');
    this.#sync();
  }

  // ---- Bùa và danh hiệu ----

  addBoost(id) {
    if (!boostWorks(this.data.boosts.get(id)) || this.data.boosts.get(id).retired || this.#isForm(id)) refuse(404, 'BOOST_NOT_FOUND', 'Không có bùa này, hoặc nó không có tác dụng ở bản offline');
    this.team.boosts.use(id, { force: true });
    this.#sync();
  }

  removeBoost(id) {
    if (!this.team.boosts.clear(id)) refuse(404, 'BOOST_NOT_FOUND', 'Bùa này đã hết');
    this.#sync();
  }

  // ---- Thiên phú ----

  /** Thêm những người còn thiếu, nâng họ tới bậc cần có và nâng huyết kế, để thiên phú của một người bật hết. Trả về số thiên phú vẫn chưa bật được. */
  unlockTalents(id) {
    const { team, session, data, game: { recruitable } } = this;
    const { familyOf, stepOf } = recruitable;
    const talents = team.recordOf(this.#fighter(id)).talents.map((t) => data.talents.get(t)).filter(Boolean);
    const needs = talents.flatMap((t) => t.needs).filter(recruitable.canUse);
    team.grant(needs.map(familyOf).map((root) => (recruitable.canUse(root) ? root : needs.find((n) => familyOf(n) === root))));
    const wanted = new Map(); // gốc -> bậc cao nhất cần có
    for (const need of needs) if (stepOf(need) >= stepOf(wanted.get(familyOf(need)) ?? 0)) wanted.set(familyOf(need), need);
    team.changeRanks((own) => (stepOf(wanted.get(familyOf(own)) ?? 0) > stepOf(own) ? wanted.get(familyOf(own)) : own));
    const now = team.has(id) ? id : [...team.owned].find((own) => familyOf(own) === familyOf(id));
    const level = Math.max(0, ...talents.map((t) => t.kekkei));
    if (session.kekkei.levelOf(now) < level) session.kekkei.put([now], { level, skills: ALL_POINTS });
    this.#sync();
    const ninja = team.recordOf(now);
    return { off: ninja.talents.filter((t) => data.talents.has(t)).length - session.talents.activeOf(now, ninja).length };
  }

  // ---- Nâng hết mức hoặc xóa hết, cho một người hay cả đội ----

  /** goal: 'max', 'none', hoặc 'best' (chỉ với trang bị: thay luôn bằng bộ mạnh nhất). who: mã một người, bỏ trống là cả đội. */
  setAll({ goal, systems = SYSTEMS, who }) {
    const { team } = this;
    let one = who && this.#fighter(who);
    const wanted = SYSTEMS.filter((s) => systems.includes(s) && !(one && SHARED.has(s)));
    for (const system of wanted) {
      // Thăng hạng thì người đó đổi mã.
      if (one && !team.has(one)) one = [...team.owned].find((id) => this.game.recruitable.familyOf(id) === this.game.recruitable.familyOf(who));
      const ids = one ? [one] : LINEUP_ONLY.has(system) ? team.formation.filter(Boolean) : team.everyone;
      this.#apply[system](ids, goal !== 'none', goal);
    }
    this.#sync();
    return one ? { who: one } : {};
  }

  #apply = {
    level: (_, isMax) => {
      const { character } = this.session;
      if (!isMax || character.level === MAX_LEVEL) return; // hạ cấp thì sửa ở mục Nhân vật
      Object.assign(character, { level: MAX_LEVEL, exp: 0 });
      Character.saveProgress(character);
      this.session.sendProgress();
    },
    ranks: (ids, isMax) => {
      const { recruitable } = this.game;
      this.team.changeRanks((id) => (isMax ? recruitable.stepsFrom(id).findLast(recruitable.canUse) : recruitable.stepsFrom(recruitable.familyOf(id)).find(recruitable.canUse)), ids.filter((id) => id !== MAIN));
    },
    skills: (_, isMax) => {
      for (const [kind, limits] of Object.entries(SKILL_LIMITS)) limits.forEach(({ min, max }, slot) => this.team.book.setLevel(kind, slot, isMax ? max : min));
      this.team.sendSkills();
    },
    kekkei: (ids, isMax) => this.session.kekkei.put(ids, { level: isMax ? this.session.kekkei.maxLevel : 0, skills: ALL_POINTS }),
    gates: (ids, isMax) => this.session.gates.put(ids, Array(GATE_COUNT).fill(isMax ? MAX_RANK + 1 : 0)),
    foster: (ids, isMax) => this.session.foster.put(ids, Array(4).fill(isMax ? fosterCap(this.session.character.level) : 0)),
    transform: (ids, isMax) => {
      if (ids.includes(MAIN)) this.session.transform.put({ level: isMax ? this.session.transform.maxLevel : 1, evolved: isMax ? this.#forms.map((f) => f.appr) : [] });
    },
    gear: (ids, isMax, goal) => { for (const id of ids) this.#gear(id, isMax, goal === 'best'); },
    pets: (ids, isMax) => { for (const id of ids) this.#pet(id, isMax); },
    bonds: (ids, isMax) => this.#bonds(ids, isMax),
  };

  /** Đồ đang mặc thì nâng hết mức, ô trống thì mặc món mạnh nhất. replace: thay cả những món đang mặc. */
  #gear(id, isMax, replace) {
    const { inventory } = this.team;
    const { level } = this.session.character;
    const worn = inventory.wornBy(id);
    const wear = (entry, changes) => {
      Object.assign(entry, changes, { refined: null });
      inventory.changed(entry);
    };
    if (!isMax) {
      for (const entry of worn) wear(entry, { level: 0, quality: Math.min(...entry.item.qualities), gems: [] });
      return;
    }
    const best = replace || worn.length < EQUIP_SLOTS ? bestSet(this.team, id, level, this.data) : [];
    for (let slot = 0; slot < EQUIP_SLOTS; slot += 1) {
      const own = worn.find((e) => e.pos === slot);
      const item = own && !(replace && best[slot] && best[slot] !== own.item) ? own.item : best[slot];
      if (!item) continue;
      if (item === own?.item) wear(own, upgraded(item, Math.max(own.level, level), this.data));
      else if (inventory.bagFull) refuse(409, 'BAG_FULL', 'Túi đang đầy nên chưa đổi đồ được, hãy xóa bớt vài món');
      else inventory.dressNew(item, id, upgraded(item, level, this.data));
    }
  }

  #pet(id, isMax) {
    const { pets } = this.session;
    const { kinds, skills } = this.data.pets;
    const familyOf = (kind) => Math.floor(kind / 1000);
    const top = (kind) => { const best = familyOf(kind) * 1000 + STARS; return { kind: kinds.has(best) ? best : kind, level: kinds.get(kinds.has(best) ? best : kind).length }; };
    if (!isMax) return void pets.give(0, id);
    const own = pets.list().find((p) => p.wearer === id);
    if (own) return void pets.alter(own.id, top(own.kind));
    const taken = new Set(pets.list().filter((p) => p.wearer).map((p) => familyOf(p.kind)));
    const ranked = [...kinds.keys()].filter((kind) => kinds.get(kind)[0].needLevel <= this.session.character.level && this.game.art.canShowPet(kinds.get(kind)[0].appr))
      .map((kind) => ({ kind, power: petPower(kinds.get(kind).at(-1), skills) })).sort((a, b) => b.power - a.power);
    const { kind } = ranked.find((p) => !taken.has(familyOf(p.kind))) ?? ranked[0] ?? {};
    if (!kind) return undefined; // chưa tới cấp nuôi linh thú
    const idle = pets.list().find((p) => !p.wearer && familyOf(p.kind) === familyOf(kind));
    if (!idle && pets.isFull) refuse(409, 'PETS_FULL', 'Chuồng linh thú đã đầy, hãy bỏ bớt một con');
    const uid = idle ? idle.id : pets.adopt(top(kind));
    if (idle) pets.alter(uid, top(kind));
    return void pets.give(uid, id);
  }

  /** Chia các ràng buộc đã đủ người, mạnh nhất cho người đứng đầu đội hình. */
  #bonds(ids, isMax) {
    const { bonds } = this.session;
    for (const id of ids) bonds.put(id, isMax ? [0, 0, 0] : [0, LOCKED, LOCKED]);
    if (!isMax) return;
    const free = [...this.data.bonds.values()].filter((b) => !bonds.lacking(b).length && bonds.isFree(b)).sort((a, b) => propsPower(b.props) - propsPower(a.props)).map((b) => b.id);
    for (const id of ids) bonds.put(id, Array.from({ length: BOND_SLOTS }, () => free.shift() ?? 0));
  }
}
