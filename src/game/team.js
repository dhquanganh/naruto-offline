import * as teamModel from '../models/team.model.js';
import { pay } from '../services/character.service.js';
import { CURRENCY } from './currency.js';
import { Boosts } from './boosts.js';
import { wornEffects } from './equipment.js';
import { battleScore, ninjaStats } from './formulas.js';
import { Inventory } from './inventory.js';
import { loadoutOf } from './loadout.js';
import * as msg from './messages.js';
import { ART_SCROLL, SkillBook } from './skill-book.js';
import * as teamMsg from './team-messages.js';
import { gearBadges, rowBadge, talentBadges } from './battle/badges.js';
import { combine, traitsOf } from './battle/traits.js';
import { plainName } from './text.js';

const MAIN = msg.MAIN_FIGHTER_ID;
const RANK_S = 6;
const HIRED = 'hired';

/** Đồng đội, đội hình và kỹ năng của một người chơi. session lo kết nối và trận đấu. */
export class Team {
  constructor(session, store = teamModel) {
    this.session = session;
    this.character = session.character;
    this.game = session.game;
    this.store = store;
    const { id } = this.character;
    this.book = new SkillBook(this.character, store, session.features);
    this.owned = new Set(store.listNinjas(id));
    this.formation = store.getFormation(id) ?? [MAIN, 0, 0];
    // Bot của đấu trường có kho riêng trong bộ nhớ, người chơi thì dùng database.
    this.inventory = new Inventory(session, session.stores?.items);
    this.boosts = new Boosts(session, { store: session.stores?.boosts });
  }

  // ---- Thông tin từng người ----

  #record = (id) => this.game.data.ninjas.get(id === MAIN ? this.character.heroId : id);
  #name = (id, ninja) => (id === MAIN ? this.character.name : plainName(ninja.name));
  #skillIds = ({ slots }) => slots.map((id, i) => Math.abs(id) + Math.max(0, this.book.levels[i] - 1));

  recordOf = (id) => this.#record(id);
  nameOf = (id) => this.#name(id, this.#record(id));

