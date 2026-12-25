import { DID } from './activity.js';
import { DIFFICULTIES, EXPEDITIONS } from './data/expeditions.js';
import { COINS, JADES } from './data/festival.js';
import { TOWN } from './data/world.js';
import * as msg from './expedition-messages.js';
import { today } from './features.js';
import { expUnit, monsterReward, squadStats } from './formulas.js';
import { cardPrizes, expeditionItems } from './loot.js';
import * as sceneMsg from './messages.js';
import { S2C } from './commands.js';
import { PERK } from './vip.js';

const FEATURE = 'expedition';
const GREAT_SCORE = 80; // thang 100, đủ cho hạng cao gần nhất
const FULL = 10_000; // máu chiến dịch tính trên 10.000
const BASE_HP = 5000;
const HP_BY_RANK = { 3: 200, 4: 500, 5: 1000, 6: 2500, 7: 2500, 8: 2500 }; // đồng đội hạng C, B, A, S trở lên
const FIGHT_HP = 900; // máu mất nếu cả đội mất sạch máu trong một trận
const LOSS_HP = 1000;
export const CAMPAIGN = { FULL, FIGHT_HP, LOSS_HP }; // khu cấm địa của bang dùng chung cách tính máu
const HEAL = 3000;
const HEAL_PRICE = 50;
const RESET_PRICE = 200;
const UNLOCK_SCORE = 60;
const CARD_PRICE = 10;
const CARD_ROWS = { FREE: 0, VIP: 1, GOLD: 2 };
const SPOTS = [[17, 8], [21, 12]]; // chỗ đứng của các toán quái
const GUIDE = { id: 9001, name: 'Kakashi', appr: 5004, at: [5, 12] };
const GO = { NEXT: '@next', LEAVE: '@leave', CLOSE: '@close' };

const keyOf = (id, level) => `${id}-${level}`;
const FRESH_RUN = { step: 0, beaten: [], fights: 0, turns: 0, passed: false };

/**
 * Chiến dịch của một người chơi. Luật theo lời thoại của game: cả ngày dùng chung một ống máu (50% cộng thêm theo đồng đội), hết máu
 * thì không đánh tiếp được; điểm = 70% máu còn lại + 30% số hiệp; độ khó sau mở khi độ khó trước đạt trên 60 điểm; chiến dịch sau mở
 * khi qua Vực Sâu của chiến dịch trước. Mọi thứ làm mới lúc 0 giờ.
 */
export class Expeditions {
  constructor(session, { day = today, random = Math.random } = {}) {
    Object.assign(this, { session, day, random, game: session.game, features: session.features });
    // best: điểm cao nhất từng đạt; runs: tiến độ hôm nay của từng chiến dịch và độ khó.
    this.state = this.features.get(FEATURE, { day: '', hp: 0, bought: 0, resets: 0, best: {}, runs: {} });
    this.current = null; // { expedition, level }
    this.cards = null; // thẻ đang chờ lật: { rows, flipped }
  }

  #save = () => this.features.set(FEATURE, this.state);

  /** Ống máu lúc đầu ngày. */
  fullHp() {
    const { ninjas } = this.game.data;
    return Math.min(FULL, [...this.session.team.owned].reduce((sum, id) => sum + (HP_BY_RANK[ninjas.get(id).rank] ?? 0), BASE_HP));
  }

