import { DID } from './activity.js';
import { addReward } from '../services/character.service.js';
import * as msg from './gate-messages.js';
import { PERK } from './vip.js';

const FEATURE = 'gates';
export const GATE_COUNT = 8;
export const MAX_RANK = 11; // client hiện hạng + 1, cao nhất là 12
const TRAIN_STEP = 1000; // mỗi lần tu luyện đổi 1000 năng lượng lấy 1000 kinh nghiệm

/*
 * Cổng theo thứ tự của client, cùng thuộc tính ghi trong lời mô tả: Khai (phòng thủ), Thương (kháng bạo), Sinh (né), Đỗ (bạo kích),
 * Cảnh (đỡ), Kinh (chính xác), Kỳ (xuyên phá), Tử (chakra). type: mã thuộc tính của client.
 * ƯỚC LƯỢNG: lượng thuộc tính, kinh nghiệm mỗi hạng và số mảnh lõi, vì chỉ server gốc có.
 */
const steep = (base) => (rank) => (base * (rank + 1) * (rank + 2)) / 2;
const even = (base) => (rank) => base * (rank + 1);
const GATES = [
  { type: 47, stats: ['defense0', 'defense1', 'defense2'], amount: steep(30) },
  { type: 25, stats: ['toughness'], amount: even(60) },
  { type: 29, stats: ['dodge'], amount: even(60) },
  { type: 23, stats: ['crit'], amount: even(60) },
  { type: 33, stats: ['block'], amount: even(60) },
  { type: 31, stats: ['hit'], amount: even(60) },
  { type: 35, stats: ['pierce'], amount: even(60) },
  { type: 5, stats: ['chakra'], amount: even(3) },
];
const EXP = [1000, 2000, 4000, 7000, 11_000, 16_000, 23_000, 32_000, 44_000, 60_000, 80_000, 80_000];
const SHARDS = [1, 2, 3, 5, 8, 12, 18, 25, 35, 50, 70, 0];

/** Để trang quản lý hiện: mỗi cổng cộng chỉ số nào, bao nhiêu ở từng hạng. */
export const GATE_TABLE = GATES.map(({ type, amount }) => ({ type, amounts: Array.from({ length: MAX_RANK + 1 }, (_, rank) => amount(rank)) }));

/** Cứ 10 cấp mở được thêm một cổng cho mỗi người, bắt đầu từ cấp 30 (hệ thống mở ở cấp 35). */
export const gateLimit = (level) => Math.max(0, Math.min(GATE_COUNT, Math.floor(level / 10) - 2));

// ---- Luyện tinh thể ----

const FIRST_CRYSTAL = 120_000;
const [BROKEN, C, B, A, S, SHARD] = [0, 1, 2, 3, 4, 5].map((i) => FIRST_CRYSTAL + i);
/** Bốn người luyện: Kakashi, Sakura, Tsunade, Hiruzen. Giá và loại tinh thể theo lời thoại của game; odds là ƯỚC LƯỢNG. next: khả năng gọi được người kế tiếp. */
const REFINERS = [
  { price: 8000, next: 0.5, odds: { [BROKEN]: 45, [C]: 55 } },
  { price: 16_000, next: 0.45, odds: { [BROKEN]: 20, [C]: 50, [B]: 30 } },
  { price: 32_000, next: 0.4, odds: { [BROKEN]: 8, [C]: 25, [B]: 32, [A]: 18, [S]: 6, [SHARD]: 11 } },
  { price: 48_000, next: 0, odds: { [B]: 34, [A]: 28, [S]: 18, [SHARD]: 20 } },
];
export const MAX_CRYSTALS = 20;
const FREE_PER_DAY = 1;
const FAST = { price: 1_000_000, chakra: [2000, 3000], shards: [1, 5], rounds: 10 };

function draw(odds, random) {
  let left = random() * Object.values(odds).reduce((a, b) => a + b, 0);
  for (const [id, weight] of Object.entries(odds)) if ((left -= weight) < 0) return Number(id);
  return Number(Object.keys(odds)[0]);
}

