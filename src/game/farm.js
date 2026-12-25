import { DID } from './activity.js';
import { S2C } from './commands.js';
import { today } from './features.js';
import { expUnit } from './formulas.js';
import { awardHint } from './messages.js';

const FEATURE = 'farm';
const HOUR = 3_600_000;
const FIELDS = 9; // client vẽ 12 ô nhưng ba ô cuối không khai phá được
const FIELD_LEVELS = [1, 1, 1, 2, 4, 6, 9, 12, 15];
const EARLY_PRICE = 50; // khai phá sớm, nhân với số ô đang có
const ENERGY_MAX = 100; // thể lực, đầy lại lúc 0 giờ
const NURSE_ENERGY = 5; // các số này client ghi trong lời nhắc
const ENERGY_PACK = 40;
const PACK_PRICE = 20;
const GROW_MS = 4 * HOUR;
const HURRY_ENERGY = 10; // mỗi giờ rút ngắn
const NURSE_EVERY = 0.75 * HOUR;
const SEEDS = 5;
const FRUIT = 250_018; // Linh thú quả
const TREE_HOURS = 24;
const TREE_HOUR_PRICE = 5;
const CHEST_CHANCE = 0.06;
const farmExpToNext = (level) => 50 + level * 50;

const EMPTY = 0;
const GROWING = 1;
const RIPE = 2;
const WITHERED = 3;
/** Việc làm trên một ô, theo mã của client. 3, 4, 5: tưới nước, bắt sâu, nhổ cỏ. */
const DO = { OPEN: 1, PLANT: 2, WATER: 3, INSECTS: 4, WEEDS: 5, HARVEST: 6, DIG: 7 };