  /** Từng hệ thống cộng gì cho một người: { bonus: chỉ số cộng thẳng, traits: các túi thiên phú }. Bot không có vài hệ thống. */
  #sourcesOf(id, { active, gear, skills, boost, pvp }) {
    const { gates, kekkei, transform, foster, pets, bonds, arena } = this.session;
    return {
      talents: { traits: [traitsOf(active, this.game.data.talents, pvp).self] },
      gear: { bonus: gear.bonus, traits: [gear.traits] },
      skills: { bonus: skills },
      boosts: { bonus: boost.bonus, traits: [boost.traits] },
      kekkei: { bonus: kekkei?.bonusOf(id), traits: kekkei?.traitsOf(id, pvp) },
      bonds: { bonus: bonds?.bonusOf(id), traits: bonds?.traitsOf(id) },
      pets: { bonus: pets?.bonusOf(id), traits: pets?.traitsOf(id) },
      gates: { bonus: gates?.bonusOf(id) },
      transform: { bonus: transform?.bonusOf(id) },
      foster: { bonus: foster?.bonusOf(id) },
      arena: { bonus: arena?.bonusOf() },
    };
  }

  #total(ninja, sources) {
    const list = Object.values(sources);
    const traits = combine(...list.flatMap((s) => s.traits ?? []));
    return { traits, stats: ninjaStats(ninja, this.character.level, combine(...list.map((s) => s.bonus ?? {})), traits) };
  }

  /** Những phần cả đội dùng chung: tính một lần rồi truyền cho từng người. */
  #shared = () => ({ skills: this.book.bonus, boost: this.boosts.effects(), steps: this.session.talents?.steps });

  /** pvp: trận với bot, có thêm những tác dụng chỉ dành cho đấu người chơi. */
  #parts(id, { skills, boost, steps, pvp = false, worn = this.inventory.wornBy(id) } = {}) {
    const ninja = this.#record(id);
    const active = this.session.talents?.activeOf(id, ninja, steps) ?? ninja.talents; // thiên phú của bot luôn bật
    const gear = wornEffects(worn, this.game.data);
    return { ninja, active, worn, gear, sources: this.#sourcesOf(id, { active, gear, skills, boost, pvp }) };
  }

  #member(id, options = this.#shared()) {
    const { kekkei } = this.session;
    const { ninja, active, worn, gear, sources } = this.#parts(id, options);
    const { traits, stats } = this.#total(ninja, sources);
    return {
      id,
      ninja,
      // Hình trong bảng Nhân vật, Đội hình, Bát môn và ở boss: nhân vật chính đang biến hình thì theo hình mới.
      appr: (id === MAIN && this.session.transform?.form?.appr) || ninja.appr,
      name: this.#name(id, ninja),
      stats,
      skills: this.#skillIds(ninja).filter((_, i) => ninja.slots[i]),
      traits: { self: traits, team: traitsOf(active, this.game.data.talents, options.pvp).team },
      // Chỉ cần khi ra trận nên để thành hàm.
      badges: () => [...talentBadges(active, this.game.data, options.pvp), ...gearBadges(gear.effects, this.game.data), ...(kekkei?.rowsOf(id, options.pvp) ?? []).flatMap((row) => rowBadge(row, this.game.data))],
      worn,
      gates: this.session.gates?.describe(id),
      pet: this.session.pets?.describe(id),
      bonds: this.session.bonds?.describe(id),
      foster: this.session.foster?.pointsOf(id),
    };
  }

  /** Hàm tính lực chiến của một người nếu mặc những món truyền vào. Dùng để thử nhiều bộ đồ, nên những phần không đổi chỉ tính một lần. */
  scorerOf(id) {
    const { ninja, sources } = this.#parts(id, this.#shared());
    return (worn) => {
      const gear = wornEffects(worn, this.game.data);
      return battleScore(this.#total(ninja, { ...sources, gear: { bonus: gear.bonus, traits: [gear.traits] } }).stats);
    };
  }

  /** Sức của mọi người cho trang quản lý. shares: bỏ riêng một hệ thống thì mất chừng nào lực chiến; active: thiên phú đang bật. */
  powers() {
    const shared = this.#shared();
    return this.everyone.map((id) => {
      const { ninja, active, sources } = this.#parts(id, shared);
      const { stats } = this.#total(ninja, sources);
      const score = battleScore(stats);
      const without = (key) => battleScore(this.#total(ninja, { ...sources, [key]: {} }).stats);
      return { id, ninja, active, stats, score, shares: Object.fromEntries(Object.keys(sources).map((key) => [key, score - without(key)])) };
    });
  }

  get everyone() { return [MAIN, ...this.owned]; }

  /** Mọi người đang có, nhân vật chính đứng đầu. */
  get members() {
    const shared = this.#shared();
    return this.everyone.map((id) => this.#member(id, shared));
  }

  /** Những người ra trận, theo thứ tự vị trí. ids: mã từng người, mặc định là đội hình. */
  battleSpecs({ pvp = false, ids = this.formation } = {}) {
    const { levels } = this.book;
    const shared = { ...this.#shared(), pvp };
    return ids.filter(Boolean).map((id) => {
      const { ninja, name, stats, traits, badges } = this.#member(id, shared);
      const fighter = { ...ninja, ...(id === MAIN && this.session.transform?.fighter(ninja)) };
      return { ...fighter, ...stats, battleId: id, name, level: this.character.level, traits, badges: badges(), loadout: loadoutOf(fighter, this.game, levels), pet: this.session.pets?.inBattle(id) };
    });
  }

  battleArts = () => this.book.equippedArts.filter(Boolean).map((id) => this.game.data.arts.get(id));

  /** Người mạnh nhất trong đội hình gấp mấy lần nhân vật chính khi chưa nâng gì. */
  get strength() {
    const plain = battleScore(ninjaStats(this.#record(MAIN), this.character.level));
    const shared = this.#shared();
    return Math.max(...this.formation.filter(Boolean).map((id) => battleScore(this.#member(id, shared).stats))) / plain;
  }

  /** Lực chiến của những người ra trận. */
  get score() {
    const shared = this.#shared();
    return this.formation.filter(Boolean).reduce((sum, id) => sum + battleScore(this.#member(id, shared).stats), 0);
  }

  // ---- Kỹ năng ----

  sendSkills() {
    const { slots, appr } = this.#record(MAIN);
    const idAt = (entry, level) => Math.abs(slots[entry.slot]) + level - 1;
    const artAt = (entry, level) => this.book.artId({ ...entry, level });
    this.session.send(teamMsg.skillInfo({
      skills: this.book.describe('skill', idAt),
      arts: this.book.describe('art', artAt),
      equipped: this.book.equippedArts,
      appr,
    }));
  }

  #buySkill(step) {
    if (!step || !pay(this.character, { arcana: step.cost })) return;
    step.apply();
    this.refresh();
    this.sendSkills();
    this.session.story?.happened('skill');
  }

  openNode = ({ fid, sl, unique }) => this.#buySkill(this.book.nextNode(unique ? 'art' : 'skill', fid, sl));
  upgradeSkill = ({ fid, unique }) => this.#buySkill(this.book.nextLevel(unique ? 'art' : 'skill', fid));

  /** Mở ô cấm thuật thứ ba bằng một Cuộn Phong ấn Kinjutsu. Trả về lý do nếu không mở được. */
  openArtSlot() {
    const { book, inventory } = this;
    if (!book.canOpenSlot) return 'Phải mở hai ô đầu trước: ô thứ nhất ở cấp 15, ô thứ hai ở cấp 25.';
    if (book.hasExtraSlot) return 'Ô này đã mở rồi.';
    if (!inventory.count(ART_SCROLL)) return 'Cần một Cuộn Phong ấn Kinjutsu, có bán ở Cửa hàng.';
    inventory.take(ART_SCROLL, 1);
    book.openSlot();
    this.sendSkills();
    return null;
  }

  equipArt({ fid, skillIdx }) {
    this.book.equipArt(fid, skillIdx);
    this.sendSkills(); // gửi lại cả khi không hợp lệ, để client trả hình về chỗ cũ
  }

  // ---- Đội hình ----

  setFormation({ fightid, pos }) {
    if (!(pos >= 0 && pos < this.formation.length) || !this.has(fightid)) return;
    const from = this.formation.indexOf(fightid);
    const replaced = this.formation[pos];
    // Nhân vật chính luôn ở trong đội: bị thay chỗ thì chuyển sang ô trống, hết ô thì không cho thay.
    const free = from >= 0 ? from : this.formation.findIndex((id, i) => !id && i !== pos);
    if (replaced === MAIN && fightid !== MAIN && free < 0) return;
    if (from >= 0) this.formation[from] = 0;
    this.formation[pos] = fightid;
    if (from >= 0) this.formation[from] = replaced === fightid ? fightid : replaced;
    else if (replaced === MAIN) this.formation[free] = MAIN;
    this.#saveFormation();
    this.session.send(teamMsg.formationSet());
  }

  unsetFormation({ fightid }) {
    const pos = this.formation.indexOf(fightid);
    if (pos < 0 || fightid === MAIN) return;
    this.formation[pos] = 0;
    this.#saveFormation();
    this.session.send(teamMsg.formationUnset());
  }

  has = (id) => id === MAIN || this.owned.has(id);

  #saveFormation() {
    this.store.saveFormation(this.character.id, this.formation);
    this.session.send(msg.formationInfo(this.formation));
  }

  // ---- Chiêu mộ và thăng cấp ----

  /** Số đồng đội từ hạng C, B, A, S trở lên. */
  countByRank() {
    const ranks = [...this.owned].map((id) => this.#record(id).rank);
    return [3, 4, 5, RANK_S].map((rank) => ranks.filter((r) => r >= rank).length);
  }

  #nextOf(id) {
    const next = this.game.data.upgrades.get(id);
    return next && this.game.recruitable.canUse(next) ? next : 0;
  }

  /** Đã qua phó bản tinh anh mà người này yêu cầu chưa. */
  #hasUnlocked(id) {
    const elite = this.game.data.recruits.get(id)?.elite;
    return !elite || Boolean(this.session.elites?.hasPassed(elite));
  }

  /** Vừa qua một phó bản tinh anh lần đầu: báo ai chiêu mộ được thêm. */
  eliteUnlocked(elite) {
    const id = this.game.recruitable.list.find((n) => this.game.data.recruits.get(n).elite === elite);
    if (!id) return;
    this.sendRecruits();
    this.session.notify('Đồng đội mới', `${plainName(this.#record(id).name)} đã có thể chiêu mộ, trong bảng Đội hình.`);
  }

  /** Một nhẫn giả trong bảng chiêu mộ. owned: đang ở trong đội. */
  recruitEntry = (id, owned) => {
    const ninja = this.#record(id);
    const skills = ninja.slots.map((s, i) => ({ id: Math.abs(s), level: this.book.levels[i] })).filter((s) => s.id);
    const next = owned && id !== MAIN ? this.#nextOf(id) : 0;
    return { id, school: ninja.school, owned, next: this.session.knowsStep?.(next) === false ? 0 : next, unlocked: this.#hasUnlocked(id), skills };
  };

  sendRecruits() {
    const families = new Set([...this.owned].map(this.game.recruitable.familyOf));
    const listed = this.game.recruitable.list.filter((id) => !families.has(id));
    const entry = this.recruitEntry;
    const mates = [...this.owned].map((id) => entry(id, true));
    const available = listed.map((id) => entry(id, false));
    const upgraded = mates.filter((n) => n.next).map((n) => entry(n.next, false));
    this.session.send(teamMsg.ninjaCatalog([...mates, ...upgraded, ...available]));
    this.session.send(teamMsg.recruitList(this.countByRank(), [entry(MAIN, true), ...mates, ...available], this.session.club?.waits()));
  }

  /** Trừ mọi thứ mà bảng dữ liệu yêu cầu. Trả về false nếu chưa đủ điều kiện. */
  #payFor(id) {
    const need = this.game.data.recruits.get(id);
    const ranks = this.countByRank();
    if (!need || this.character.level < need.level || !this.#hasUnlocked(id)) return false;
    if (Object.entries(need.owned).some(([rank, count]) => ranks[rank - 3] < count)) return false;
    if (!need.requires.every((r) => [...this.owned].some((id) => this.game.recruitable.covers(id, r)))) return false;
    if (!need.items.every((i) => this.inventory.count(i.id) >= i.count)) return false;
    const costs = {};
    for (const { type, amount } of need.costs) {
      if (!CURRENCY[type]) return false;
      costs[CURRENCY[type]] = (costs[CURRENCY[type]] ?? 0) + amount;
    }
    if (!pay(this.character, costs)) return false;
    for (const i of need.items) this.inventory.take(i.id, i.count);
    return true;
  }

  recruit({ fightid }) {
    const { recruitable } = this.game;
    const family = recruitable.familyOf(fightid);
    if (!recruitable.list.includes(fightid) || [...this.owned].some((id) => recruitable.familyOf(id) === family)) return;
    if (this.#payFor(fightid)) this.#join(fightid);
  }

  /** Thẻ chiêu mộ tức thời: không cần điều kiện. Trả về false nếu đã có người này. */
  recruitNow(id) {
    const { recruitable } = this.game;
    if (!recruitable.canUse(id) || [...this.owned].some((o) => recruitable.familyOf(o) === recruitable.familyOf(id))) return false;
    this.#join(id);
    return true;
  }

  /** Thuê một nhẫn giả trong một thời gian. Trả về false nếu đã có người này. */
  hire(id, ms, now = Date.now()) {
    if (!this.recruitNow(id)) return false;
    this.session.features.set(HIRED, { ...this.session.features.get(HIRED), [id]: now + ms });
    return true;
  }

  /** Cho những người hết hạn thuê rời đội. Túi không đủ chỗ cho đồ của họ thì họ ở lại tới lần kiểm tra sau. */
  endHires(now = Date.now()) {
    const hired = this.session.features.get(HIRED);
    const { familyOf } = this.game.recruitable; // có thể người chơi đã thăng cấp cho họ
    const ended = Object.keys(hired).map(Number).filter((id) => {
      if (hired[id] > now) return false;
      const member = [...this.owned].find((o) => familyOf(o) === familyOf(id));
      return !member || this.dismiss(member);
    });
    if (!ended.length) return;
    this.session.features.set(HIRED, Object.fromEntries(Object.entries(hired).filter(([id]) => !ended.includes(Number(id)))));
    this.session.notify('Hết hạn thuê', `${ended.map((id) => plainName(this.game.data.ninjas.get(id).name)).join(', ')} đã rời đội.`);
  }

  #join(fightid) {
    this.game.herald?.joined(this.character.name, this.game.data.ninjas.get(fightid));
    this.owned.add(fightid);
    this.store.addNinja(this.character.id, fightid);
    this.#joined(fightid);
    const free = this.formation.indexOf(0);
    if (free >= 0 && !this.session.guide?.teachesFormation(fightid)) this.setFormation({ fightid, pos: free });
    this.session.story?.happened('recruit');
    this.session.guide?.check();
  }

  upgrade({ fightid }) {
    const next = this.owned.has(fightid) ? this.#nextOf(fightid) : 0;
    if (!next || !this.#payFor(next)) return;
    const { ninjas } = this.game.data;
    if (ninjas.get(next).rank > ninjas.get(fightid).rank) this.game.herald?.joined(this.character.name, ninjas.get(next));
    const pos = this.#replace(fightid, next);
    this.#joined(next);
    if (pos >= 0) this.#saveFormation();
  }

  /** Đổi một người sang bậc khác của chính người đó, giữ đồ đang mặc và chỗ trong đội hình. Trả về vị trí trong đội hình. */
  #replace(from, to) {
    this.owned = new Set([...this.owned].map((id) => (id === from ? to : id)));
    this.store.replaceNinja(this.character.id, from, to);
    this.inventory.changeWearer(from, to);
    const pos = this.formation.indexOf(from);
    if (pos >= 0) this.formation[pos] = to;
    return pos;
  }

  // ---- Dùng cho trang quản lý: không đòi điều kiện, không hiện thông báo chiêu mộ ----

  /** Thêm nhiều người một lúc, bỏ qua người đã có hoặc không đủ hình. Trả về mã những người vừa thêm. */
  grant(ids) {
    const { canUse, familyOf } = this.game.recruitable;
    const families = new Set([...this.owned].map(familyOf));
    const added = [];
    for (const id of ids) {
      if (!canUse(id) || families.has(familyOf(id))) continue;
      families.add(familyOf(id));
      this.owned.add(id);
      this.store.addNinja(this.character.id, id);
      added.push(id);
    }
    if (added.length) this.#rosterChanged();
    return added;
  }

  /** Trả về false nếu hai mã không phải cùng một người. */
  changeRank(from, to) {
    const { canUse, familyOf } = this.game.recruitable;
    if (!this.owned.has(from) || !canUse(to) || familyOf(from) !== familyOf(to)) return false;
    this.changeRanks(() => to, [from]);
    return true;
  }

  /** Đổi bậc nhiều người một lúc. rankOf: mã hiện tại -> mã mới. Trả về số người được đổi. */
  changeRanks(rankOf, ids = [...this.owned]) {
    const changes = ids.map((id) => [id, rankOf(id)]).filter(([from, to]) => from !== to);
    const moved = changes.map(([from, to]) => this.#replace(from, to));
    if (moved.some((pos) => pos >= 0)) this.#saveFormation();
    this.#rosterChanged();
    return changes.length;
  }

  /** Cho một người rời đội, đồ đang mặc trả về túi. Trả về false nếu túi không đủ chỗ. */
  dismiss(id) {
    const worn = this.inventory.wornBy(id);
    if (worn.length > this.inventory.freeSlots) return false;
    for (const entry of worn) this.inventory.takeOff(entry);
    this.unsetFormation({ fightid: id });
    this.owned.delete(id);
    this.store.removeNinja(this.character.id, id);
    this.#rosterChanged();
    return true;
  }

  /** Xếp lại cả đội hình. ids: ba mã theo vị trí, 0 là trống. Trả về false nếu không hợp lệ. */
  arrange(ids) {
    const present = ids.filter(Boolean);
    if (!present.includes(MAIN) || new Set(present).size !== present.length || !present.every(this.has)) return false;
    this.formation = [...ids];
    this.#saveFormation();
    return true;
  }

  #rosterChanged() {
    this.refresh();
    this.sendRecruits();
    this.session.bonds?.send();
    this.session.checkSteps?.();
  }

  #joined(id) {
    this.refresh();
    this.sendRecruits();
    this.session.send(teamMsg.recruitResult(id));
    this.session.checkSteps?.();
  }

  // ---- Cập nhật cho client ----

  sendWallet() {
    this.session.send(msg.playerPart(this.character, this.#record(MAIN), this.session.wallet?.status()));
  }

  /** Trừ tiền và báo số dư mới. Trả về false nếu thiếu. */
  pay = (costs) => {
    const paid = pay(this.character, costs);
    if (paid) this.sendWallet();
    return paid;
  };

  /** Chỉ số mới của một người sau khi đổi trang bị. */
  sendMember(id) {
    this.session.send(msg.fighterChanged(this.#member(id)));
  }

  /** Cập nhật chỉ số mọi người và thanh trạng thái, sau khi lên cấp hoặc nâng kỹ năng. */
  refresh() {
    this.session.send(msg.allFighters(this.members, this.game.itemMsg));
    this.sendWallet();
    this.session.talents?.check();
  }
}
