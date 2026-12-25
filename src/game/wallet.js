import { DID } from './activity.js';
import { addReward, pay } from '../services/character.service.js';
import * as Character from '../models/character.model.js';
import { SCROLLS } from './loot.js';
import * as msg from './messages.js';
import { MAX_VIP, PERK, vipOf } from './vip.js';

const VIGOUR_MAX = 200;
const VIGOUR_STEP = 5; // mỗi lượt đánh ải, đánh phó bản, và mỗi lần hồi phục
const RECOVER_MS = 30 * 60_000;
const VIGOUR_BUY = 40;
const DAILY_VIP_EXP = 5;
const TICK_MS = 60_000;
const CAT_MAX = 10_000_000;
const GOLD_CHEST = 250_040;

/** Giá và số bạc của mèo chiêu tài, theo đúng công thức client dùng để hiện trong bảng. */
export const catPrice = (used) => 10 * (used + 1);
export const catSilver = (level, used) => Math.min(CAT_MAX, (5000 + 5000 * Math.max(30, level) + used ** 2 * 200) * 10);
/** Giá mua tinh lực, cũng theo công thức của client. */
export const vigourPrice = (bought) => (Math.floor(bought / 5) * 5 + 5) * 4;

/** Quà một lần cho mỗi cấp VIP. ƯỚC LƯỢNG: nội dung gốc chỉ có trên server của nhà phát hành. */
function vipPrize(rank, { items }) {
  const scroll = items.get(SCROLLS.find((s) => rank * 9 >= s.from).id);
  return {
    reward: { silver: 100_000 * rank ** 2, gift: 50 * rank ** 2, arcana: 200 * rank },
    items: [{ item: items.get(GOLD_CHEST), count: rank }, { item: scroll, count: 2 * rank }].filter((i) => i.item),
  };
}

/**
 * Nguyên bảo, phiếu, VIP và tinh lực của một người chơi.
 * Luật lấy từ lời thoại của game: nguyên bảo chỉ có khi nạp, phiếu kiếm từ thử thách; nạp 1 nguyên bảo được 1 kinh nghiệm VIP,
 * mỗi ngày đăng nhập được 5; tinh lực tối đa 200, cứ 30 phút hồi 5.
 */
