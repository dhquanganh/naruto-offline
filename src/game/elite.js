import { DID } from './activity.js';
import * as eliteModel from '../models/elite.model.js';
import { ELITES } from './data/elites.js';
import { COINS, JADES } from './data/festival.js';
import * as eliteMsg from './elite-messages.js';
import { eliteStats } from './formulas.js';
import { eliteLoot } from './loot.js';
import * as msg from './messages.js';
import { eliteReward } from './pace.js';
import { PERK } from './vip.js';

const RESET_COST = 100; // vàng, mỗi lần thêm từng này
const RESET_COST_MAX = 400;
const HELPERS_AT_BOSS = 2;
const MAX_FOES = 3; // bảng của client có ba ô chân dung
const LEVELS_ABOVE = 3;
const BONUS = 3; // qua lần đầu trước hạn cấp thì thưởng gấp ba

const today = () => new Date().toLocaleDateString('sv'); // năm-tháng-ngày theo giờ máy
/** Sức mạnh biến hình mỗi trận: client ghi rằng phó bản tinh anh là nơi kiếm thứ này. Con số là ƯỚC LƯỢNG. */
const eliteTransform = (level) => level * 5;
const eliteOf = (id) => ELITES.find((e) => e.id === id);
const FRESH = { cleared: 0, claimed: 0, beaten: [], lineup: [] };

/** Mỗi cửa mấy đối thủ: cửa cuối là boss cùng hai người, những người còn lại chia đều, dư thì dồn về các cửa sau. */
export function foesPerRound(total, rounds) {
  const others = total - 1 - HELPERS_AT_BOSS;
  const early = rounds - 1;
  return [
    ...Array.from({ length: early }, (_, i) => Math.min(MAX_FOES, Math.floor(others / early) + Number(i >= early - (others % early)))),
    1 + HELPERS_AT_BOSS,
  ];
}

/** Phó bản tinh anh của một người chơi. Tiến độ làm lại từ đầu mỗi ngày; đã từng qua (passed) thì giữ mãi. */
export class EliteTrials {
  constructor(session, { store = eliteModel, day = today, random = Math.random } = {}) {
    this.session = session;
    this.game = session.game;
    this.store = store;
    this.day = day;
    this.random = random;
    this.states = store.listByCharacter(session.character.id);
    this.calendar = store.findDay(session.character.id) ?? { day: '', resets: 0 };
  }

  hasPassed = (id) => this.#state(id).passed;
  #state = (id) => this.states.get(id) ?? { ...FRESH, passed: false };
  #rounds = (id) => this.game.data.elites.get(id);
  #total = (elite) => this.#rounds(elite.id).length;
  #isOpen = (elite) => this.session.character.level >= elite.level;
  /** Qua hết và đã nhận mọi phần thưởng của hôm nay. */
  #isDone = (elite) => this.#state(elite.id).claimed > this.#total(elite);
  /** Phải xong phó bản trước rồi mới tới phó bản sau, giống luật của client. */
  #isNext = (elite) => this.#isOpen(elite) && (elite.id === 1 || this.#isDone(ELITES[elite.id - 2]));

  #save(id, change) {
    const state = { ...this.#state(id), ...change };
    this.states.set(id, state);
    this.store.save(this.session.character.id, id, state);
  }

  // ---- Ngày mới, đặt lại ----