/** Bát môn độn giáp của cả đội, và lò luyện tinh thể để lấy năng lượng nuôi các cổng. */
export class Gates {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, game: session.game, features: session.features });
    // gates: mã dạng ban đầu của nhẫn giả -> { vị trí cổng: [hạng, kinh nghiệm] }. Thăng cấp nhẫn giả thì vẫn giữ nguyên.
    this.state = this.features.get(FEATURE, { chakra: 0, shards: 0, gates: {}, crystals: [], refiners: [true, false, false, false], serial: 0 });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #keyOf = (id) => this.game.recruitable.familyOf(id);
  #gatesOf = (id) => this.state.gates[this.#keyOf(id)] ?? {};

  /** Chỉ số cộng thêm cho một người. */
  bonusOf(id) {
    const bonus = {};
    for (const [pos, [rank]] of Object.entries(this.#gatesOf(id))) {
      for (const stat of GATES[pos].stats) bonus[stat] = (bonus[stat] ?? 0) + GATES[pos].amount(rank);
    }
    return bonus;
  }

  /** Năng lượng và mảnh lõi đã đổ vào các cổng của một người. */
  spentOn(id) {
    const own = Object.values(this.#gatesOf(id));
    const upTo = (table, rank) => table.slice(0, rank).reduce((a, b) => a + b, 0);
    return { chakra: own.reduce((sum, [rank, exp]) => sum + upTo(EXP, rank) + exp, 0), shards: own.reduce((sum, [rank]) => sum + upTo(SHARDS, rank), 0) };
  }

  /** Đóng lại mọi cổng của một người. */
  clear(id) {
    delete this.state.gates[this.#keyOf(id)];
    this.#save();
    this.session.send(msg.gatesChanged(id, this.describe(id)));
  }

  /** Trả bằng năng lượng bát môn. */
  spendChakra(amount) {
    if (this.state.chakra < amount) {
      this.session.notify('Không đủ năng lượng', `Cần ${amount} năng lượng bát môn, bạn đang có ${this.state.chakra}.`);
      return false;
    }
    this.state.chakra -= amount;
    this.#save();
    this.sendResources();
    return true;
  }

  /** Bậc cao nhất trong mọi cổng của cả đội, tính như client hiện (từ 1); 0 là chưa mở cổng nào. */
  get topRank() {
    return Math.max(0, ...Object.values(this.state.gates).flatMap((own) => Object.values(own).map(([rank]) => rank + 1)));
  }

  /** Tám cổng của một người, đúng thứ tự client cần. left: còn mở thêm được mấy cổng. */
  describe(id) {
    const own = this.#gatesOf(id);
    const left = Math.max(0, gateLimit(this.session.character.level) - Object.keys(own).length);
    return {
      left,
      gates: GATES.map(({ type, amount }, pos) => {
        const [rank, exp] = own[pos] ?? [0, 0];
        return { pos, rank, exp, need: EXP[rank], shards: SHARDS[rank], type, value: amount(rank), next: amount(Math.min(MAX_RANK, rank + 1)), open: Boolean(own[pos]) };
      }),
    };
  }

  #change(id, pos, gate) {
    const key = this.#keyOf(id);
    this.state.gates[key] = { ...this.state.gates[key], [pos]: gate };
    this.#save();
    this.session.send(msg.gatesChanged(id, this.describe(id)));
    this.sendResources();
    this.session.team.sendMember(id);
    this.session.achievements?.refresh();
  }

  #gate(fightid, pos) {
    return this.session.team.has(fightid) && Number.isInteger(pos) ? this.#gatesOf(fightid)[pos] : undefined;
  }

  open({ fightid, bamenelspos: pos }) {
    if (!this.session.team.has(fightid) || !GATES[pos] || this.#gate(fightid, pos) || !this.describe(fightid).left) return;
    this.#change(fightid, pos, [0, 0]);
    this.session.send(msg.gateOpened(fightid, pos));
  }

  /** all: đổ năng lượng tới khi đầy hạng hiện tại. */
  train({ fightid, bamenelspos: pos }, all = false) {
    const gate = this.#gate(fightid, pos);
    if (!gate || gate[0] >= MAX_RANK) return;
    const [rank, exp] = gate;
    const missing = EXP[rank] - exp;
    const amount = Math.min(missing, all ? missing : TRAIN_STEP, this.state.chakra);
    if (amount <= 0) return;
    this.state.chakra -= amount;
    this.#change(fightid, pos, [rank, exp + amount]);
  }

  rankUp({ fightid, bamenelspos: pos }) {
    const gate = this.#gate(fightid, pos);
    if (!gate || gate[0] >= MAX_RANK || gate[1] < EXP[gate[0]]) return;
    if (this.state.shards < SHARDS[gate[0]]) return this.session.notify('Không đủ mảnh lõi', `Cần ${SHARDS[gate[0]]} mảnh. Tsunade và Hiruzen có thể luyện ra mảnh lõi, chiến dịch cũng thưởng mảnh lõi.`);
    this.state.shards -= SHARDS[gate[0]];
    this.#change(fightid, pos, [gate[0] + 1, 0]);
  }

  /** Năng lượng và mảnh lõi nhận từ nơi khác. */
  gain({ chakra = 0, shards = 0 }) {
    this.state.chakra += chakra;
    this.state.shards += shards;
    this.#save();
    this.sendResources();
  }

  // ---- Dành cho trang quản lý: hạng đếm từ 1 như client hiện, 0 là cổng đang đóng ----

  ranksOf(id) {
    const own = this.#gatesOf(id);
    return GATES.map((_, pos) => (own[pos] ? own[pos][0] + 1 : 0));
  }

  put(ids, ranks) {
    for (const id of ids) {
      const own = this.#gatesOf(id);
      const kept = (pos, rank) => (own[pos]?.[0] === rank ? own[pos] : [rank, 0]);
      this.state.gates[this.#keyOf(id)] = Object.fromEntries(ranks.flatMap((shown, pos) => (shown ? [[pos, kept(pos, Math.min(MAX_RANK, shown - 1))]] : [])));
    }
    this.#save();
  }

  /** Đặt thẳng năng lượng và mảnh lõi đang có. */
  stock(amounts) {
    Object.assign(this.state, amounts);
    this.#save();
  }

  // ---- Lò luyện ----

  get #free() { return Math.max(0, FREE_PER_DAY - this.features.used('refine')); }

  #refine(index) {
    const refiner = REFINERS[index];
    const { crystals, refiners } = this.state;
    if (!refiner || !refiners[index] || crystals.length >= MAX_CRYSTALS) return false;
    if (index === 0 && this.#free) this.features.use('refine');
    else if (!this.session.team.pay({ silver: refiner.price })) return false;
    this.state.serial += 1;
    const item = draw(refiner.odds, this.random);
    crystals.push({ id: this.state.serial, item });
    this.#record(item);
    if (index) refiners[index] = false;
    if (this.random() < refiner.next) refiners[index + 1] = true;
    return true;
  }

  #record(item) {
    const { achievements } = this.session;
    achievements?.collect('crystalKinds', item);
    if (item === BROKEN) achievements?.count('crystalBroken');
    if (item !== S) return;
    this.features.use('crystalS');
    achievements?.best('crystalS', this.features.used('crystalS'));
  }

  refine({ npcid }) {
    if (this.#refine(npcid)) {
      this.#save();
      this.session.activity?.record(DID.GATE);
    }
    else if (REFINERS[npcid] && this.state.crystals.length < MAX_CRYSTALS && this.state.refiners[npcid]) this.session.notify('Không đủ bạc', `Lượt luyện này tốn ${REFINERS[npcid].price.toLocaleString('vi')} bạc.`);
    this.sendFurnace();
  }

  /** Luyện liên tục, luôn nhờ người giỏi nhất đang có mặt, tới khi đầy chỗ hoặc hết bạc. */
  refineAll() {
    while (this.#refine(this.state.refiners.lastIndexOf(true)));
    this.#save();
    this.sendFurnace();
    this.session.send(msg.refineStopped());
  }

  /** Luyện nhanh của VIP 4: mỗi lượt một triệu bạc. */
  refineFast({ round }) {
    const rounds = Math.min(FAST.rounds, Math.max(1, Math.trunc(round) || 1));
    if (!this.session.wallet.perk(PERK.FAST_FORGE)) return this.session.notify('Cần VIP 4', 'Luyện nhanh chỉ dành cho VIP 4 trở lên.');
    if (!this.session.team.pay({ silver: FAST.price * rounds })) return this.session.notify('Không đủ bạc', `Cần ${(FAST.price * rounds).toLocaleString('vi')} bạc.`);
    const roll = ([min, max]) => Array.from({ length: rounds }, () => min + Math.floor(this.random() * (max - min + 1))).reduce((a, b) => a + b, 0);
    const gained = { chakra: roll(FAST.chakra), shards: roll(FAST.shards) };
    this.gain(gained);
    this.session.notify('Luyện nhanh', `Nhận ${gained.chakra.toLocaleString('vi')} năng lượng chakra và ${gained.shards} mảnh lõi.`);
  }

  #take(guid) {
    const index = this.state.crystals.findIndex((c) => msg.crystalGuid(c) === guid);
    if (index < 0) return null;
    const [crystal] = this.state.crystals.splice(index, 1);
    return this.game.data.items.get(crystal.item);
  }

  sell({ guid }) {
    const item = this.#take(guid);
    if (item) addReward(this.session.character, { silver: item.price });
    this.#save();
    this.session.send(msg.crystalSold(guid, Boolean(item)));
    this.session.team.sendWallet();
  }

  pick({ guid }) {
    const item = this.#take(guid);
    this.gain({ chakra: item?.chakra ?? 0, shards: item?.shards ?? 0 });
    this.session.send(msg.crystalPicked(guid, Boolean(item)));
  }

  /** Lấy hết: tinh thể tốt thành năng lượng và mảnh lõi, tinh thể hỏng thì bán. */
  pickAll() {
    const items = this.state.crystals.map((c) => this.game.data.items.get(c.item)).filter(Boolean);
    this.state.crystals = [];
    addReward(this.session.character, { silver: items.filter((i) => i.id === BROKEN).reduce((sum, i) => sum + i.price, 0) });
    this.gain({ chakra: items.reduce((sum, i) => sum + i.chakra, 0), shards: items.reduce((sum, i) => sum + i.shards, 0) });
    this.session.team.sendWallet();
    this.sendFurnace();
  }

  // ---- Báo cho client ----

  sendResources = () => this.session.send(msg.gateResources(this.state));

  sendGates({ fightid }) {
    if (this.session.team.has(fightid)) this.session.send(msg.gatesChanged(fightid, this.describe(fightid)));
    this.sendResources();
  }

  sendFurnace() {
    const crystals = this.state.crystals.map((c) => ({ ...c, item: this.game.data.items.get(c.item) })).filter((c) => c.item);
    this.sendResources();
    this.session.send(msg.furnace({ crystals, refiners: this.state.refiners, free: this.#free }, this.game.itemMsg));
  }
}
