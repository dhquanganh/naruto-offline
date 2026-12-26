import { S2C } from './commands.js';
import { UI } from './data/quests.js';
import { guidOf } from './item-messages.js';
import { MAIN_FIGHTER_ID as MAIN, openedUis } from './messages.js';

const FEATURE = 'guide';
const EBISU = 5029; // đồng đội đầu tiên; client dạy xếp đúng người này vào vị trí 3
const TEACH_EBISU = 3;
const WHITE_FAN = 2; // vũ khí trắng cấp 20; bài dạy ghép tự đưa đúng món này vào lò
/** Mở sẵn từ đầu: túi, nhân vật, nhiệm vụ, bản đồ, cửa hàng, quà... */
const FROM_START = [
  UI.PACKET, UI.ROLE, UI.TASK, UI.STORE, UI.SHOP, UI.WORLD_MAP, UI.CHAPTER, UI.CHAPTER_RANK, UI.SWEEP, UI.CHEST, UI.CLOCK, UI.LEAF_WAR, UI.LOGIN_WEEK, UI.ONLINE_GIFT,
  UI.VIP, UI.VIP_PRIZE, UI.GROWTH_FUND, UI.HOLIDAY_FUND, UI.RAID_INFO, UI.RAID_CHEST, UI.ARENA_RANKING, UI.ARENA_STREAK, UI.ARENA_REPORT, UI.ESCORT_PATH,
];
/**
 * Các hệ thống mở dần, cấp lấy từ Sổ tay Mộc Diệp của game (nhóm baodian trong notice.xml). also: những bảng mở kèm.
 * ends: bước hướng dẫn cuối cùng [bảng, số thứ tự] trong xinshou.xml, xong thì mới giới thiệu hệ thống kế tiếp. quiet: client không có hình giới thiệu, nên mở luôn, có câu thì hiện câu đó.
 * gift: [mã món, số lượng] mà bài hướng dẫn trong bảng cần tới.
 */
export const UNLOCKS = [
  { ui: UI.RECRUIT, level: 5, also: [UI.CLUB] },
  { ui: UI.FORMATION, level: 5, needsMate: true, ends: [UI.FORMATION, TEACH_EBISU] },
  { ui: UI.STRENGTHEN, level: 9, ends: [UI.STRENGTHEN, 1] },
  { ui: UI.FRIENDS, level: 11, also: [UI.ADD_FRIEND], quiet: true },
  { ui: UI.FARM, level: 13, ends: [UI.FARM, 1] },
  { ui: UI.FORTUNE_CAT, level: 18 },
  { ui: UI.ACTIVITY, level: 19, ends: [UI.ACTIVITY, 1] },
  { ui: UI.SKILL, level: 20, also: [UI.GESTURE], ends: [UI.GESTURE, 1] },
  { ui: UI.FUSION, level: 20, gift: [WHITE_FAN, 5], quiet: 'Hợp thành trang bị: năm món cùng phẩm chất ghép thành một món cao hơn một phẩm. Mở trong menu chính, có sẵn năm Quạt Hoa trong túi để ghép thử.' },
  { ui: UI.ARENA, level: 22, ends: [UI.ARENA, 1] },
  { ui: UI.ELITE, level: 25, ends: [UI.ELITE, 1] },
  { ui: UI.TRANSFORM, level: 26, ends: [UI.TRANSFORM, 1] },
  { ui: UI.GUILD, level: 28, also: [UI.GUILD_CREATE, UI.GUILD_SEARCH, UI.GUILD_ZONE, UI.GUILD_LEVEL], quiet: 'Bang hội: vào một bang có sẵn hoặc tự lập bang. Bấm nút Social ở menu chính rồi chọn bang hội.' },
  { ui: UI.CLUB_B, level: 30, quiet: true },
  { ui: UI.RAID, level: 31, ends: [UI.RAID, 1] },
  { ui: UI.GEM, level: 34, ends: [UI.GEM, 1] },
  { ui: UI.GATES, level: 36, also: [UI.FURNACE], ends: [UI.GATES, 1] },
  { ui: UI.FOSTER, level: 40 },
  { ui: UI.CLUB_A, level: 40, quiet: true },
  { ui: UI.BONDS, level: 40, quiet: 'Ràng buộc: những nhẫn giả có duyên với nhau được cộng chỉ số. Mở trong menu chính.' },
  { ui: UI.EXPEDITION, level: 40, ends: [UI.EXPEDITION, 1] },
  { ui: UI.ESCORT, level: 41, ends: [UI.ESCORT, 1] },
  { ui: UI.CLUB_S, level: 50, quiet: true },
  { ui: UI.TOWER, level: 50 },
  { ui: UI.PET_BAG, level: 50, also: [UI.PET], quiet: 'Linh thú: gom đủ tinh linh để triệu hồi thú đi cùng. Mở trong menu chính.' },
  { ui: UI.KEKKEI, level: 70, quiet: 'Huyết kế giới hạn: dùng kinh nghiệm và bí kỹ để tăng sức cho từng người. Mở trong menu chính.' },
];
const EVERYTHING = [...new Set([...FROM_START, ...UNLOCKS.flatMap((u) => [u.ui, ...(u.also ?? [])])])];
/** Nhân vật có từ trước khi làm phần này: coi như đã xem hết. */
const ALL_SEEN = [1, 2, 3, 4];
/** Bước hướng dẫn gắn với nhiệm vụ của server gốc, bản này không có nên báo là đã xem. */
const NOT_HERE = { [UI.FORMATION]: [1, 2], [UI.RECRUIT]: [1] };
/** Lỡ người chơi không làm theo, hay hệ thống không có bước hướng dẫn riêng, thì sau chừng này vẫn giới thiệu hệ thống kế tiếp. */
const PATIENCE_MS = 45_000;
/** Lên nhiều cấp một lúc (trang quản lý, thẻ kinh nghiệm) thì mở hết một lượt, không bắt xem từng cái. */
const AT_ONCE = 4;

