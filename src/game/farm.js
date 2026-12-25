import { DID } from './activity.js';
import { S2C } from './commands.js';
import { DO, EMPTY, FIELD_LEVELS, GROWING, HOUR, RIPE, WITHERED, canPick, cropOf, cutOf, harvestOf, isNursing, leftOf, protectedUntil, refreshField, steal, workField } from './farm-field.js';
import { BotHost, playerFarm } from './farm-hosts.js';
import { today } from './features.js';
import { expUnit } from './formulas.js';
import { awardHint, warning } from './messages.js';
import { thingsOf } from './rewards.js';

const FEATURE = 'farm';
const FIELDS = FIELD_LEVELS.length; // client vẽ 12 ô nhưng ba ô cuối không khai phá được
const EARLY_PRICE = 50; // khai phá sớm, nhân với số ô đang có
const ENERGY_MAX = 100; // thể lực, đầy lại lúc 0 giờ
const NURSE_ENERGY = 5; // các số này client ghi trong lời nhắc
const ENERGY_PACK = 40;
const PACK_PRICE = 20;
const HURRY_ENERGY = 10; // mỗi giờ rút ngắn
const FRUIT = 250_018; // Linh thú quả
const TREE_HOURS = 24;
const TREE_HOUR_PRICE = 5;
const CHEST_CHANCE = 0.06;
const farmExpToNext = (level) => 50 + level * 50;

/** Kinh nghiệm nông trại. Client ghi thu hoạch được 10, hái trộm được 3. */
const EARN = { WORK: 5, HARVEST: 10, STEAL: 3 };
/** Nhật ký, mã dòng theo client. */
const LOG = { HARVEST: 6, LEVEL: 10, CHEST: 11 };
const LOG_MOST = 30;
const LOG_SILVER = -2;
/** Mã câu cảnh báo trong bảng của game. */
const [NOTHING_LEFT, PROTECTED, STOLEN] = [16_006, 16_008, 16_009];
const NEW_FARM = { level: 1, exp: 0, energy: ENERGY_MAX, chest: false };