/** Nông trại: trồng quả nuôi linh thú, và cây kinh nghiệm. Thời gian, sản lượng và giá là ƯỚC LƯỢNG. */
export class Farm {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features });
    this.state = this.features.get(FEATURE, null) ?? { level: 1, exp: 0, day: today(), energy: ENERGY_MAX, fields: Array.from({ length: 3 }, () => ({ state: EMPTY })), treeAt: now(), chest: false };
  }

  #save = () => this.features.set(FEATURE, this.state);

  /** Tính lại những gì đổi theo thời gian. */
  #refresh() {
    const { state } = this;
    const now = this.now();
    if (state.day !== today()) Object.assign(state, { day: today(), energy: Math.max(state.energy, ENERGY_MAX) });
    for (const f of state.fields) {
      if (f.state !== GROWING) continue;
      if (now >= f.ripeAt) f.state = RIPE;
      else if (!f.nurse && now >= f.nurseAt) f.nurse = DO.WATER + Math.floor(this.random() * 3);
    }
  }

  // ---- Gửi cho client ----

  #crop = (f) => ({ count: 8 + this.state.level * 2, silver: 300 * this.session.character.level + 100 * f.seed, fruit: 20 + this.state.level * 8 });

  #fieldView(f, pos) {
    const now = this.now();
    const crop = f.state === EMPTY ? { count: 0, silver: 0, fruit: 0 } : this.#crop(f);
    return {
      pos, seedtype: f.seed ?? 0, maxfruitnum: crop.count, leftfruitnum: crop.count, state: true, fruitstate: f.state, fruitstatelefttime: f.state === GROWING ? Math.ceil((f.ripeAt - now) / 1000) : 0,
      nursestate: f.state === GROWING && f.nurse ? f.nurse - DO.WATER + 1 : 0, nursestatelefttime: 0, iscanpick: f.state === RIPE, protectlefttime: 0, canpicknum: crop.count,
      sellmoney: crop.silver, addtype: -FRUIT, addvalue: crop.fruit,
    };
  }

  #simple() {
    const { state, session } = this;
    const { character: c } = session;
    return {
      farmname: c.name, farmlevel: state.level, farmpt: state.energy, farmptmax: ENERGY_MAX, money: c.silver, farmexp: state.exp, farmmaxexp: farmExpToNext(state.level),
      yuanbao: c.gold, gift: c.gift, tonglin: session.team.inventory.count(FRUIT),
    };
  }

  #openPrice = () => (this.state.level >= FIELD_LEVELS[this.state.fields.length] ? 0 : EARLY_PRICE * this.state.fields.length);

  send() {
    this.#refresh();
    const { state, session } = this;
    const farminfo = {
      ...this.#simple(), app: session.look, isself: true, fields: state.fields.map((f, i) => this.#fieldView(f, i)), selfinfo: { needyuanbao: this.#openPrice(), buyactiveptyuanbao: PACK_PRICE },
      houryuanbao: HURRY_ENERGY, treeyuanbao: TREE_HOUR_PRICE, openfiledlevel: FIELD_LEVELS[state.fields.length] ?? 99, leftchestsnum: Number(state.chest),
    };
    session.send([S2C.FARM, { isself: true, farminfo }]);
    session.send([S2C.FARM_FRIENDS, { friends: [] }]);
    this.#sendTree();
    if (state.chest) session.send([S2C.FARM_CHEST, {}]);
  }

  sendLogs = () => this.session.send([S2C.FARM_LOGS, { farmname: this.session.character.name, logs: [] }]);
  #sendField(pos) {
    this.session.send([S2C.FARM_FIELD, { farmname: this.session.character.name, fieldinfo: this.#fieldView(this.state.fields[pos], pos) }]);
    this.session.send([S2C.FARM_STATUS, this.#simple()]);
  }

  // ---- Làm vườn ----

  act({ dotype, pos, isneedbuy }) {
    this.#refresh();
    if (dotype === DO.OPEN) return this.#openField(pos);
    const field = this.state.fields[pos];
    if (!field || !this.#work(field, dotype, isneedbuy)) return undefined;
    this.#earn(5);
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
    const now = this.now();
    if (type === DO.PLANT && field.state === EMPTY) {
      Object.assign(field, { state: GROWING, seed: 1 + Math.floor(this.random() * SEEDS), ripeAt: now + GROW_MS, nurseAt: now + NURSE_EVERY * this.random(), nurse: 0 });
      return true;
    }
    if (type >= DO.WATER && type <= DO.WEEDS && field.state === GROWING && field.nurse === type) {
      if (this.state.energy < NURSE_ENERGY && !(buyEnergy && this.#buyEnergy())) return false;
      this.state.energy -= NURSE_ENERGY;
      Object.assign(field, { nurse: 0, nurseAt: now + NURSE_EVERY, ripeAt: field.ripeAt - HOUR / 4 }); // chăm thì chín sớm hơn
      return true;
    }
    if (type === DO.HARVEST && field.state === RIPE) {
      this.#harvest(field);
      return true;
    }
    if (type === DO.DIG && field.state === WITHERED) {
      Object.assign(field, { state: EMPTY, seed: 0 });
      if (!this.state.chest && this.random() < CHEST_CHANCE) {
        this.state.chest = true;
        this.session.send([S2C.FARM_CHEST, {}]);
      }
      return true;
    }
    return false;
  }

  #harvest(field) {
    const { session } = this;
    const { silver, fruit } = this.#crop(field);
    const loss = field.nurse ? 0.7 : 1; // lúc chín còn sâu cỏ thì hao
    const item = session.game.data.items.get(FRUIT);
    const items = item ? [{ item, count: Math.max(1, Math.round(fruit * loss)) }] : [];
    const reward = { silver: Math.round(silver * loss) };
    field.state = WITHERED;
    session.reward(reward, items);
    session.metrics?.add('farmSilver', reward.silver);
    session.send(awardHint(reward, items, session.game.itemMsg));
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
    }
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
    this.state.chest = false;
    this.#save();
    const { items } = this.session.game.data;
    const found = [[FRUIT, 20], [250_041, 1], [110_001, 5]].map(([id, count]) => ({ item: items.get(id), count })).filter((i) => i.item);
    const prize = found[Math.floor(this.random() * found.length)];
    const reward = { silver: 2000 * this.session.character.level };
    this.session.reward(reward, prize ? [prize] : []);
    this.session.send(awardHint(reward, prize ? [prize] : [], this.session.game.itemMsg));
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
