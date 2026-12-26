import { DID } from './activity.js';
import { ENEMY_BATTLE_ID, Battle, RED_WIN } from './battle/battle.js';
import { traitsOf } from './battle/traits.js';
import { today } from './features.js';
import { towerStats } from './formulas.js';
import { loadoutOf } from './loadout.js';
import { COINS } from './data/festival.js';
import { plainName } from './text.js';
import * as msg from './tower-messages.js';
import { PERK } from './vip.js';

const FEATURE = 'tower';
const OPEN_LEVEL = 50;
const FULL = 10_000; // máu tháp tính trên 10.000
const BASE_HP = 5000;
const HP_BY_RANK = { 3: 200, 4: 500, 5: 1000, 6: 2500, 7: 2500, 8: 2500 };
const LOSE = 2000; // thua một trận mất 20%
const HEAL = 2000;
export const POTION = 119_003; // Thuốc HP Tháp
const RESET_PRICE = 50; // lượt đặt lại đầu tiên trong ngày thì miễn phí
const EXP = -1;
const ARCANA = -4;
export const healPrice = (bought) => 10 * (bought + 1);

/** Tháp Lãng Quên: 100 tầng, thua thì mất 20% máu tháp. Quái, cảnh và đồ rơi của từng tầng theo bảng losttower.xml. */
export class Tower {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, features: session.features, floors: session.game.data.tower });
    this.state = this.features.get(FEATURE, null) ?? { day: today(), floor: 1, best: 0, hp: this.#fullHp(), resets: 0, bought: 0 };
  }

  #save = () => this.features.set(FEATURE, this.state);

  /** 50%, cộng thêm theo hạng của từng đồng đội. */
  #fullHp() {
    const { session } = this;
    return Math.min(FULL, [...session.team.owned].reduce((sum, id) => sum + (HP_BY_RANK[session.game.data.ninjas.get(id).rank] ?? 0), BASE_HP));
  }

  #refresh() {
    if (this.state.day !== today()) Object.assign(this.state, { day: today(), resets: 0, bought: 0 });
  }

  get #done() { return this.state.floor > this.floors.length; }
  #floor = () => this.floors[Math.min(this.state.floor, this.floors.length) - 1];
  #resetPrice = () => this.state.resets * RESET_PRICE;

  send() {
    this.#refresh();
    const { state, session } = this;
    const { monsters } = session.game.data;
    session.send(msg.towerState({
      ...state, floor: Math.min(state.floor, this.floors.length), top: this.floors.length, resetPrice: this.#resetPrice(), healPrice: healPrice(state.bought),
      foes: this.#floor().foes.map((id) => ({ id, name: plainName(monsters.get(id).name), level: monsters.get(id).level })),
    }));
    session.send(msg.towerRecords(state.best ? [{ name: session.character.name, floor: state.best }] : []));
  }

  // ---- Đánh ----

  #refusal() {
    if (this.session.character.level < OPEN_LEVEL) return `Tháp mở từ cấp ${OPEN_LEVEL}.`;
    if (this.#done) return 'Bạn đã lên tới đỉnh tháp. Đặt lại để leo từ đầu.';
    return this.state.hp > 0 ? null : 'Hết máu tháp. Hồi máu hoặc đặt lại để leo tiếp.';
  }

  #foes() {
    const { foes } = this.#floor();
    return foes.map((id) => towerStats(this.session.game.foeOf({ id }).data, { floor: this.state.floor, count: foes.length }));
  }

  /** Đồ rơi của tầng hiện tại, mỗi món một tỉ lệ. */
  #spoils() {
    const { session, random } = this;
    const reward = {};
    const items = [];
    for (const { id, count, rate } of this.#floor().prizes) {
      if (random() * 100 >= rate) continue;
      if (id === EXP) reward.exp = count;
      else if (id === ARCANA) reward.arcana = count;
      else if (session.game.data.items.has(id)) items.push({ item: session.game.data.items.get(id), count });
    }
    items.unshift(...(session.festival?.coins(COINS.TOWER + (this.state.floor % 10 === 0 ? COINS.BOSS_ROUND : 0)) ?? []));
    return { reward, items };
  }

  #won() {
    const { state, session } = this;
    state.best = Math.max(state.best, state.floor);
    state.floor += 1;
    this.#save();
    session.activity?.record(DID.TOWER);
    if (this.#done) session.activity?.record(DID.TOWER_TOP);
    session.story?.happened('tower');
  }

  #lost() {
    this.state.hp = Math.max(0, this.state.hp - LOSE);
    this.#save();
  }

  fight() {
    this.#refresh();
    const refusal = this.#refusal();
    if (refusal) return this.session.notify('Tháp Lãng Quên', refusal);
    return this.session.fight({
      foes: this.#foes().map((data) => ({ data })),
      background: this.#floor().background,
      spoils: () => this.#spoils(),
      won: () => this.#won(),
      lost: () => this.#lost(),
    });
  }

  /** Tự động leo của VIP 3: đánh nhanh tầng hiện tại, chỉ những tầng từng qua. */
  auto() {
    this.#refresh();
    const { session, state } = this;
    if (session.battle) return;
    if (!session.wallet.perk(PERK.TOWER_AUTO)) return session.notify('Tháp Lãng Quên', 'Tự động leo tháp mở từ VIP 3.');
    const refusal = this.#refusal() ?? (state.floor > state.best ? 'Chỉ tự động được ở những tầng từng qua.' : null);
    const { floor } = state;
    if (refusal) {
      session.notify('Tháp Lãng Quên', refusal);
      return session.send(msg.towerAuto(floor, false, {}, [], session.game.itemMsg));
    }
    const { data } = session.game;
    const blue = this.#foes().map((foe, i) => ({ ...foe, battleId: ENEMY_BATTLE_ID + i, loadout: loadoutOf(foe, session.game), traits: traitsOf(foe.talents, data.talents) }));
    const battle = new Battle({ red: session.team.battleSpecs(), blue, arts: session.team.battleArts(), drains: { red: false, blue: true }, data });
    battle.finish();
    const won = battle.result === RED_WIN;
    const { reward, items } = won ? this.#spoils() : { reward: {}, items: [] };
    if (won) {
      session.reward(reward, items);
      this.#won();
    } else this.#lost();
    session.send(msg.towerAuto(floor, won, reward, items, session.game.itemMsg));
    return undefined;
  }

  // ---- Đặt lại và hồi máu ----

  reset() {
    this.#refresh();
    const { state, session } = this;
    if (state.resets > session.wallet.perk(PERK.TOWER_RESETS)) return session.notify('Tháp Lãng Quên', 'Hôm nay đã hết lượt đặt lại.');
    if (state.resets && !session.team.pay({ gold: this.#resetPrice() })) return session.notify('Không đủ nguyên bảo', `Cần ${this.#resetPrice()} nguyên bảo hoặc phiếu.`);
    Object.assign(state, { floor: 1, hp: this.#fullHp(), resets: state.resets + 1 });
    this.#save();
    return this.send();
  }

  /** Thuốc trong túi dùng trước, hết thuốc mới tới nguyên bảo. */
  heal() {
    this.#refresh();
    const { state, session } = this;
    if (state.hp >= FULL) return;
    const { inventory } = session.team;
    if (inventory.count(POTION)) inventory.take(POTION, 1);
    else {
      if (state.bought >= session.wallet.perk(PERK.TOWER_HP) || !session.team.pay({ gold: healPrice(state.bought) })) return;
      state.bought += 1;
    }
    state.hp = Math.min(FULL, state.hp + HEAL);
    this.#save();
    this.send();
  }
}
