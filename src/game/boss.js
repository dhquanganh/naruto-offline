import { DID } from './activity.js';
import * as msg from './boss-messages.js';
import { twoDigits } from './calendar.js';
import { BOSS_EVENTS, OPEN_LEVEL, PRICE, REVIVE_ITEM } from './data/boss.js';
import { COINS, JADES } from './data/festival.js';
import { TOWN } from './data/world.js';
import { desertMobStats, monsterReward } from './formulas.js';
import { monsterAppear } from './messages.js';
import { thingsOf } from './rewards.js';
import { plainName } from './text.js';
import { WorldBoss } from './world-boss.js';

const REVIVE_MS = 30_000;
const POTION_MS = 60_000;
const JUMP_MS = 15_000;
const COUNTDOWN_SLACK = 1000; // client tự đếm ngược từng giây tròn nên có thể về 0 sớm hơn server chừng này
const JUMP_BESIDE = 4; // ô; dịch chuyển tới cạnh chỗ boss hay đứng. Đứng trùng ô với boss thì nút tìm boss của client gọi vòng vô tận
const CHEER_ARCANA = 25;
const CHEER = { specialAttack: 500, attack: 300 }; // ghi trong lời mô tả nút cổ vũ
const CHEER_MAX = 10;
const KILL_WORTH = 25; // bạc và uy danh của cả con boss bằng chừng này trận cùng cấp
const MAX_TURNS = 2000; // đánh tới khi một bên gục; chỉ để chặn trận hai bên cùng hồi máu mãi không xong
const WATCH_MS = 20_000;
const MOB_GAP = 9; // ô; quái nhỏ không đứng sát nhau, sát boss hay sát chỗ vào
const clock = (minutes) => `${Math.floor(minutes / 60)}:${twoDigits(minutes % 60)}`;

/** Phần của lượt này mà mỗi người một khác. team: phần máu còn lại của từng nhẫn giả. */
const fresh = (key) => ({ key, team: {}, cheers: 0, reviveAt: 0, potionAt: 0, jumpAt: 0 });

/** Một người chơi tham gia boss thế giới. Boss và bảng sát thương là của chung cả server, xem world-boss.js; máu đội, thuốc, hồi sinh là của riêng. */
export class BossEvent {
  constructor(session, key, { now, random = Math.random } = {}) {
    const world = now ? new WorldBoss(session.game, key, { now }) : session.game.worldBoss(key);
    Object.assign(this, { session, key, random, world, now: world.now, rules: BOSS_EVENTS[key], game: session.game, features: session.features, shown: '' });
    this.feature = `boss:${key}`;
    this.state = this.features.get(this.feature, fresh(''));
    this.answers = { enter: `@${key}_enter`, call: `@${key}_call`, close: '@close' };
  }

  #save = () => this.features.set(this.feature, this.state);
  #time = () => this.now().getTime();
  #left = (until) => Math.max(0, Math.ceil((until - this.#time()) / 1000));

  get isOpen() { return Boolean(this.world.window()); }