/** Nông trại: trồng quả nuôi linh thú, cây kinh nghiệm, ghé ruộng bạn bè để làm giúp hay hái trộm. Giá và phần thưởng là ƯỚC LƯỢNG. */
export class Farm {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features });
    this.state = { ...NEW_FARM, day: today(), treeAt: now(), fields: Array.from({ length: 3 }, () => ({ state: EMPTY })), logs: [], visits: {}, ...this.features.get(FEATURE) };
  }

  #save = () => this.features.set(FEATURE, this.state);

  /** Tính lại những gì đổi theo thời gian. */
  #refresh() {
    const { state } = this;
    const now = this.now();
    if (state.day !== today()) Object.assign(state, { day: today(), energy: Math.max(state.energy, ENERGY_MAX) });
    for (const f of state.fields) refreshField(f, now, this.random);
  }

  // ---- Là chủ ruộng: phần mà khách cần, giống BotHost ----

  get name() { return this.session.character.name; }
  get level() { return this.state.level; }
  get characterLevel() { return this.session.character.level; }
  fields() {
    this.#refresh();
    return this.state.fields;
  }

  /** Khách vừa làm gì đó trên ô này. */
  changed(pos) {
    this.#save();
    this.#sendField(pos);
  }

  log(entry) {
    this.state.logs = [...this.state.logs, { time: Math.floor(this.now() / 1000), extranum: 0, extranum2: 0, prize: [], ...entry }].slice(-LOG_MOST);
    this.#save();
  }

  // ---- Gửi cho client ----

  /** host: chủ ruộng. guest: tên người khách đang nhìn, bỏ trống khi là chủ. */
  #fieldView(f, pos, host = this, guest = null) {
    const now = this.now();
    const crop = f.state === EMPTY ? { count: 0, silver: 0, fruit: 0 } : this.#cropOf(f, host);
    const left = leftOf(f, crop);
    const pick = guest ? cutOf(crop) : crop;
    return {
      pos, seedtype: f.seed ?? 0, maxfruitnum: crop.count, leftfruitnum: left, state: true, fruitstate: f.state, fruitstatelefttime: f.state === GROWING ? Math.ceil((f.ripeAt - now) / 1000) : 0,
      nursestate: f.state === GROWING && f.nurse ? f.nurse - DO.WATER + 1 : 0, nursestatelefttime: 0, iscanpick: guest ? canPick(f, crop, guest, now) : f.state === RIPE,
      protectlefttime: f.state === RIPE ? Math.max(0, Math.ceil((protectedUntil(f) - now) / 1000)) : 0, canpicknum: guest ? pick.count : left, sellmoney: pick.silver, addtype: -FRUIT, addvalue: pick.fruit,
    };
  }

  #cropOf = (f, host = this) => cropOf(f, { farmLevel: host.level, level: host.characterLevel });

  #simple() {
    const { state, session } = this;
    const { character: c } = session;
    return {
      farmname: this.name, farmlevel: state.level, farmpt: state.energy, farmptmax: ENERGY_MAX, money: c.silver, farmexp: state.exp, farmmaxexp: farmExpToNext(state.level),
      yuanbao: c.gold, gift: c.gift, tonglin: session.team.inventory.count(FRUIT),
    };
  }

  #openPrice = () => (this.state.level >= FIELD_LEVELS[this.state.fields.length] ? 0 : EARLY_PRICE * this.state.fields.length);

  /** name: chủ của nông trại muốn xem. */
  open({ queryname: name } = {}) {
    if (!name || name === this.name) return this.send();
    const host = this.#hostOf(name);
    if (!host) return undefined;
    const farminfo = {
      farmname: name, farmlevel: host.level, farmpt: 0, farmptmax: ENERGY_MAX, money: 0, farmexp: host.state?.exp ?? 0, farmmaxexp: farmExpToNext(host.level), yuanbao: 0, gift: 0, tonglin: 0,
      app: this.session.friends.person(name).appr, isself: false, fields: host.fields().map((f, i) => this.#fieldView(f, i, host, this.name)), selfinfo: { needyuanbao: 0, buyactiveptyuanbao: PACK_PRICE },
      houryuanbao: HURRY_ENERGY, treeyuanbao: TREE_HOUR_PRICE, openfiledlevel: 99, leftchestsnum: 0,
    };
    return this.session.send([S2C.FARM, { isself: false, farminfo }]);
  }

  send() {
    this.#refresh();
    const { state, session } = this;
    const farminfo = {
      ...this.#simple(), app: session.look, isself: true, fields: state.fields.map((f, i) => this.#fieldView(f, i)), selfinfo: { needyuanbao: this.#openPrice(), buyactiveptyuanbao: PACK_PRICE },
      houryuanbao: HURRY_ENERGY, treeyuanbao: TREE_HOUR_PRICE, openfiledlevel: FIELD_LEVELS[state.fields.length] ?? 99, leftchestsnum: Number(state.chest),
    };
    session.send([S2C.FARM, { isself: true, farminfo }]);
    session.send([S2C.FARM_FRIENDS, { friends: this.#friendViews() }]);
    this.#sendTree();
    if (state.chest) session.send([S2C.FARM_CHEST, {}]);
  }

  sendLogs = () => this.session.send([S2C.FARM_LOGS, { farmname: this.name, logs: this.state.logs }]);
  #sendField(pos) {
    this.session.send([S2C.FARM_FIELD, { farmname: this.name, fieldinfo: this.#fieldView(this.state.fields[pos], pos) }]);
    this.session.send([S2C.FARM_STATUS, this.#simple()]);
  }

  // ---- Làm vườn ----

  act({ dotype, targetname, pos, isneedbuy }) {
    if (targetname && targetname !== this.name) return this.#visit(targetname, dotype, pos, isneedbuy);
    this.#refresh();
    if (dotype === DO.OPEN) return this.#openField(pos);
    const field = this.state.fields[pos];
    if (!field || !this.#work(field, dotype, isneedbuy)) return undefined;
    this.#earn(dotype === DO.HARVEST ? EARN.HARVEST : EARN.WORK);
    this.#save();
    this.#sendField(pos);
    this.session.activity?.record(DID.FARM);
    this.session.achievements?.count(`farm:${dotype}`);
    return undefined;
  }

  #openField(pos) {
    const { state, session } = this;
    if (pos !== state.fields.length || pos >= FIELDS) return;
    const price = this.#openPrice();
    if (price && !session.team.pay({ gold: price })) return void session.notify('Không đủ nguyên bảo', `Khai phá sớm ô này cần ${price} nguyên bảo hoặc phiếu.`);
    state.fields.push({ state: EMPTY });
    this.#save();
    session.achievements?.refresh();
    this.send();
  }

  /** Trả về false nếu việc này không hợp với ô đất. */
  #work(field, type, buyEnergy) {
    if (type === DO.HARVEST) return field.state === RIPE && this.#harvest(field);
    if (isNursing(type) && (field.nurse !== type || !this.#spendEnergy(buyEnergy))) return false;
    if (!workField(field, type, this.now(), this.random)) return false;
    if (type === DO.DIG) this.#digUp();
    return true;
  }

  /** Xới đất có khi trúng rương. host: tên chủ ruộng nếu đang xới giúp. */
  #digUp(host = '') {
    if (this.state.chest || this.random() >= CHEST_CHANCE) return;
    Object.assign(this.state, { chest: true, chestFrom: host });
    this.session.send([S2C.FARM_CHEST, {}]);
  }

  #harvest(field) {
    const crop = harvestOf(field, this.#cropOf(field));
    field.state = WITHERED;
    this.#take(crop);
    this.log({ type: LOG.HARVEST, isself: true, targetname: '', extranum: crop.count, extranum2: crop.silver });
    return true;
  }

  #take({ silver, fruit }) {
    const { session } = this;
    const items = thingsOf(session.game, [[FRUIT, fruit]]);
    const reward = { silver };
    session.reward(reward, items);
    session.metrics?.add('farmSilver', silver);
    session.send(awardHint(reward, items, session.game.itemMsg));
  }

  #spendEnergy(buy) {
    if (this.state.energy < NURSE_ENERGY && !(buy && this.#buyEnergy())) return false;
    this.state.energy -= NURSE_ENERGY;
    return true;
  }

  #buyEnergy() {
    if (!this.session.team.pay({ gold: PACK_PRICE })) return false;
    this.state.energy += ENERGY_PACK;
    return true;
  }

  #earn(exp) {
    const { state } = this;
    state.exp += exp;
    while (state.exp >= farmExpToNext(state.level)) {
      state.exp -= farmExpToNext(state.level);
      state.level += 1;
      this.log({ type: LOG.LEVEL, isself: true, targetname: '', extranum: state.level });
    }
  }

  // ---- Ruộng của bạn bè ----

  #hostOf(name) {
    const { friends, game } = this.session;
    const clocks = { now: this.now, random: this.random };
    if (!friends?.has(name)) return null;
    const rank = game.arenaBots.rankOfName(name);
    return rank ? new BotHost(game.arenaBots.get(rank), this.state.visits, clocks) : playerFarm(game, name, (session) => new Farm(session, clocks));
  }

  /** Một dòng trong danh sách bạn. Hình bên cạnh tên báo việc đáng làm nhất: hái trộm, chăm, xới, trồng. */
  #friendView(name, host = this.#hostOf(name)) {
    if (!host) return null;
    const { appr, sex, level } = this.session.friends.person(name);
    const fields = host.fields();
    const ripe = fields.some((f) => canPick(f, this.#cropOf(f, host), this.name, this.now()));
    const nurse = fields.find((f) => f.state === GROWING && f.nurse)?.nurse;
    const farmstate = [[ripe, RIPE], [nurse, GROWING], [fields.some((f) => f.state === WITHERED), WITHERED], [fields.some((f) => f.state === EMPTY), EMPTY]].find(([yes]) => yes)?.[1] ?? GROWING;
    return { name, app: appr, sex, farmstate, nursestate: nurse ? nurse - DO.WATER + 1 : 0, farmlevel: host.level, friendlevel: level };
  }

  #friendViews = () => (this.session.friends?.names ?? []).map((name) => this.#friendView(name)).filter(Boolean);

  #visit(name, type, pos, buyEnergy) {
    const host = this.#hostOf(name);
    const field = host?.fields()[pos];
    if (!field) return;
    if (type === DO.HARVEST) {
      const crop = this.#cropOf(field, host);
      if (!canPick(field, crop, this.name, this.now())) return void this.session.send(warning(field.thieves?.includes(this.name) ? STOLEN : field.state === RIPE && this.now() < protectedUntil(field) ? PROTECTED : NOTHING_LEFT));
      if (!this.#spendEnergy(buyEnergy)) return;
      const cut = steal(field, crop, this.name);
      this.#take(cut);
      this.log({ type: LOG.HARVEST, isself: true, targetname: name, extranum: cut.count, extranum2: cut.silver });
      host.log({ type: LOG.HARVEST, isself: false, targetname: this.name, extranum: cut.count });
    } else {
      if (isNursing(type) && (field.nurse !== type || !this.#spendEnergy(buyEnergy))) return;
      if (!workField(field, type, this.now(), this.random)) return;
      if (type === DO.DIG) this.#digUp(name);
    }
    host.changed(pos, field);
    this.#earn(type === DO.HARVEST ? EARN.STEAL : EARN.WORK);
    this.#save();
    this.session.send([S2C.FARM_FIELD, { farmname: name, fieldinfo: this.#fieldView(field, pos, host, this.name) }]);
    this.session.send([S2C.FARM_STATUS, this.#simple()]);
    this.session.send([S2C.FARM_FRIEND, { friendinfo: this.#friendView(name, host) }]);
    this.session.activity?.record(DID.FARM);
  }

  /** Dùng thể lực cho cây chín ngay. */
  hurry({ pos }) {
    this.#refresh();
    const field = this.state.fields[pos];
    if (field?.state !== GROWING) return;
    const cost = Math.ceil((field.ripeAt - this.now()) / HOUR) * HURRY_ENERGY;
    while (this.state.energy < cost) if (!this.#buyEnergy()) return;
    this.state.energy -= cost;
    field.ripeAt = this.now();
    this.session.achievements?.count('farmHurry');
    this.#refresh();
    this.#save();
    this.#sendField(pos);
  }

  openChest({ isget }) {
    if (!this.state.chest || !isget) return;
    const from = this.state.chestFrom ?? '';
    Object.assign(this.state, { chest: false, chestFrom: '' });
    const choices = thingsOf(this.session.game, [[FRUIT, 20], [250_041, 1], [110_001, 5]]);
    const prize = choices[Math.floor(this.random() * choices.length)];
    const reward = { silver: 2000 * this.session.character.level };
    this.session.reward(reward, prize ? [prize] : []);
    this.session.send(awardHint(reward, prize ? [prize] : [], this.session.game.itemMsg));
    const found = [{ itemid: LOG_SILVER, count: reward.silver }, ...(prize ? [{ itemid: prize.item.id, count: prize.count }] : [])];
    this.log({ type: LOG.CHEST, isself: true, targetname: from, prize: found });
    if (from) this.#hostOf(from)?.log({ type: LOG.CHEST, isself: false, targetname: this.name, prize: found });
  }

  // ---- Cây kinh nghiệm: tích đủ 24 giờ rồi dừng ----

  #hourExp = () => Math.round(expUnit(this.session.character.level) / 50);
  #treeHours = () => Math.min(TREE_HOURS, (this.now() - this.state.treeAt) / HOUR);

  #sendTree() {
    const hours = this.#treeHours();
    this.session.send([S2C.FARM_TREE, { totalexp: Math.floor(hours * this.#hourExp()), addexp: 0, lefttime: Math.ceil(((TREE_HOURS - hours) * HOUR) / 1000), hourexp: this.#hourExp() }]);
  }

  pickTree() {
    const exp = Math.floor(this.#treeHours() * this.#hourExp());
    if (!exp) return;
    this.state.treeAt = this.now();
    this.#save();
    this.session.reward({ exp });
    this.session.send(awardHint({ exp }, [], this.session.game.itemMsg));
    this.#sendTree();
  }

  /** Trả tiền để cây tích thêm ngay số giờ này. */
  hurryTree({ quickhour }) {
    const missing = Math.ceil(TREE_HOURS - this.#treeHours());
    const hours = Math.min(missing, quickhour);
    if (!Number.isInteger(hours) || hours < 1 || !this.session.team.pay({ gold: hours * TREE_HOUR_PRICE })) return;
    this.state.treeAt -= hours * HOUR;
    this.#save();
    this.#sendTree();
  }
}
