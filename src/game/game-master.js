import * as boostModel from '../models/boost.model.js';
import * as Character from '../models/character.model.js';
import * as eliteModel from '../models/elite.model.js';
import * as itemModel from '../models/item.model.js';
import * as questModel from '../models/quest.model.js';
import * as stageModel from '../models/stage.model.js';
import { changeIdentity } from '../services/character.service.js';
import { HttpError } from '../utils/http-error.js';
import { CHAPTERS, STAGES } from './data/chapters.js';
import { ELITES } from './data/elites.js';
import { QUESTS } from './data/quests.js';
import { ITEM } from './data/tables.js';
import { MAX_LEVEL, expToNext } from './formulas.js';
import { BAG_SIZE, STORE_SIZE } from './item-messages.js';
import { offlineSession } from './offline-session.js';
import { PowerDesk } from './power-desk.js';
import { QuestLog } from './quest-log.js';

const MAIN_QUESTS = QUESTS.filter((q) => q.main);
const STAGE_ORDER = [...STAGES.keys()];
const FULL_STARS = 5;

const refuse = (status, code, message) => { throw new HttpError(status, code, message); };

/**
 * Sửa dữ liệu nhân vật từ trang quản lý. Người đang chơi thì sửa ngay trên phiên của họ nên thấy liền trong game,
 * người không chơi thì dựng một phiên tạm không nối với client nào. Nhờ vậy cả hai trường hợp dùng chung luật của game.
 */
export class GameMaster {
  constructor(game) {
    this.game = game;
  }

  /** 'playing', 'entering' (đang ở màn hình tải hoặc tạo nhân vật) hoặc 'offline'. */
  status(userId) {
    const session = this.game.sessionOf(userId);
    if (!session) return 'offline';
    return session.team && session.position ? 'playing' : 'entering';
  }

  #characterOf = (userId) => Character.findByOwner(userId) ?? refuse(404, 'NO_CHARACTER', 'Tài khoản này chưa có nhân vật');

  #open(userId) {
    const status = this.status(userId);
    if (status === 'playing') return this.game.sessionOf(userId);
    if (status === 'entering') refuse(409, 'ENTERING_GAME', 'Tài khoản đang vào game, hãy thử lại sau vài giây');
    return offlineSession(this.game, this.#characterOf(userId));
  }

  // ---- Xem ----