  /** Boss của lượt đang mở, null nếu ngoài giờ. Sang lượt mới thì phần riêng của người chơi cũng bắt đầu lại. */
  #round() {
    const round = this.world.round(this.session);
    if (round && this.state.key !== round.key) {
      this.state = fresh(round.key);
      this.#save();
    }
    return round;
  }

  // ---- Báo giờ ----

  /** Báo cho người chơi khi tới giờ. Gọi khi vào game, rồi cứ một lúc lại tự xem đồng hồ. */
  watch() {
    let was = this.isOpen;
    this.#announce(was);
    this.checkKills();
    this.watcher = setInterval(() => {
      this.checkKills();
      const open = this.isOpen;
      if (open === was) return;
      was = open;
      this.#announce(open);
      if (open && !this.#here && !this.session.battle && this.session.character.level >= OPEN_LEVEL) this.session.notify(this.rules.name, 'Đã tới giờ! Bấm biểu tượng đồng hồ ở góc trên bên phải để vào đánh boss.');
    }, WATCH_MS);
    this.watcher.unref();
  }

  stop = () => clearInterval(this.watcher);
  /** Client có sẵn một nút riêng cho sự kiện Akatsuki. */
  #announce(open) {
    if (this.key === 'akatsuki') this.session.send(msg.hideoutOpen(open));
  }

  // ---- Lời mời của NPC ----

  /** Gọi khi chọn dòng về sự kiện này trong hội thoại, và khi trả lời tiếp. Trả về câu nói tiếp, không trả gì là hết chuyện. */
  talk(command) {
    const { session, answers } = this;
    if (session.character.level < OPEN_LEVEL) return session.notify('Chưa đủ cấp', `${this.rules.name} mở từ cấp ${OPEN_LEVEL}.`);
    if (command === answers.enter) return this.enter();
    if (command === answers.call) return this.summon();
    const open = this.world.window();
    const called = this.features.used(this.#callKey) > 0;
    const options = [
      open && { label: 'Vào đánh', command: answers.enter },
      !open && !called && { label: 'Triệu hồi boss ngay', command: answers.call },
      { label: 'Để sau', command: answers.close },
    ].filter(Boolean);
    const hours = this.world.windows.map((w) => clock(w.from)).join(', ');
    const { key, champion } = this.world.state;
    const tell = open ? `Boss đang ở ${this.rules.name}. Còn ${Math.ceil(this.#left(open.until) / 60)} phút.${key === open.key ? ` Sức boss theo ${champion.name}, người mạnh nhất server.` : ''}`
      : `${this.rules.name} mở mỗi ngày lúc ${hours}. ${called ? 'Hôm nay ngươi đã triệu hồi rồi.' : 'Ngươi có thể tự triệu hồi thêm một lần mỗi ngày.'}`;
    return { tell, options };
  }

  get #callKey() { return `bossCall:${this.key}`; }

  summon() {
    if (this.isOpen || this.features.used(this.#callKey)) return;
    this.features.use(this.#callKey);
    this.world.summon();
    this.enter();
  }

  enter() {
    const { session } = this;
    if (session.character.level < OPEN_LEVEL) return session.notify('Chưa đủ cấp', `${this.rules.name} mở từ cấp ${OPEN_LEVEL}.`);
    if (!this.#round()) return session.notify('Chưa tới giờ', `${this.rules.name} mở lúc ${this.world.windows.map((w) => clock(w.from)).join(', ')}. Gặp Ibiki ở Làng Lá để tự triệu hồi.`);
    this.#achieve('desert');
    return session.enterPlace(this.rules.place);
  }

  // ---- Trên bản đồ của boss ----

  get #here() { return this.session.place?.event === this.key; }

  placeEntered() {
    this.shown = '';
    this.send();
  }

  /** Vẽ lại boss trên bản đồ nếu có con vừa chết hoặc vừa đổi chỗ, có thể là do người khác đánh. */
  #showBosses({ key, bosses }) {
    const alive = bosses.map((boss, i) => ({ ...boss, i })).filter((b) => b.hp > 0);
    const shown = JSON.stringify([key, alive.map((b) => [b.i, b.spot])]);
    if (shown === this.shown) return;
    this.shown = shown;
    const { spots } = this.rules;
    const { map, spawn } = this.session.place;
    const area = map.connected(spawn);
    const shownBosses = alive.map((b) => ({ data: this.world.dataOf(b), at: map.nearest(spots[b.spot % spots.length], area), bossIndex: b.i }));
    this.session.showSquads([...shownBosses, ...this.#mobs(area, [spawn, ...spots])]);
  }

  // ---- Quái nhỏ: của riêng mỗi người chơi, không chung như boss ----

  /** Chọn quái hợp cấp và chỗ đứng cho chúng. area: những ô đi tới được; taken: những chỗ phải tránh. */
  #mobs(area, taken) {
    const { mobs } = this.rules;
    if (!mobs) return [];
    const all = mobs.ids.map((id) => this.game.data.monsters.get(id)).filter(Boolean);
    const near = all.filter((m) => m.level <= this.session.character.level + mobs.above).slice(-mobs.kinds);
    if (!near.length) return [];
    const cells = [...area].map((cell) => cell.split(',').map(Number));
    const used = [...taken];
    const found = [];
    for (let tries = 0; found.length < mobs.count && tries < mobs.count * 30; tries += 1) {
      const at = cells[Math.floor(this.random() * cells.length)];
      if (used.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < MOB_GAP)) continue;
      used.push(at);
      found.push({ data: near[found.length % near.length], at, isMob: true });
    }
    return found;
  }

  #bringBackMobs() {
    for (const mob of this.session.monsters.values()) {
      if (!mob.isMob || mob.alive || mob.backAt > this.#time()) continue;
      mob.alive = true;
      this.session.send(monsterAppear(mob));
    }
  }

  #fightMob(mob) {
    const { session, game, random } = this;
    const { mobs } = this.rules;
    this.#rest();
    if (this.state.reviveAt) return this.send();
    return session.fight({
      foes: [{ data: desertMobStats(mob.data, session.team.strength), uid: mob.uid }],
      background: session.place.map.background,
      red: this.#tired(),
      spoils: () => {
        const reward = { ...session.battleSpoils(mob.data), ...mobs.reward };
        const drops = mobs.drops.filter((d) => random() < d.chance).map((d) => [d.ids[Math.floor(random() * d.ids.length)], 1]);
        return { reward: session.holiday?.boost(this.key, reward) ?? reward, items: thingsOf(game, drops) };
      },
      won: (battle) => {
        session.removeMonster(mob);
        mob.backAt = this.#time() + mobs.backSeconds * 1000;
        this.#keepTeam(battle);
        this.send();
      },
      lost: (battle) => {
        this.#keepTeam(battle);
        this.send();
      },
    });
  }

  /** Đội ra trận với phần máu còn lại từ các trận trước, cộng sức cổ vũ. Người đã gục thì ở ngoài. */
  #tired() {
    const { cheers } = this.state;
    const left = Object.fromEntries(this.#team().map((f) => [f.id, f.hp]));
    return (spec) => left[spec.battleId] > 0 && { ...spec, startHp: left[spec.battleId], attack: spec.attack.map((v) => v + CHEER.attack * cheers), specialAttack: spec.specialAttack + CHEER.specialAttack * cheers };
  }

  #keepTeam({ teams }) {
    const { team } = this.state;
    for (const id of Object.keys(team)) if (!this.session.team.has(Number(id))) delete team[id];
    for (const f of teams.red) team[f.id] = f.hp / f.maxHp;
    this.#save();
  }

  /**
   * Cả đội gục thì phải có giờ hồi sinh, tới giờ thì đầy máu. Gọi trước mọi việc cần biết máu đội: client đếm ngược xong là
   * cho đánh ngay, có khi trước cả lần hỏi trạng thái tiếp theo; và đổi đội hình cũng có thể chỉ còn lại toàn người đã gục.
   */
  #rest() {
    const { state } = this;
    if (state.reviveAt && state.reviveAt - this.#time() <= COUNTDOWN_SLACK) Object.assign(state, { team: {}, reviveAt: 0 });
    else if (!state.reviveAt && this.#team().every((f) => f.hp <= 0)) state.reviveAt = this.#time() + REVIVE_MS;
    else return;
    this.#save();
  }

  /** Gửi tình hình mới nhất, gồm cả phần do người khác vừa đánh. */
  send(round = this.#round()) {
    const { state, session } = this;
    if (!round) return;
    this.#rest();
    this.#showBosses(round);
    this.#bringBackMobs();
    const shown = [...session.monsters.values()];
    round.bosses.forEach((boss, i) => {
      const { x, y } = shown.find((m) => m.bossIndex === i) ?? session.position;
      session.send(msg.bossInfo({ no: i + 1, id: boss.id, x, y, hp: boss.hp, maxHp: boss.maxHp }));
    });
    session.send(msg.bossDamage(this.world.damageOf(round, session.character.id), round.bosses.reduce((sum, b) => sum + b.maxHp, 0), this.world.ranking(round)));
    session.send(msg.bossTeam(this.#team()));
    session.send(msg.bossTimers({ potion: this.#left(state.potionAt), jump: this.#left(state.jumpAt), revive: this.#left(state.reviveAt) }));
  }

  /** Máu từng người trong đội hình, theo vị trí. */
  #team = () => this.session.team.battleSpecs().map((f) => {
    const pos = this.session.team.formation.indexOf(f.battleId);
    return { pos, id: f.battleId, maxHp: f.hp, hp: Math.round(f.hp * (this.state.team[f.battleId] ?? 1)) };
  });

  fight(monster) {
    const { session, state } = this;
    const round = this.#round();
    if (!round) return this.#close();
    if (monster.isMob) return this.#fightMob(monster);
    const index = monster.bossIndex;
    const boss = round.bosses[index];
    this.#rest();
    if (state.reviveAt || !boss || boss.hp <= 0) return this.send(round);
    const dealt = (battle) => boss.hp - battle.teams.blue[0].hp;
    const after = (battle) => this.#after({ key: round.key, index, damage: dealt(battle) }, battle);
    return session.fight({
      foes: [{ data: this.world.statsOf(boss, round) }],
      background: session.place.map.background,
      red: this.#tired(),
      maxTurns: MAX_TURNS,
      spoils: () => ({ reward: {}, items: [] }), // hạ được boss mới có thưởng, gửi qua thư
      won: after,
      lost: after,
    });
  }

  /** Các thành tựu về boss chỉ tính ở Hoang mạc. */
  #achieve(key) {
    if (this.key !== 'desert' || (key === 'desert' && this.state.joined)) return;
    if (key === 'desert') {
      this.state.joined = true;
      this.#save();
    }
    this.session.achievements?.count(key);
  }

  /** hunt: { key, index, damage } của trận vừa xong. */
  #after(hunt, battle) {
    const { session, world } = this;
    const { character } = session;
    const hit = world.hit({ ...hunt, character });
    this.#keepTeam(battle);
    if (hit) {
      session.metrics?.add('bossDamage', hunt.damage);
      const { boss, killed, fled } = hit;
      if (this.key === 'desert') session.achievements?.best('shukakuDamage', Math.floor((world.damageOf(world.state, character.id) / boss.maxHp) * 100));
      if (fled) session.notifyLater('Boss bỏ chạy', `Máu boss xuống dưới ${fled}%. Hắn dùng nhẫn thuật không gian để trốn sang chỗ khác.`);
      for (const other of this.game.players()) if (other !== session) other[this.key]?.seeHit(killed);
    }
    session.activity?.record(DID.BOSS);
    this.checkKills();
    session.sendProgress();
    this.send();
  }

  /** Người khác vừa đánh boss xong. Đang trong trận thì thôi, đánh xong sẽ tự cập nhật. */
  seeHit(killed) {
    if (this.session.battle) return;
    if (killed) this.checkKills();
    if (this.#here) this.send();
  }

  /** Số thư thưởng hạ boss đang chờ nhận. */
  get prizes() { return this.world.pending(this.session.character.id).length; }

  /** Báo tin những boss vừa bị hạ mà mình có góp sát thương. Phần thưởng nằm chờ trong thư. */
  checkKills() {
    const { session } = this;
    if (session.battle) return;
    for (const prize of this.world.news(session.character.id)) {
      this.#achieve('shukakuKill');
      session.story.happened('boss');
      session.notifyLater('Boss đã bị hạ', `${prize.killer} tung đòn cuối hạ ${this.world.dataOf(prize).name}. Bạn đứng hạng ${prize.rank} với ${(prize.share * 100).toFixed(1)}% sát thương. Bấm biểu tượng thư thưởng màu đỏ ở góc trên để nhận quà.`);
    }
    session.mailbox?.send();
  }

  /** Mở thư: nhận thưởng mọi boss đã hạ. */
  claim() {
    const { session } = this;
    const waiting = this.world.pending(session.character.id).map((prize) => this.#prizeOf(prize));
    if (!waiting.length) return void session.mailbox.send(true);
    const reward = {};
    const items = new Map();
    for (const prize of waiting) {
      for (const [key, value] of Object.entries(prize.reward)) reward[key] = (reward[key] ?? 0) + value;
      for (const { item, count } of prize.items) items.set(item, (items.get(item) ?? 0) + count);
    }
    const found = [...items].map(([item, count]) => ({ item, count }));
    if (!session.mailbox.hasRoom(found.length)) return;
    this.world.claim(session.character.id);
    session.mailbox.open(`Hạ boss ${this.rules.name}`, { reward, items: found });
  }

  /**
   * Thưởng hạ một boss. Ai góp sát thương cũng được phần chung; bạc và uy danh cộng thêm theo phần máu đã đánh (cả con boss bằng 25 trận
   * cùng cấp). Hoang mạc thì sức mạnh biến hình theo hạng sát thương, Akatsuki thì kinh nghiệm như nhau.
   */
  #prizeOf({ rank, share, ...boss }) {
    const { session, rules, random } = this;
    const { silver, fame } = monsterReward({ level: this.world.dataOf(boss).level });
    const extra = share * KILL_WORTH * rules.toughness;
    const { festival, holiday } = session;
    const money = { silver: rules.reward.silver + Math.round(silver * extra), fame: Math.round(fame * extra) };
    const reward = { ...rules.reward, ...(holiday?.boost(this.key, money) ?? money) }; // ngày lễ chỉ nhân bạc và uy danh
    if (rules.transformRanks) reward.transform = rules.transformRanks[rank - 1] ?? rules.transformRanks.at(-1);
    const { fixed, pick, pickCount = 1 } = rules.loot;
    const card = this.#cardOf(boss);
    const found = thingsOf(this.game, [...fixed, ...(pick ? [[pick[Math.floor(random() * pick.length)], pickCount]] : []), ...(card ? [[card, 1]] : [])]);
    if (festival) found.push(...festival.coins(COINS.BOSS_KILL), ...festival.jades(JADES.BOSS_KILL));
    return { reward, items: [...found, ...(session.camp?.bossGift() ?? []), ...(holiday?.bossGift() ?? [])] };
  }

  /** Thẻ biến hình thành chính boss này, nếu game có. */
  #cardOf(boss) {
    const { transforms } = this.game.data;
    return transforms.forms.get(this.world.dataOf(boss).appr)?.card;
  }

  #close() {
    this.session.notify('Đã đóng cửa', 'Đã hết giờ. Hẹn lần sau.');
    this.session.enterPlace(TOWN);
  }

  /** Nút Mô tả phần thưởng trên bảng xếp hạng sát thương. */
  tellPrizes() {
    const { reward, transformRanks, mobs, loot } = this.rules;
    const named = (list) => thingsOf(this.game, list).map(({ item, count }) => `${plainName(item.name)}${count > 1 ? ` x${count}` : ''}`).join(', ');
    const count = (value) => value.toLocaleString('vi');
    this.session.notify(this.rules.name, [
      `<b>Hạ boss</b> (ai góp sát thương cũng có): bạc ${count(reward.silver)}${reward.exp ? `, kinh nghiệm ${count(reward.exp)}` : ''}${reward.transform ? `, sức mạnh biến hình ${count(reward.transform)}` : ''}, ${named(loot.fixed)}.`,
      transformRanks && `<b>Theo hạng sát thương</b>: sức mạnh biến hình ${transformRanks.slice(0, 3).map((v, i) => `hạng ${i + 1} ${count(v)}`).join(', ')}, giảm dần tới ${count(transformRanks.at(-1))}.`,
      mobs && `<b>Quái Lục Đạo</b>: bấm vào để đánh, được kinh nghiệm, bạc, ${mobs.reward.transform} sức mạnh biến hình; có thể rơi ${named([[REVIVE_ITEM, 1]])} (để hồi sinh ngay) và tinh linh vĩ thú.`,
    ].filter(Boolean).join('<br>'));
  }

  // ---- Thuốc, dịch chuyển, hồi sinh, cổ vũ ----

  #paid(price) {
    if (!this.#here || this.session.battle) return false;
    if (this.session.team.pay({ gold: price })) return true;
    this.session.notify('Không đủ nguyên bảo', `Cần ${price} nguyên bảo hoặc phiếu.`);
    return false;
  }

  potion() {
    if (this.#left(this.state.potionAt) || this.#left(this.state.reviveAt) || !this.#paid(PRICE.POTION)) return;
    Object.assign(this.state, { team: {}, potionAt: this.#time() + POTION_MS });
    this.#save();
    this.#achieve('bossPotion');
    this.send();
  }

  /** useItem: client thấy có trái hồi sinh trong túi thì dùng luôn, không hỏi mua. */
  revive({ useItem } = {}) {
    if (!this.#here || this.session.battle || !this.#left(this.state.reviveAt)) return;
    const { inventory } = this.session.team;
    if (useItem === true && inventory.count(REVIVE_ITEM)) inventory.take(REVIVE_ITEM, 1);
    else if (!this.#paid(PRICE.REVIVE)) return;
    Object.assign(this.state, { team: {}, reviveAt: 0 });
    this.#save();
    this.#achieve('revive');
    this.send();
  }

  jump() {
    if (this.#left(this.state.jumpAt) || this.#left(this.state.reviveAt) || !this.#paid(PRICE.JUMP)) return;
    this.state.jumpAt = this.#time() + JUMP_MS;
    this.#save();
    const { map, spawn } = this.session.place;
    const { spots } = this.rules;
    const [x, y] = spots[Math.floor(this.random() * spots.length)];
    this.session.teleport(map.nearest([x - JUMP_BESIDE, y], map.connected(spawn)));
    this.send();
  }

  cheer() {
    const { session, state } = this;
    if (!this.#here || state.cheers >= CHEER_MAX || !session.team.pay({ arcana: CHEER_ARCANA })) return;
    state.cheers += 1;
    this.#save();
    session.send(msg.cheered(state.cheers));
  }

  /** Client hỏi đều đặn khi đang ở trên bản đồ của boss; cũng là lúc kiểm tra hết giờ. */
  poll() {
    if (!this.#here || this.session.battle) return;
    const round = this.#round();
    if (!round) return void this.#close();
    this.checkKills();
    this.send(round);
  }
}