export class Wallet {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, character: session.character, features: session.features, perks: session.game.data.vip });
    this.ticker = null;
  }

  get vip() { return vipOf(this.character.vipExp, this.perks); }
  perk = (type) => this.vip.perk(type);
  #save = () => Character.saveProgress(this.character);

  /** Những số trên thanh trạng thái không nằm trong nhân vật. */
  status() {
    return {
      ...this.session.expeditions?.status(),
      ...this.session.transform?.status(),
      ...this.session.foster?.status(),
      ...this.session.arena?.status(),
      vip: this.vip.level, vigourMax: VIGOUR_MAX, vigourBought: this.features.used('vigour'), cats: this.features.used('cat'),
      gestures: this.features.used('gesture'), gestureRounds: this.features.used('gestureRound'), alone: this.session.alone,
    };
  }

  /** Gọi khi vào game: cộng kinh nghiệm VIP của ngày mới, tính tinh lực hồi phục lúc vắng mặt. */
  start() {
    if (!this.features.used('login')) {
      this.features.use('login');
      this.character.vipExp += DAILY_VIP_EXP;
      this.#save();
    }
    this.recover();
    this.ticker = setInterval(() => {
      if (this.recover()) this.session.team.sendWallet();
      if (!this.session.battle) this.session.team.endHires();
    }, TICK_MS);
    this.ticker.unref();
  }

  stop = () => clearInterval(this.ticker);

  send() {
    const { level, exp, next } = this.vip;
    this.session.send(msg.vipProperties({ level, exp, next, perk: this.perk }));
    const claimed = this.#claimed();
    const prizes = Array.from({ length: MAX_VIP }, (_, i) => ({ rank: i + 1, ...vipPrize(i + 1, this.session.game.data), state: claimed.includes(i + 1) ? 2 : Number(level > i) }));
    this.session.send(msg.vipPrizes(prizes, this.session.game.itemMsg));
  }

  // ---- Nguyên bảo và VIP ----

  topUp(amount) {
    this.character.gold += amount;
    this.character.vipExp += amount;
    this.#save();
    this.session.team.sendWallet();
    this.send();
    this.session.festival?.toppedUp(amount);
    this.session.metrics?.add('charged', amount);
  }

  #claimed = () => this.features.get('vip', { claimed: [] }).claimed;
  claimPrize({ rank }) {
    const claimed = this.#claimed();
    if (!Number.isInteger(rank) || rank < 1 || rank > this.vip.level || claimed.includes(rank)) return;
    this.features.set('vip', { claimed: [...claimed, rank] });
    const { reward, items } = vipPrize(rank, this.session.game.data);
    this.session.reward(reward, items);
    this.session.send(msg.awardHint(reward, items, this.session.game.itemMsg));
    this.send();
  }

  fortuneCat() {
    const used = this.features.used('cat');
    if (used >= this.perk(PERK.FORTUNE_CAT)) {
      this.session.notify('Hết lượt', 'Hôm nay mèo đã chiêu tài đủ số lần. Lên cấp VIP để có thêm lượt.');
      return;
    }
    if (!this.session.team.pay({ gold: catPrice(used) })) return this.session.notify('Không đủ nguyên bảo', `Cần ${catPrice(used)} nguyên bảo hoặc phiếu.`);
    this.features.use('cat');
    this.session.activity?.record(DID.CAT);
    this.session.achievements?.count('cat');
    const reward = { silver: Math.round(catSilver(this.character.level, used) * (this.session.holiday?.rate('cat') ?? 1)) };
    addReward(this.character, reward);
    this.session.achievements?.earned(reward);
    this.session.team.sendWallet();
  }

  // ---- Tinh lực ----

  /** Trả về true nếu vừa hồi thêm. */
  recover() {
    const { character: c } = this;
    const now = this.now();
    if (!c.vigourAt || c.vigour >= VIGOUR_MAX) {
      c.vigourAt = now;
      return false;
    }
    const steps = Math.floor((now - c.vigourAt) / RECOVER_MS);
    if (steps < 1) return false;
    c.vigourAt += steps * RECOVER_MS;
    c.vigour = Math.min(VIGOUR_MAX, c.vigour + steps * VIGOUR_STEP);
    this.#save();
    return true;
  }

  /** Còn đủ tinh lực cho từng này lượt không; thiếu thì báo người chơi. */
  hasVigour(rounds = 1) {
    this.recover();
    if (this.character.vigour >= rounds * VIGOUR_STEP) return true;
    this.session.notify('Không đủ tinh lực', 'Bấm dấu + cạnh thanh tinh lực để mua thêm. Cứ 30 phút tinh lực tự hồi 5.');
    return false;
  }

  get roundsLeft() { return Math.floor(this.character.vigour / VIGOUR_STEP); }

  spendVigour(rounds = 1) {
    this.character.vigour = Math.max(0, this.character.vigour - rounds * VIGOUR_STEP);
    this.#save();
    this.session.activity?.record(DID.VIGOUR, { amount: rounds * VIGOUR_STEP });
  }

  addVipExp(amount) {
    const before = this.vip.level;
    this.character.vipExp += amount;
    this.#save();
    this.session.team.sendWallet();
    if (this.vip.level > before) this.send();
  }

  /** Vật phẩm hồi tinh lực được phép vượt mức tối đa, giống game gốc. */
  addVigour(amount) {
    this.recover();
    this.character.vigour += amount;
    this.#save();
    this.session.team.sendWallet();
  }

  buyVigour() {
    const bought = this.features.used('vigour');
    this.recover();
    if (this.character.vigour >= VIGOUR_MAX) return;
    if (bought >= this.perk(PERK.BUY_VIGOUR)) return this.session.notify('Hết lượt mua', 'Hôm nay đã mua đủ số lần. Lên cấp VIP để mua thêm.');
    if (!pay(this.character, { gold: vigourPrice(bought) })) return this.session.notify('Không đủ nguyên bảo', `Cần ${vigourPrice(bought)} nguyên bảo hoặc phiếu.`);
    this.features.use('vigour');
    this.addVigour(VIGOUR_BUY);
  }
}