  describe(userId) {
    const status = this.status(userId);
    if (status === 'entering' || !Character.findByOwner(userId)) return null;
    const session = this.#open(userId);
    const { character: c, team } = session;
    const { ninjas } = this.game.data;
    const hero = ninjas.get(c.heroId);
    const { inventory } = team;
    const items = ['bag', 'bench', 'store', 'worn'].flatMap((place) => // đồ trên lò ghép tính là ở trong túi
      inventory.in(place).sort((a, b) => a.pos - b.pos)
        .map((e) => ({ id: e.id, itemId: e.item.id, count: e.count, place: place === 'bench' ? 'bag' : place, wearer: e.wearer, level: e.level, quality: e.quality, gems: e.gems })));
    const skills = (kind) => team.book.entries[kind].map((e) => ({ level: e.level, ...this.#skillFace(kind, e, hero, team.book) }));
    const log = new QuestLog(c.id, questModel);
    return {
      name: c.name, sex: c.sex, school: hero.school, appr: hero.appr, level: c.level, exp: c.exp, expToNext: expToNext(c.level),
      gold: c.gold, silver: c.silver, arcana: c.arcana, fame: c.fame, cards: c.cards, gift: c.gift, vigour: c.vigour, vip: session.wallet.vip.level, vipExp: c.vipExp, createdAt: c.createdAt,
      items,
      room: { bag: [BAG_SIZE - inventory.freeSlots, BAG_SIZE], store: [inventory.in('store').length, STORE_SIZE] },
      ninjas: [...team.owned],
      formation: team.formation,
      skills: skills('skill'),
      arts: skills('art'),
      quest: MAIN_QUESTS.find((q) => !log.isDone(q.id))?.id ?? null,
      stages: stageModel.listStars(c.id).size,
      elites: [...eliteModel.listByCharacter(c.id)].filter(([, e]) => e.passed).map(([id]) => id),
    };
  }

  /** Tên và hình của một kỹ năng. */
  #skillFace(kind, entry, hero, book) {
    const { skills, passives, arts } = this.game.data;
    const slot = Math.abs(hero.slots[entry.slot] ?? 0);
    const found = kind === 'art' ? arts.get(book.artId({ ...entry, level: 1 })) : skills.get(slot) ?? passives.get(slot);
    return { name: found?.name.replace(/<[^>]*>| - Cấp \d+$/g, '') ?? `Kỹ năng ${entry.slot + 1}`, icon: this.game.icons.skill(found?.icon ?? 0) };
  }

  // ---- Nhân vật ----

  /** changes: cấp, kinh nghiệm và các loại tiền. */
  setProgress(userId, changes) {
    const session = this.#open(userId);
    const { character } = session;
    Object.assign(character, changes);
    character.level = Math.min(MAX_LEVEL, character.level);
    character.exp = Math.min(character.exp, expToNext(character.level) - 1);
    Character.saveProgress(character);
    session.sendProgress();
  }

  /** Nạp nguyên bảo, kèm kinh nghiệm VIP. Trả về cấp VIP và số dư mới. */
  topUp(userId, amount) {
    const { wallet, character } = this.#open(userId);
    wallet.topUp(amount);
    return { vip: wallet.vip, gold: character.gold, gift: character.gift };
  }

  balance(userId) {
    const { wallet, character } = this.#open(userId);
    return { name: character.name, vip: wallet.vip, gold: character.gold, gift: character.gift };
  }

  /** Đổi tên, giới tính, hệ phái. Client chỉ đọc những thứ này lúc vào game, nên người đang chơi phải vào lại. */
  setIdentity(userId, identity) {
    changeIdentity(this.#characterOf(userId), identity);
    this.game.kick(userId);
  }

  setSkills(userId, { skills, arts }) {
    const { team } = this.#open(userId);
    skills?.forEach((level, slot) => team.book.setLevel('skill', slot, level));
    arts?.forEach((level, slot) => team.book.setLevel('art', slot, level));
    team.refresh();
    team.sendSkills();
  }

  // ---- Vật phẩm ----

  /** Trả về số lượng đã thêm, có thể ít hơn yêu cầu nếu túi và kho hết chỗ. wearer: mặc luôn cho người này. */
  addItem(userId, { itemId, count, level, quality, gems, wearer }) {
    const item = this.game.data.items.get(itemId) ?? refuse(404, 'ITEM_NOT_FOUND', 'Không có vật phẩm này');
    if (item.retired) refuse(404, 'ITEM_NOT_FOUND', 'Không có vật phẩm này');
    this.#introduce(userId, itemId);
    const extra = item.type === ITEM.EQUIP ? { level: level ?? 0, quality: this.#quality(item, quality ?? item.qualities[0]), gems: this.#gems(item, gems ?? []) } : {};
    const { team } = this.#open(userId);
    if (wearer) {
      this.#mayWear(team, item, wearer);
      team.inventory.dressNew(item, wearer, extra);
      team.refresh();
      return 1;
    }
    const left = team.inventory.add(item, count, extra);
    if (left === count) refuse(409, 'BAG_FULL', 'Túi và kho đều đầy, hãy xóa bớt đồ');
    return count - left;
  }

  #quality = (item, quality) => (item.qualities.includes(quality) ? quality : refuse(400, 'BAD_QUALITY', 'Trang bị này không có phẩm chất đó'));

  /** Mỗi loại ngọc chỉ đính được một viên trên một món, như trong game. */
  #gems(item, ids) {
    const gems = ids.map((id) => this.game.data.items.get(id));
    if (gems.some((g) => g?.type !== ITEM.GEM)) refuse(404, 'GEM_NOT_FOUND', 'Không có viên ngọc này');
    if (gems.length > (item.sockets ?? 0)) refuse(400, 'BAD_GEMS', `Món này chỉ có ${item.sockets ?? 0} lỗ ngọc`);
    if (new Set(gems.map((g) => g.family)).size < gems.length) refuse(400, 'BAD_GEMS', 'Mỗi loại ngọc chỉ đính được một viên trên một món');
    return ids;
  }

  #mayWear({ has, inventory }, item, wearer) {
    if (item.type !== ITEM.EQUIP) refuse(400, 'NOT_EQUIP', 'Món này không phải trang bị');
    if (!has(wearer)) refuse(404, 'NINJA_NOT_FOUND', 'Nhân vật không có nhẫn giả này');
    if (item.useLevel > inventory.session.character.level) refuse(409, 'LOW_LEVEL', `Món này cần nhân vật cấp ${item.useLevel}`);
    if (inventory.bagFull) refuse(409, 'BAG_FULL', 'Túi đang đầy, hãy xóa bớt một món trước');
  }

  #entry(session, entryId) {
    return session.team.inventory.byId(entryId) ?? refuse(404, 'ITEM_NOT_FOUND', 'Vật phẩm này không còn trong túi');
  }

  /** wearer: cho người này mặc, 0 là tháo ra túi. */
  updateItem(userId, entryId, { count, level, quality, gems, wearer }) {
    const session = this.#open(userId);
    const { inventory } = session.team;
    const entry = this.#entry(session, entryId);
    if (wearer !== undefined && wearer !== entry.wearer) return this.#dress(session, entry, wearer);
    if (entry.item.type === ITEM.EQUIP) {
      if (gems) entry.gems = this.#gems(entry.item, gems);
      if (level !== undefined) entry.level = level;
      if (quality !== undefined) Object.assign(entry, { quality: this.#quality(entry.item, quality), refined: null });
    } else if (count !== undefined) entry.count = Math.min(count, entry.item.maxStack);
    inventory.changed(entry);
    if (entry.place === 'worn') session.team.refresh();
    return undefined;
  }

  #dress(session, entry, wearer) {
    const { team } = session;
    if (wearer) this.#mayWear(team, entry.item, wearer);
    else if (team.inventory.bagFull) refuse(409, 'BAG_FULL', 'Túi đang đầy, hãy xóa bớt một món trước');
    if (entry.place === 'worn') team.inventory.takeOff(entry);
    if (wearer && !team.inventory.dress(entry, wearer)) refuse(409, 'IN_STORE', 'Món này đang ở trong kho hoặc trên lò ghép, hãy chuyển về túi trước');
    team.refresh();
  }

  removeItem(userId, entryId) {
    const session = this.#open(userId);
    const { inventory } = session.team;
    const entry = this.#entry(session, entryId);
    const wasWorn = entry.place === 'worn';
    if (wasWorn) {
      if (inventory.bagFull) refuse(409, 'BAG_FULL', 'Túi đang đầy nên chưa tháo được món này, hãy xóa một món trong túi trước');
      inventory.takeOff(entry);
    }
    inventory.consume(entry, entry.count);
    if (wasWorn) session.team.refresh();
  }

  // ---- Nhẫn giả ----

  /** ids: mã những người cần thêm; không truyền thì thêm mọi người chiêu mộ được. Trả về số người vừa thêm. */
  addNinjas(userId, ids = this.game.recruitable.list) {
    return this.#open(userId).team.grant(ids).length;
  }

  changeNinja(userId, from, to) {
    if (!this.#open(userId).team.changeRank(from, to)) refuse(400, 'BAD_NINJA', 'Không đổi được sang bậc này');
  }

  /** Đưa cả đội lên bậc cao nhất. Trả về số người được đổi. */
  maxRanks(userId) {
    const { recruitable } = this.game;
    return this.#open(userId).team.changeRanks((id) => recruitable.stepsFrom(id).findLast(recruitable.canUse));
  }

  /** Huyết kế, bát môn, linh thú... của nhân vật này. */
  power = (userId) => new PowerDesk(this.#open(userId));

  // ---- Buff tự tạo ----

  /**
   * Client chỉ biết tên của những buff có từ lúc nó tải bảng dữ liệu. Buff mới hơn thì cho game tải lại trước khi trao, nếu không
   * tên của nó hiện là "null". Đang đánh nhau thì để yên, lần vào sau sẽ đúng.
   */
  #introduce(userId, id) {
    const session = this.game.sessionOf(userId);
    if (session && !session.battle && this.game.buffs.has(id) && !this.game.buffs.isKnownBy(userId, id)) this.game.kick(userId);
  }

  addBoost(userId, id) {
    this.#introduce(userId, id);
    this.power(userId).addBoost(id);
  }

  /** to: mã các tài khoản, bỏ trống là mọi nhân vật. asItem: gửi món đồ vào túi thay vì cho dùng luôn. Trả về số người nhận và những người không nhận được. */
  giveBuff(id, { to, asItem, count }) {
    const everyone = Character.listOwners();
    const chosen = to ? everyone.filter((c) => to.includes(c.ownerId)) : everyone;
    const failed = [];
    for (const { ownerId, name } of chosen) {
      try {
        if (asItem) this.addItem(ownerId, { itemId: id, count });
        else this.addBoost(ownerId, id);
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        failed.push({ name, message: err.message });
      }
    }
    return { given: chosen.length - failed.length, failed };
  }

  /** Lấy lại một buff và món đồ của nó từ mọi nhân vật, kể cả người không ở trong game. */
  takeBack(id) {
    for (const session of this.game.players()) {
      const { boosts, inventory } = session.team;
      for (const place of ['bag', 'store']) for (const entry of inventory.in(place).filter((e) => e.item.id === id)) inventory.consume(entry, entry.count);
      if (boosts.clear(id)) session.boostsChanged();
    }
    boostModel.removeEverywhere(id);
    itemModel.removeEverywhere(id);
  }

  removeNinja(userId, id) {
    const { team } = this.#open(userId);
    if (!team.owned.has(id)) refuse(404, 'NINJA_NOT_FOUND', 'Nhân vật không có nhẫn giả này');
    if (!team.dismiss(id)) refuse(409, 'BAG_FULL', 'Túi không đủ chỗ cho trang bị người này đang mặc');
  }

  setFormation(userId, slots) {
    if (!this.#open(userId).team.arrange(slots)) refuse(400, 'BAD_FORMATION', 'Đội hình phải có nhân vật chính và không trùng người');
  }

  // ---- Cốt truyện và phó bản ----

  /**
   * Đưa cốt truyện tới một nhiệm vụ chính: các nhiệm vụ và ải trước đó coi như đã xong, phía sau thì chưa làm.
   * Bản đồ thế giới chỉ gửi cho client một lần lúc vào game, nên người đang chơi phải vào lại.
   */
  setQuest(userId, questId) {
    const index = MAIN_QUESTS.findIndex((q) => q.id === questId);
    if (index < 0) refuse(404, 'QUEST_NOT_FOUND', 'Không có nhiệm vụ này');
    this.game.kick(userId);
    const { id } = this.#characterOf(userId);
    MAIN_QUESTS.forEach((q, i) => {
      if (i < index) questModel.save(id, q.id, { progress: 0, done: true });
      else questModel.remove(id, q.id);
    });

    const nextStage = MAIN_QUESTS.slice(index).find((q) => q.objective.stage)?.objective.stage;
    const passed = nextStage ? STAGE_ORDER.indexOf(nextStage) : STAGE_ORDER.length;
    const stars = stageModel.listStars(id);
    STAGE_ORDER.forEach((stage, i) => {
      if (i >= passed) stageModel.removeStars(id, stage);
      else if (!stars.has(stage)) stageModel.saveStars(id, stage, FULL_STARS);
    });

    const chapters = stageModel.listChapters(id);
    for (const { seq, stages } of CHAPTERS) {
      const finished = stages.every((s) => STAGE_ORDER.indexOf(s.id) < passed);
      const state = chapters.get(seq) ?? { claimed: 0, finishedAt: 0, ranked: false };
      if (finished !== state.finishedAt > 0) stageModel.saveChapter(id, seq, { ...state, finishedAt: finished ? Date.now() : 0 });
    }
  }

  /** Coi như đã qua trọn các phó bản tinh anh từ 1 tới last, và mở lại lượt hôm nay. */
  setElites(userId, last) {
    this.game.kick(userId);
    const { id } = this.#characterOf(userId);
    for (const elite of ELITES) eliteModel.save(id, elite.id, { cleared: 0, claimed: 0, passed: elite.id <= last, beaten: [], lineup: [] });
  }
}
