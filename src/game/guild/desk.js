import {
  GUILD_HALL, HONOR_WAIT_MS, MAX_APPLIES, NAME_LENGTH, NOTICE_LENGTH, OPEN_LEVEL, SIGN_HOURS, TOKEN, VICES,
} from '../data/guilds.js';
import { TOWN } from '../data/world.js';
import { NEWS } from '../herald.js';
import { awardHint } from '../messages.js';
import { midnight, weekStart } from '../calendar.js';
import { POST, rankOfKey } from './guilds.js';
import { prizeOf } from '../rewards.js';
import * as msg from './messages.js';

const FEATURE = 'guild';
const PAGE = 9;
const BOT_ANSWER_MS = 1500;
const SEARCH = { FIND: 1, PREVIOUS: 3, NEXT: 4 };
const MANAGERS = [POST.MASTER, POST.VICE];

/** Những việc một người chơi làm với bang hội: tìm, lập, xin vào, quản lý, đóng góp. */
export class GuildDesk {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, guilds: session.game.guilds, page: 0, match: '' });
  }

  get #rules() { return this.session.game.settings.get('guild'); }
  get key() { return this.session.character.id; }
  get mine() { return this.guilds.of(this.key); }
  /** Bang của mình nếu mình giữ một trong các chức này. */
  #managed(posts = MANAGERS) {
    const guild = this.mine;
    if (guild && posts.includes(this.guilds.postOf(guild, this.key))) return guild;
    this.session.notify('Bang hội', 'Bạn không có quyền làm việc này.');
    return null;
  }

  #state = () => this.session.features.get(FEATURE, {});
  #save = (change) => this.session.features.set(FEATURE, { ...this.#state(), ...change });
  /** Gửi cho mọi thành viên đang ở trong game. */
  #tell(guild, packet) { for (const s of this.guilds.online(guild)) s.send(packet); }

  start() {
    this.#save({ seen: this.now() });
    this.sendMine();
  }

  sendMine() {
    const guild = this.mine;
    this.session.send(msg.myGuild(guild, guild ? this.guilds.postOf(guild, this.key) : 0));
  }

  // ---- Xem ----

  info({ guid }) {
    const row = this.guilds.table().find((r) => r.guild.id === (guid || this.mine?.id));
    if (!row) return;
    const people = Object.entries(row.guild.members).map(([key, m]) => ({ ...this.guilds.person(key), post: this.guilds.postOf(row.guild, key), tribute: m.tribute })).filter((p) => p.name);
    const order = { [POST.MASTER]: 0, [POST.VICE]: 1, [POST.MEMBER]: 2 };
    people.sort((a, b) => order[a.post] - order[b.post] || b.score - a.score);
    this.session.send(msg.guildInfo(row, people));
  }

  list({ type, match }) {
    if (type === SEARCH.FIND) Object.assign(this, { page: 0, match: typeof match === 'string' ? match.trim().toLowerCase() : '' });
    const found = this.guilds.table().filter((r) => r.guild.name.toLowerCase().includes(this.match));
    if (!found.length) this.session.notify('Bang hội', 'Không tìm thấy bang nào có tên như vậy.');
    const last = Math.max(0, Math.ceil(found.length / PAGE) - 1);
    this.page = Math.min(last, Math.max(0, this.page + ({ [SEARCH.NEXT]: 1, [SEARCH.PREVIOUS]: -1 }[type] ?? 0)));
    const rows = found.slice(this.page * PAGE, (this.page + 1) * PAGE).map((r) => ({ ...r, master: this.guilds.nameOf(this.guilds.masterOf(r.guild)), applied: r.guild.applies.includes(this.key) }));
    this.session.send(msg.guildList(rows, this.page, this.page < last));
  }

  applies() {
    const guild = this.mine;
    this.session.send(msg.guildApplies((guild?.applies ?? []).map((key) => this.guilds.person(key)).filter(Boolean)));
  }

  // ---- Lập bang, xin vào, rời bang ----

  #cannotJoin() {
    if (this.session.character.level < OPEN_LEVEL) return `Từ cấp ${OPEN_LEVEL} mới tham gia bang hội được.`;
    return this.mine ? 'Bạn đã có bang rồi.' : null;
  }

  create({ name }) {
    const { session } = this;
    const title = typeof name === 'string' ? name.trim() : '';
    const [least, most] = NAME_LENGTH;
    const refused = this.#cannotJoin() ?? (title.length < least || title.length > most || !/^[\p{L}\p{N} ]+$/u.test(title) ? `Tên bang dài từ ${least} tới ${most} ký tự, chỉ gồm chữ, số và dấu cách.` : null)
      ?? (this.guilds.table().some((r) => r.guild.name.toLowerCase() === title.toLowerCase()) ? 'Tên này đã có bang khác dùng.' : null);
    if (refused) return session.notify('Lập bang', refused);
    const { createPrice } = this.#rules;
    if (!session.team.pay({ silver: createPrice })) return session.notify('Lập bang', `Lập bang tốn ${createPrice.toLocaleString('vi')} bạc.`);
    this.guilds.create(title, this.key);
    this.sendMine();
    return session.notify('Lập bang', `Bang ${title} đã thành lập. Vài người đang xin vào, xem ở mục Đơn đăng ký.`);
  }

  apply({ guid }) {
    const { session, guilds } = this;
    const guild = guilds.get(guid);
    if (!guild) return;
    const refused = this.#cannotJoin() ?? (guilds.appliesOf(this.key).length >= MAX_APPLIES ? `Chỉ xin vào được ${MAX_APPLIES} bang cùng lúc.` : guilds.isFull(guild) ? 'Bang này đã đủ người.' : null);
    if (refused) return void session.notify('Bang hội', refused);
    if (!guilds.apply(guid, this.key)) return;
    session.send(msg.applied(guid));
    if (rankOfKey(guilds.masterOf(guild))) session.later(() => this.#accepted(guid), BOT_ANSWER_MS); // bang chủ là bot thì nhận ngay
    else this.#tell(guild, msg.guildApplies(guilds.get(guid).applies.map((key) => guilds.person(key)).filter(Boolean)));
  }

  #accepted(guid) {
    if (!this.guilds.accept(guid, this.key)) return;
    this.joined();
  }

  /** Vừa được nhận vào bang. */
  joined() {
    this.sendMine();
    this.session.notify('Bang hội', `Bạn đã gia nhập bang ${this.mine.name}. Bấm nút Bang hội để tới tổng đàn.`);
  }

  withdraw({ guid }) {
    if (this.guilds.withdraw(guid, this.key)) this.session.send(msg.withdrawn(guid));
  }

  exit() {
    const guild = this.mine;
    if (!guild) return;
    if (this.guilds.masterOf(guild) === this.key && Object.keys(guild.members).length > 1) return void this.session.notify('Bang hội', 'Hãy nhường chức bang chủ cho người khác trước khi rời bang.');
    this.guilds.leave(guild.id, this.key);
    this.#out();
    this.#tell(guild, msg.removed(this.key));
  }

  /** Không còn ở trong bang nữa. */
  #out() {
    const { session } = this;
    session.send(msg.left());
    if (session.place?.key === GUILD_HALL || session.place?.zone) session.enterPlace(TOWN);
  }

  // ---- Quản lý ----

  permit({ guid }) {
    const guild = this.#managed();
    if (!guild) return;
    if (!this.guilds.accept(guild.id, guid)) return void this.session.notify('Bang hội', 'Bang đã đủ người, hoặc người này đã vào bang khác.');
    this.#tell(guild, msg.accepted(guid));
    this.session.game.players().find((s) => s.character.id === guid)?.guild.joined();
  }

  reject({ guid }) {
    const guild = this.#managed();
    if (guild && this.guilds.withdraw(guild.id, guid)) this.#tell(guild, msg.rejected(guid));
  }

  kick({ guid }) {
    const guild = this.#managed();
    if (!guild || guid === this.key || this.guilds.postOf(guild, guid) === POST.MASTER || !this.guilds.leave(guild.id, guid)) return;
    this.#tell(guild, msg.removed(guid));
    this.session.game.players().find((s) => s.character.id === guid)?.guild.#out();
  }

  #appoint(guid, post, packet) {
    const guild = this.#managed([POST.MASTER]);
    if (!guild || guid === this.key) return false;
    if (!this.guilds.setPost(guild.id, guid, post)) {
      this.session.notify('Bang hội', `Chỉ có ${VICES} phó bang chủ.`);
      return false;
    }
    this.#tell(guild, packet(guid));
    for (const s of this.guilds.online(guild)) s.guild.sendMine();
    return true;
  }

  addVice = ({ guid }) => this.#appoint(guid, POST.VICE, msg.viceAdded);
  removeVice = ({ guid }) => this.#appoint(guid, POST.MEMBER, msg.viceRemoved);
  giveMaster = ({ guid }) => this.#appoint(guid, POST.MASTER, msg.masterChanged);

  setNotice({ notice }) {
    const guild = this.#managed();
    if (!guild || typeof notice !== 'string') return;
    const text = notice.slice(0, NOTICE_LENGTH);
    this.guilds.setNotice(guild.id, text);
    this.#tell(guild, msg.notice(text));
  }

  // ---- Đóng góp ----

  /** Cộng kinh nghiệm cho bang và cống hiến cho mình. Cuối tuần được nhân lên. */
  contribute({ exp, tribute }) {
    const guild = this.mine;
    if (!guild) return;
    const rate = [0, 6].includes(new Date(this.now()).getDay()) ? this.#rules.weekendRate : 1;
    this.guilds.contribute(guild.id, this.key, { exp: exp * rate, tribute: tribute * rate });
    this.session.reward({ tribute: tribute * rate });
    this.session.team.sendWallet();
    this.session.send(awardHint({ tribute: tribute * rate }, [], this.session.game.itemMsg));
    for (const s of this.guilds.online(guild)) s.guild.sendMine();
  }

  /** Điểm danh và yến tiệc của hôm nay. */
  #today() {
    const { duties } = this.#state();
    return duties?.day === midnight(this.now()) ? duties : { day: midnight(this.now()), signs: [0, 0, 0], feast: false };
  }

  sendDuties() {
    const { signs, feast } = this.#today();
    this.session.send(msg.guildDuties(signs, Number(!feast)));
  }

  signIn() {
    const slot = SIGN_HOURS.indexOf(new Date(this.now()).getHours());
    const duties = this.#today();
    if (!this.mine || slot < 0 || duties.signs[slot]) return;
    duties.signs[slot] = 1;
    this.#save({ duties });
    const { signExp, signTribute } = this.#rules;
    this.contribute({ exp: signExp, tribute: signTribute });
    this.sendDuties();
  }

  feast() {
    const duties = this.#today();
    if (!this.mine) return;
    if (duties.feast) return void this.session.notify('Yến tiệc bang hội', 'Mỗi ngày chỉ mở được một lần.');
    const { feastPrice, feastExp, feastTribute } = this.#rules;
    if (!this.session.team.pay({ gold: feastPrice })) return void this.session.notify('Không đủ nguyên bảo', `Mở yến tiệc tốn ${feastPrice} nguyên bảo hoặc phiếu.`);
    this.#save({ duties: { ...duties, feast: true } });
    this.contribute({ exp: feastExp, tribute: feastTribute });
    this.session.game.herald.tell(this.guilds.online(this.mine), NEWS.FEAST, this.session.character.name);
    this.sendDuties();
  }

  /** Góp hết số dấu ấn hiến tế đang có. */
  giveTokens() {
    const { inventory } = this.session.team;
    const count = inventory.count(TOKEN);
    if (!this.mine) return;
    if (!count) return void this.session.notify('Dấu ấn hiến tế', 'Bạn chưa có dấu ấn nào. Hạ boss khu cấm địa của bang để kiếm.');
    inventory.take(TOKEN, count);
    const { tokenExp, tokenTribute } = this.#rules;
    this.contribute({ exp: tokenExp * count, tribute: tokenTribute * count });
    this.sendDuties();
  }

  enterHall() {
    if (this.session.battle || !this.mine) return;
    if (this.session.place?.key !== GUILD_HALL) this.session.enterPlace(GUILD_HALL);
  }

  // ---- Xếp hạng ----

  sendPowers() {
    const rows = this.guilds.table();
    this.session.send(msg.guildPowers(rows, rows.find((r) => r.guild.members[this.key])));
  }

  #honorPrizes = () => this.#rules.honors.map((h) => prizeOf(this.session.game, h.prize));

  sendHonors() {
    const rows = this.guilds.honorNow();
    const prizes = this.#honorPrizes();
    this.session.send(msg.guildHonors(rows.slice(0, prizes.length).map((r, i) => ({ ...r, prize: prizes[i] })), rows.find((r) => r.guild.members[this.key]), this.session.game.itemMsg));
  }

  /** Quà danh dự của tuần trước, null nếu không có hoặc đã nhận. */
  #honorPrize() {
    const guild = this.mine;
    const week = weekStart(this.now());
    if (!guild || this.#state().honorWeek === week || week - guild.members[this.key].at < HONOR_WAIT_MS) return null;
    const place = this.guilds.honorLastWeek().find((r) => r.guild.id === guild.id)?.place ?? 0;
    return this.#honorPrizes()[place - 1] ?? null;
  }
  get hasHonorPrize() { return Boolean(this.#honorPrize()); }

  claimHonor() {
    const prize = this.#honorPrize();
    if (!prize || !this.session.mailbox.hasRoom(prize.items.length)) return;
    this.#save({ honorWeek: weekStart(this.now()) });
    this.session.reward(prize.reward, prize.items);
    this.session.send(awardHint(prize.reward, prize.items, this.session.game.itemMsg));
    this.session.mailbox.send();
  }
}