/** Hướng dẫn tân thủ có sẵn trong client: server chỉ báo hệ thống nào vừa mở, client tự diễn từng bước và báo lại khi xong. */
export class Guide {
  constructor(session) {
    this.session = session;
    this.features = session.features;
    this.state = this.features?.get(FEATURE, null) ?? null; // null: nhân vật cũ, hoặc đang ở màn tạo nhân vật
    this.waiting = null; // hệ thống đang giới thiệu
  }

  /** Nhân vật vừa tạo thì bắt đầu xem hướng dẫn. */
  begin() {
    this.state = { opened: [], seen: {} };
    this.#save();
  }

  #save = () => this.features.set(FEATURE, this.state);

  isOpen = (ui) => !this.state || FROM_START.includes(ui) || this.state.opened.includes(ui);
  #hasSeen = ([system, id]) => !this.state || Boolean(this.state.seen[system]?.includes(id));
  /** Người chơi đang được dạy bước này. */
  isTeaching = (system, id) => !this.#hasSeen([system, id]);
  /** Người này để người chơi tự đưa vào đội hình theo hướng dẫn, không xếp sẵn. */
  teachesFormation = (id) => id === EBISU && this.isTeaching(UI.FORMATION, TEACH_EBISU);

  /** Gói đầu tiên sau khi vào game. */
  send() {
    const ids = EVERYTHING.filter(this.isOpen);
    this.session.send(openedUis(ids.map((id) => [id, this.state ? [...(NOT_HERE[id] ?? []), ...(this.state.seen[id] ?? [])] : ALL_SEEN])));
  }

  #isDue({ ui, level, needsMate }) {
    const { character, team } = this.session;
    return !this.isOpen(ui) && character.level >= level && (!needsMate || team.owned.size > 0);
  }

  /** Gọi khi lên cấp hay có đồng đội mới: giới thiệu hệ thống kế tiếp. */
  check() {
    if (!this.state || this.waiting) return;
    const due = UNLOCKS.filter((u) => this.#isDue(u));
    if (!due.length) return;
    const next = due.find((u) => !u.quiet);
    const now = due.length > AT_ONCE || !next ? due : [...due.filter((u) => u.quiet), next];
    this.session.story.systemOpened(() => {
      this.state.opened.push(...now.flatMap((u) => [u.ui, ...(u.also ?? [])]));
      this.#save();
    });
    this.send();
    const gifts = now.filter((u) => u.gift).map(({ gift: [id, count] }) => ({ item: this.session.game.data.items.get(id), count }));
    if (gifts.length) this.session.reward({}, gifts);
    if (due.length > AT_ONCE) return;
    for (const { quiet } of now) if (typeof quiet === 'string') this.session.notify('Mở khóa hệ thống mới', quiet);
    if (!next) return;
    this.#prepare(next);
    this.waiting = next;
    this.session.send([S2C.SYSTEM_OPENED, { ui: next.ui }]);
    this.session.later(() => this.#done(next), PATIENCE_MS);
  }

  /** Bước hướng dẫn bắt người chơi bấm vào món đồ thì phải có sẵn món đó. */
  #prepare({ ui }) {
    const { inventory } = this.session.team;
    if (ui !== UI.STRENGTHEN || inventory.wornBy(MAIN).some((e) => e.pos === 0)) return;
    const weapon = inventory.in('bag').find((e) => e.item.slot === 0 && e.item.useLevel <= this.session.character.level);
    if (weapon) this.session.wear({ guid: guidOf(weapon), ft: MAIN, pos: 0 });
  }

  #done(unlock) {
    if (this.waiting !== unlock) return;
    this.waiting = null;
    this.check();
  }

  /** Client báo đã xem xong một bước. system: mã bảng, 0 là bước chỉ vào biểu tượng của bảng id trên màn hình chính. */
  mark({ system, id }) {
    if (!this.state || !Number.isInteger(system) || !Number.isInteger(id) || system < -1 || system > 9999 || id < 0 || id > 9999) return;
    const seen = this.state.seen[system] ??= [];
    if (!seen.includes(id)) seen.push(id);
    this.#save();
    const { waiting } = this;
    if (waiting?.ends && system === waiting.ends[0] && id === waiting.ends[1]) this.#done(waiting);
  }

  /** Bỏ qua hướng dẫn xếp đội mà vào trận: đưa đồng đội vào chỗ trống giúp. */
  fillFormation() {
    const { team } = this.session;
    const free = team.formation.lastIndexOf(0);
    const mate = [...team.owned].find((id) => this.teachesFormation(id) && !team.formation.includes(id));
    if (free >= 0 && mate) team.setFormation({ fightid: mate, pos: free });
  }
}