  /** Sang ngày mới thì máu đầy lại và mọi chiến dịch mở lại. full: ống máu đầu ngày. */
  #refresh() {
    const full = this.fullHp();
    if (this.state.day !== this.day()) Object.assign(this.state, { day: this.day(), hp: full, full, bought: 0, resets: 0, runs: {} });
    else if (full > (this.state.full ?? full)) Object.assign(this.state, { hp: this.state.hp + full - this.state.full, full }); // vừa có thêm đồng đội
    else return;
    this.#save();
  }

  /** Cho thanh trạng thái: máu còn lại và số lần đã mua. */
  status() {
    this.#refresh();
    return { campaignHp: this.state.hp, campaignHeals: this.state.bought };
  }

  #run = (id, level) => this.state.runs[keyOf(id, level)] ?? FRESH_RUN;
  #best = (id, level) => this.state.best[keyOf(id, level)] ?? 0;
  #isOpen = (e) => this.session.character.level >= e.level && (e.id === 1 || this.#best(e.id - 1, DIFFICULTIES.length - 1) > 0);
  #isLevelOpen = (e, level) => this.#isOpen(e) && (level === 0 || this.#best(e.id, level - 1) > UNLOCK_SCORE);

  // ---- Bảng chọn chiến dịch ----

  /** Phần thưởng hiện trong bảng chọn: thứ sẽ nhận khi qua, kèm dấu máu tốn khi vào và dấu còn thưởng Ngọc xanh. */
  #preview(e, level) {
    const { items } = this.game.data;
    const icons = [items.get(e.costItem), this.#hasBonus(e, level) && items.get(e.bonusItems[level])].filter(Boolean).map((item) => ({ item, count: 1 }));
    const { reward } = this.#prize(e, level);
    return { reward: { arcana: reward.arcana, fame: reward.fame, gateShards: reward.gateShards }, items: icons };
  }

  send() {
    this.#refresh();
    const list = EXPEDITIONS.map((e) => ({
      id: e.id, group: e.group, level: e.level, open: this.#isOpen(e),
      classes: DIFFICULTIES.map((_, level) => {
        const run = this.#run(e.id, level);
        return {
          level, open: this.#isLevelOpen(e, level), passed: run.passed, entered: Boolean(this.state.runs[keyOf(e.id, level)]), ...this.#preview(e, level),
          maps: e.maps.map((m, step) => ({ ...m, boss: step === e.maps.length - 1, visited: step < run.step || run.passed })),
        };
      }),
    }));
    this.session.send(msg.expeditionInfo(list, this.state.resets, this.game.itemMsg));
  }

  // ---- Vào và đi tiếp ----

  enter({ id, classLevel: level }) {
    this.#refresh();
    const { session, state } = this;
    const e = EXPEDITIONS.find((x) => x.id === id);
    if (!e || !DIFFICULTIES[level] || !this.#isLevelOpen(e, level) || this.#run(id, level).passed) return;
    if (!state.runs[keyOf(id, level)]) {
      const cost = e.cost[level] * 100;
      if (state.hp <= cost) return session.notify('Không đủ máu chiến dịch', `Lần đầu vào trong ngày tốn ${e.cost[level]}% máu. Bấm dấu + cạnh ống máu để hồi thêm.`);
      state.hp -= cost;
      state.runs[keyOf(id, level)] = structuredClone(FRESH_RUN);
      this.#save();
    }
    this.current = { expedition: e, level };
    this.#goToStep();
  }

  #goToStep() {
    const { expedition: e, level } = this.current;
    this.session.send(msg.expeditionEntered(e.id, level, { hp: this.state.hp, bought: this.state.bought, limit: this.session.wallet.perk(PERK.CAMPAIGN_HP) }));
    this.session.enterPlace(e.maps[this.#run(e.id, level).step].key);
    this.session.team.sendWallet();
  }

  /** Các toán quái ở khu đang đứng mà chưa hạ. */
  #squadsHere() {
    const { expedition: e, level } = this.current;
    const { step, beaten } = this.#run(e.id, level);
    return e.squads[level].map((foes, index) => ({ foes, index })).slice(step * e.perMap, (step + 1) * e.perMap).filter((s) => !beaten.includes(s.index));
  }

  /** Gọi khi đã đứng trong một khu của chiến dịch. */
  placeEntered(place) {
    if (!this.current) return;
    const squads = this.#squadsHere().map(({ foes, index }) => {
      const leader = this.game.foeOf({ id: foes.at(-1) });
      return { ...leader, squad: index, foes, at: SPOTS[index % this.current.expedition.perMap] };
    });
    this.session.showSquads(squads.length ? this.game.placeFoes(squads, place.map) : []);
    this.session.showGuide({ ...GUIDE, idle: '' });
  }

  /** Một toán quái: các đối thủ ra trận lần lượt, người dẫn đầu ra sau cùng. */
  fight(monster) {
    const { session, game } = this;
    if (this.state.hp <= 0) return session.notify('Hết máu chiến dịch', 'Bấm dấu + cạnh ống máu để hồi 30%, hoặc đợi tới ngày mai.');
    const { expedition: e, level } = this.current;
    const isBoss = monster.squad === e.squads[level].length - 1;
    const foes = monster.foes.map((id, i) => {
      const { data, level: foeLevel } = game.foeOf({ id });
      return { data: squadStats(data, { level: foeLevel, count: monster.foes.length, power: 1 + level * 0.15, boss: isBoss && i === monster.foes.length - 1 }, session.team.strength) };
    });
    const { level: top } = foes.at(-1).data;
    session.fight({
      foes,
      background: session.place.map.background,
      spoils: () => ({ reward: session.battleSpoils({ level: top }), items: [] }),
      won: (battle) => this.#won(monster, battle),
      lost: () => this.#hurt(LOSS_HP),
    });
  }

  #hurt(amount) {
    this.state.hp = Math.max(0, this.state.hp - Math.round(amount));
    this.#save();
    this.session.team.sendWallet();
  }

  #won(monster, battle) {
    const { expedition: e, level } = this.current;
    const run = this.#run(e.id, level);
    this.session.removeMonster(monster);
    run.beaten.push(monster.squad);
    run.fights += 1;
    run.turns += battle.turns;
    this.#hurt(battle.redLoss * FIGHT_HP);
    if (this.#squadsHere().length) return;
    if (run.step === e.maps.length - 1) this.#pass();
    else {
      run.step += 1;
      this.#save();
      this.session.notify('Đã dọn sạch', 'Khu này không còn địch. Gặp Kakashi để đi tiếp.');
    }
  }

  /** Kakashi đứng ở mỗi khu: dẫn sang khu kế tiếp hoặc về làng. */
  talk(npc, command) {
    const { session } = this;
    const left = [...session.monsters.values()].filter((m) => m.alive).length;
    if (command === '@main') {
      const options = [!left && { label: 'Đi tiếp', command: GO.NEXT }, { label: 'Rời chiến dịch', command: GO.LEAVE }, { label: 'Ở lại', command: GO.CLOSE }].filter(Boolean);
      session.send(sceneMsg.npcDialog(npc, left ? `Còn ${left} toán địch ở khu này. Hạ hết thì mới đi tiếp được. Rời đi bây giờ thì hôm nay vẫn quay lại đánh tiếp được.` : 'Khu này sạch rồi. Đi tiếp chứ?', options));
      return;
    }
    session.send([S2C.CLOSE_NPC_DIALOG, { npcid: npc.uid }]);
    if (command === GO.NEXT && !left && this.current) this.#goToStep();
    if (command === GO.LEAVE) session.enterPlace(TOWN);
  }

  // ---- Qua chiến dịch ----

  #hasBonus = (e, level) => !this.#best(e.id, level) && this.session.character.level < e.before[level];

  #prize(e, level) {
    const foeLevel = this.game.data.monsters.get(e.squads[level].at(-1).at(-1)).level;
    const { arcana, fame } = monsterReward({ level: foeLevel });
    const scale = 6 + level * 2;
    return {
      exp: Math.round(expUnit(foeLevel) * (0.5 + level * 0.15)),
      reward: { arcana: arcana * scale, fame: fame * scale, gateChakra: 600 * e.id * (level + 2), gateShards: e.id + level },
    };
  }

  /** 70 điểm cho máu còn lại, 30 điểm cho số hiệp trung bình mỗi trận. */
  #score({ fights, turns }) {
    const pace = turns / Math.max(1, fights);
    return Math.round(70 * Math.min(1, this.state.hp / this.fullHp()) + 30 * Math.min(1, Math.max(0, (45 - pace) / 30)));
  }

  #pass() {
    const { session, state } = this;
    const { expedition: e, level } = this.current;
    const run = this.#run(e.id, level);
    const { exp, reward } = this.#prize(e, level);
    const score = this.#score(run);
    const key = keyOf(e.id, level);
    const first = !this.#best(e.id, level);
    const items = expeditionItems({ gift: first && e.gifts[level], jade: this.#hasBonus(e, level) ? e.jade : 0, level: e.level }, this.game.data);
    const wasOpen = this.#openKeys();
    run.passed = true;
    this.session.metrics?.add('campaignScore', score);
    state.best[key] = Math.max(score, this.#best(e.id, level), 1);
    this.#save();
    const bonusExp = Math.round((exp * score) / 200);
    session.reward({ ...reward, exp: exp + bonusExp }, items);
    session.send(msg.expeditionPassed({ grade: 3 + Math.min(4, Math.floor(score / 20)), score, exp, bonusExp, reward, items, first }, this.game.itemMsg));
    for (const opened of this.#openKeys().filter((k) => !wasOpen.includes(k))) session.send(msg.expeditionUnlocked(...opened.split('-').map(Number)));
    this.cards = { rows: cardPrizes({ level: e.level, expedition: e.id, difficulty: level }, this.game.data, this.random), flipped: [] };
    const { festival } = session;
    festival?.give([...festival.coins(COINS.EXPEDITION[level] ?? COINS.EXPEDITION.at(-1)), ...festival.jades(JADES.EXPEDITION)]);
    if (score >= GREAT_SCORE) session.achievements?.count('greatExpedition');
    session.story.happened('expedition');
    session.activity?.record(DID.EXPEDITION, { target: e.id });
  }

  #openKeys = () => EXPEDITIONS.flatMap((e) => DIFFICULTIES.map((_, level) => [e, level]).filter(([, level]) => this.#isLevelOpen(e, level)).map(([, level]) => keyOf(e.id, level)));

  /** Lật thẻ sau khi qua: hàng đầu miễn phí, hàng hai cho VIP, hàng ba tốn 10 nguyên bảo. Mỗi hàng một lần. */
  flip({ cardType: row, pos }) {
    const { session, cards } = this;
    const prizes = cards?.rows[row];
    if (!prizes || cards.flipped.includes(row) || !prizes[pos]) return;
    if (row === CARD_ROWS.VIP && !session.wallet.perk(PERK.CAMPAIGN_CARD)) return;
    if (row === CARD_ROWS.GOLD && !session.team.pay({ gold: CARD_PRICE })) return;
    cards.flipped.push(row);
    session.reward(prizes[pos].reward, prizes[pos].items);
    session.send(msg.cardsFlipped(row, pos, prizes, this.game.itemMsg));
  }

  // ---- Hồi máu, đặt lại, càn quét ----

  /** part: phần máu tối đa được hồi. Trả về false nếu máu đang đầy. */
  heal(part = HEAL) {
    this.#refresh();
    if (this.state.hp >= FULL) return false;
    this.state.hp = Math.min(FULL, this.state.hp + part);
    this.#save();
    this.session.team.sendWallet();
    return true;
  }

  buyHeal() {
    this.#refresh();
    const { session, state } = this;
    if (state.bought >= session.wallet.perk(PERK.CAMPAIGN_HP)) return session.notify('Hết lượt mua', 'Hôm nay đã hồi máu đủ số lần. Lên cấp VIP để có thêm lượt.');
    if (!session.team.pay({ gold: HEAL_PRICE })) return session.notify('Không đủ nguyên bảo', `Hồi 30% máu tốn ${HEAL_PRICE} nguyên bảo hoặc phiếu.`);
    state.bought += 1;
    this.heal();
  }

  reset() {
    this.#refresh();
    const { session, state } = this;
    if (state.resets >= session.wallet.perk(PERK.CAMPAIGN_RESETS)) return session.notify('Hết lượt đặt lại', 'Từ VIP 7 mới đặt lại được chiến dịch trong ngày.');
    if (!session.team.pay({ gold: RESET_PRICE * (state.resets + 1) })) return session.notify('Không đủ nguyên bảo', `Cần ${RESET_PRICE * (state.resets + 1)} nguyên bảo hoặc phiếu.`);
    Object.assign(state, { resets: state.resets + 1, runs: {} });
    this.#save();
    this.send();
  }

  /** Càn quét của VIP 4: lấy thưởng ngay ở chiến dịch từng qua, tốn máu như một lượt đi trung bình. */
  sweep({ id, level }) {
    this.#refresh();
    const { session, state } = this;
    const e = EXPEDITIONS.find((x) => x.id === id);
    if (!e || !DIFFICULTIES[level] || this.#run(id, level).passed) return;
    if (session.wallet.vip.level < 4 || !this.#best(id, level)) return session.notify('Chưa càn quét được', 'Cần VIP 4 và đã từng qua độ khó này.');
    const squads = e.squads[level].length;
    const cost = e.cost[level] * 100 + squads * FIGHT_HP * 0.35;
    if (state.hp <= cost) return session.notify('Không đủ máu chiến dịch', 'Hồi thêm máu rồi thử lại.');
    this.current = { expedition: e, level };
    state.runs[keyOf(id, level)] = { ...structuredClone(FRESH_RUN), step: e.maps.length - 1, fights: squads, turns: squads * 20 };
    this.#hurt(cost);
    for (const foes of e.squads[level]) session.gain(session.battleSpoils({ level: this.game.data.monsters.get(foes.at(-1)).level }));
    this.#pass();
    this.current = null;
    this.send();
  }
}