  /** Gọi trước mọi thao tác. Sang ngày mới thì mọi phó bản mở lại. */
  #refresh() {
    const day = this.day();
    if (this.calendar.day === day) return;
    this.#startOver();
    this.#setCalendar({ day, resets: 0 });
  }

  #startOver() {
    for (const id of this.states.keys()) this.#save(id, FRESH);
  }

  #setCalendar(calendar) {
    this.calendar = calendar;
    this.store.saveDay(this.session.character.id, calendar);
  }

  reset() {
    this.#refresh();
    const { resets } = this.calendar;
    const unclaimed = ELITES.some((e) => this.#state(e.id).claimed < this.#state(e.id).cleared || (this.#isCleared(e) && !this.#isDone(e)));
    if (resets >= this.session.wallet.perk(PERK.ELITE_RESETS) || unclaimed) return;
    if (!this.session.team.pay({ gold: Math.min(RESET_COST_MAX, RESET_COST * (resets + 1)) })) {
      this.session.notify('Không đủ vàng', 'Cần thêm vàng để đặt lại phó bản tinh anh.');
      return;
    }
    this.#startOver();
    this.#setCalendar({ ...this.calendar, resets: resets + 1 });
    this.send();
  }

  #isCleared = (elite) => this.#state(elite.id).cleared >= this.#total(elite);

  // ---- Đối thủ ----

  /** Đối thủ của cửa kế tiếp, chọn ngẫu nhiên trong những người chưa thua; boss luôn đợi ở cửa cuối. */
  #lineup(elite) {
    const { cleared, beaten, lineup } = this.#state(elite.id);
    if (lineup.length || this.#isCleared(elite)) return lineup;
    const boss = elite.foes.at(-1);
    const waiting = elite.foes.filter((id) => id !== boss && !beaten.includes(id));
    const isLast = cleared === this.#total(elite) - 1;
    const count = foesPerRound(elite.foes.length, this.#total(elite))[cleared] - Number(isLast);
    const picked = [];
    while (picked.length < count && waiting.length) picked.push(...waiting.splice(Math.floor(this.random() * waiting.length), 1));
    if (isLast) picked.push(boss);
    this.#save(elite.id, { lineup: picked });
    return picked;
  }

  /** Cấp của một cửa. Cửa cuối chỉ hơn cấp mở phó bản một chút, để còn kịp hạn thưởng gấp ba. */
  #levelAt = (elite, round) => elite.level + Math.round((LEVELS_ABOVE * round) / (this.#total(elite) - 1));

  /** Tiền sự kiện của một cửa, cửa cuối có boss nên nhiều hơn; kèm cuộn đỏ của Trại chiêu mộ nếu rơi. */
  #coins = (elite, round) => [...(this.session.festival?.coins(COINS.ELITE + (round === this.#total(elite) - 1 ? COINS.BOSS_ROUND : 0)) ?? []), ...(this.session.camp?.finds() ?? [])];

  fight(id) {
    this.#refresh();
    const { session, game } = this;
    const elite = eliteOf(id);
    if (!elite || !this.#isNext(elite) || this.#isCleared(elite) || !session.wallet.hasVigour()) return;
    const { cleared, claimed } = this.#state(id);
    if (claimed < cleared) return; // phải nhận thưởng cửa trước đã
    const lineup = this.#lineup(elite);
    const level = this.#levelAt(elite, cleared);
    const rounds = this.#rounds(id);
    const setting = { level, round: rounds[cleared], growth: rounds[cleared].hp / rounds[0].hp, power: elite.power, count: lineup.length };
    const foes = lineup.map((foeId) =>
      eliteStats(game.foeOf({ id: foeId, level }).data, { ...setting, boss: foeId === elite.foes.at(-1) }, session.team.strength),
    );
    session.fight({
      foes: foes.map((data) => ({ data })),
      background: elite.background,
      spoils: () => ({ reward: { ...session.battleSpoils({ level }), transform: eliteTransform(level) }, items: this.#coins(elite, cleared) }),
      won: () => {
        session.wallet.spendVigour();
        if (this.#state(id).lineup !== lineup) return; // trận kéo qua nửa đêm, phó bản đã làm lại từ đầu
        this.#save(id, { cleared: cleared + 1, beaten: [...this.#state(id).beaten, ...lineup], lineup: [] });
        session.story.happened('elite');
        if (!this.#left(elite)) session.activity?.record(DID.ELITE, { target: id });
      },
    });
  }

  // ---- Phần thưởng ----

  /** Còn được thưởng gấp ba khi qua trọn lần đầu. */
  #hasBonus = (elite) => !this.hasPassed(elite.id) && this.session.character.level < elite.bonusUntil;

  #prizes(elite) {
    const stage = eliteReward(elite.level);
    return this.#rounds(elite.id).map((_, round) => ({ reward: stage, items: eliteLoot(elite, round, this.game.data) }));
  }

  #passPrize(elite) {
    const bonus = this.#hasBonus(elite);
    const times = bonus ? BONUS : 1;
    const reward = eliteReward(elite.level, { pass: true });
    const items = eliteLoot(elite, null, this.game.data, { bonus });
    return {
      reward: Object.fromEntries(Object.entries(reward).map(([key, value]) => [key, value * times])),
      items: items.map((i) => ({ ...i, count: i.count * times })),
    };
  }

  /** round: số thứ tự cửa, 0 là thưởng qua trọn phó bản. */
  claim({ id, seq: round }) {
    this.#refresh();
    const elite = eliteOf(id);
    if (!elite) return;
    const { cleared, claimed } = this.#state(id);
    const isPass = round === 0;
    if (isPass ? !this.#isCleared(elite) || claimed !== this.#total(elite) : round !== claimed + 1 || round > cleared) return;
    this.#give(isPass ? this.#passPrize(elite) : this.#prizes(elite)[round - 1]);
    this.#taken(elite, isPass);
    this.send();
  }

  #give({ reward, items }) {
    this.session.reward(reward, items);
    this.session.send(msg.awardHint(reward, items, this.game.itemMsg));
  }

  #taken(elite, isPass) {
    const first = isPass && !this.hasPassed(elite.id);
    this.#save(elite.id, { claimed: this.#state(elite.id).claimed + 1, ...(isPass && { passed: true }) });
    if (first) this.session.team.eliteUnlocked(elite.id);
    if (isPass) this.session.festival?.give(this.session.festival.jades(JADES.ELITE_PASS));
  }

  // ---- Càn quét ----

  #canSweep = (elite) => this.hasPassed(elite.id) && this.#isNext(elite) && !this.#isDone(elite);
  #left = (elite) => Math.max(0, this.#total(elite) - this.#state(elite.id).cleared);

  /** Lấy hết phần thưởng còn lại của một phó bản từng qua trọn. */
  sweep({ id }) {
    this.#refresh();
    const { session, game } = this;
    const elite = eliteOf(id);
    if (!elite || !this.#canSweep(elite) || !session.wallet.hasVigour(this.#left(elite))) return;
    session.wallet.spendVigour(this.#left(elite));
    session.activity?.record(DID.ELITE, { target: id });
    const total = this.#total(elite);
    const { cleared } = this.#state(id);
    const next = eliteOf(id + 1); // phó bản kế tiếp, cho nút "tiếp tục" của client
    const upcoming = next && this.hasPassed(next.id) && this.#isOpen(next) ? { id: next.id, left: this.#left(next), name: next.name } : { id: 0, left: 0, name: '' };
    session.send(eliteMsg.sweepStarted({ id, left: this.#left(elite), round: cleared + 1, next: upcoming }));
    // Thưởng của những cửa đã qua mà chưa nhận cũng nhận luôn.
    for (let round = this.#state(id).claimed + 1; round <= total; round += 1) {
      if (round > cleared) {
        const spoils = session.battleSpoils({ level: this.#levelAt(elite, round - 1) });
        const coins = this.#coins(elite, round - 1);
        session.gain(spoils, coins);
        session.send(eliteMsg.sweepSpoils(spoils, coins, game.itemMsg));
        this.#save(id, { cleared: round });
      }
      const prize = this.#prizes(elite)[round - 1];
      session.gain(prize.reward, prize.items);
      this.#taken(elite, false);
      session.send(eliteMsg.sweepPrize(round, false, prize, game.itemMsg));
    }
    const pass = this.#passPrize(elite);
    session.gain(pass.reward, pass.items);
    this.#taken(elite, true);
    session.send(eliteMsg.sweepPrize(total, true, pass, game.itemMsg));
    session.sendProgress();
    session.send(eliteMsg.sweepStopped());
    this.send();
  }

  // ---- Báo cho client ----

  send() {
    this.#refresh();
    const { NEXT, BEATEN, WAITING } = eliteMsg.FOE_STATE;
    const elites = ELITES.map((elite) => {
      const { cleared, claimed, passed, beaten } = this.#state(elite.id);
      const lineup = this.#isNext(elite) ? this.#lineup(elite) : [];
      const passPrize = this.#passPrize(elite);
      if (this.#hasBonus(elite)) {
        const marker = this.game.data.items.get(elite.bonusItem);
        if (marker) passPrize.items = [...passPrize.items, { item: marker, count: 1 }];
      }
      return {
        id: elite.id, name: elite.name, level: elite.level, background: elite.background, open: this.#isOpen(elite), passed, done: this.#isDone(elite),
        cleared, claimed, resets: this.calendar.resets, prizes: this.#prizes(elite), passPrize, canSweep: this.#canSweep(elite), left: this.#left(elite),
        foes: elite.foes.map((id) => ({ id, state: lineup.includes(id) ? NEXT : beaten.includes(id) ? BEATEN : WAITING })),
      };
    });
    this.session.send(eliteMsg.eliteInfo(elites, this.calendar.resets, this.game.itemMsg));
  }
}
