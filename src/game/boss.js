import { DID } from './activity.js';
import * as msg from './boss-messages.js';
import { BOSS_EVENTS, BOSS_LEVELS, FLEE_AT, OPEN_LEVEL, PRICE, SUMMON_MINUTES } from './data/boss.js';
import { COINS, JADES } from './data/festival.js';
import { TOWN } from './data/world.js';
import { today } from './features.js';
import { bossRateHp, bossStats, monsterReward } from './formulas.js';
import * as sceneMsg from './messages.js';

const MINUTE = 60_000;
const REVIVE_MS = 30_000;
const POTION_MS = 60_000;
const JUMP_MS = 15_000;
const COUNTDOWN_SLACK = 1000; // client tự đếm ngược từng giây tròn nên có thể về 0 sớm hơn server chừng này
const JUMP_BESIDE = 4; // ô; dịch chuyển tới cạnh chỗ boss hay đứng. Đứng trùng ô với boss thì nút tìm boss của client gọi vòng vô tận
const CHEER_ARCANA = 25;
const CHEER = { specialAttack: 500, attack: 300 }; // ghi trong lời mô tả nút cổ vũ
const CHEER_MAX = 10;
const MAX_TURNS = 2000; // đánh tới khi một bên gục; chỉ để chặn trận hai bên cùng hồi máu mãi không xong
const WATCH_MS = 20_000;
const clock = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** Một sự kiện boss của một người chơi (xem data/boss.js): máu boss và máu cả đội giữ nguyên giữa các trận. */
export class BossEvent {
  constructor(session, key, { now = () => new Date(), random = Math.random } = {}) {
    Object.assign(this, { session, key, now, random, rules: BOSS_EVENTS[key], game: session.game, features: session.features });
    this.feature = `boss:${key}`;
    this.state = this.features.get(this.feature, { key: '', bosses: [] });
    this.windows = this.game.data.timetable.filter((w) => w.mapId === this.rules.mapId);
    this.answers = { enter: `@${key}_enter`, call: `@${key}_call`, close: '@close' };
  }

  #save = () => this.features.set(this.feature, this.state);
  #time = () => this.now().getTime();
  #left = (until) => Math.max(0, Math.ceil((until - this.#time()) / 1000));
  #data = (boss) => this.game.data.bossById.get(boss.id);

  /** Lượt đang mở: { key, until, names }, hoặc null. */
  #window() {
    const now = this.now();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const open = this.windows.find((w) => minutes >= w.from && minutes < w.to);
    if (open) return { key: `${today()}@${open.from}`, until: now.getTime() + (open.to - minutes) * MINUTE - now.getSeconds() * 1000, names: open.name };
    const { summon } = this.state;
    return summon && summon.until > now.getTime() ? summon : null;
  }

  get isOpen() { return Boolean(this.#window()); }

  /** Những boss được nhắc tên trong một dòng của lịch. */
  #bossesOf(names) {
    const { bosses } = this.game.data;
    const [low, high] = BOSS_LEVELS;
    const level = Math.min(high, Math.max(low, this.session.character.level));
    const all = [...bosses.values()].map((family) => family.get(level) ?? [...family.values()].at(-1));
    const named = all.filter((b) => names.toLowerCase().includes(b.name.toLowerCase()));
    if (named.length) return named;
    const usual = all.filter((b) => this.rules.defaultBosses.some((name) => b.name.startsWith(name)));
    return usual.length ? usual : all.slice(0, 1);
  }

  /** Bắt đầu lượt boss mới nếu lượt này chưa có. */
  #begin({ key, names }) {
    if (this.state.key === key) return;
    const bosses = this.#bossesOf(names).map((data, i) => {
      const hp = Math.round(bossStats(data, this.session.team.strength).hp * this.rules.toughness);
      return { id: data.id, hp, maxHp: hp, spot: i, paid: false };
    });
    this.state = { ...this.state, key, bosses, damage: 0, team: {}, cheers: 0, reviveAt: 0, potionAt: 0, jumpAt: 0 };
    this.#save();
  }

  // ---- Báo giờ ----

  /** Báo cho người chơi khi tới giờ. Gọi khi vào game, rồi cứ một lúc lại tự xem đồng hồ. */
  watch() {
    let was = this.isOpen;
    this.#announce(was);
    this.watcher = setInterval(() => {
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
    const open = this.#window();
    const called = this.features.used(this.#callKey) > 0;
    const options = [
      open && { label: 'Vào đánh', command: answers.enter },
      !open && !called && { label: 'Triệu hồi boss ngay', command: answers.call },
      { label: 'Để sau', command: answers.close },
    ].filter(Boolean);
    const hours = this.windows.map((w) => clock(w.from)).join(', ');
    const tell = open ? `Boss đang ở ${this.rules.name}. Còn ${Math.ceil(this.#left(open.until) / 60)} phút.`
      : `${this.rules.name} mở mỗi ngày lúc ${hours}. ${called ? 'Hôm nay ngươi đã triệu hồi rồi.' : 'Ngươi có thể tự triệu hồi thêm một lần mỗi ngày.'}`;
    return { tell, options };
  }

  get #callKey() { return `bossCall:${this.key}`; }

  summon() {
    if (this.#window() || this.features.used(this.#callKey)) return;
    this.features.use(this.#callKey);
    const days = Math.floor(this.#time() / (24 * 60 * MINUTE));
    const names = this.windows[days % this.windows.length]?.name ?? '';
    this.state.summon = { key: `${today()}@call`, until: this.#time() + SUMMON_MINUTES * MINUTE, names };
    this.#save();
    this.enter();
  }

  enter() {
    const { session } = this;
    if (session.character.level < OPEN_LEVEL) return session.notify('Chưa đủ cấp', `${this.rules.name} mở từ cấp ${OPEN_LEVEL}.`);
    const open = this.#window();
    if (!open) return session.notify('Chưa tới giờ', `${this.rules.name} mở lúc ${this.windows.map((w) => clock(w.from)).join(', ')}. Gặp Ibiki ở Làng Lá để tự triệu hồi.`);
    this.#begin(open);
    this.#achieve('desert');
    return session.enterPlace(this.rules.place);
  }

  // ---- Trên bản đồ của boss ----

  get #here() { return this.session.place?.event === this.key; }

  placeEntered(place) {
    this.#showBosses(place);
    this.send();
  }

  #showBosses(place = this.session.place) {
    const { spots } = this.rules;
    const area = place.map.connected(place.spawn);
    this.session.showSquads(this.state.bosses.map((boss, i) => ({ ...boss, i })).filter((b) => b.hp > 0)
      .map((b) => ({ data: this.#data(b), at: place.map.nearest(spots[b.spot % spots.length], area), bossIndex: b.i })));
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

  send() {
    const { state, session } = this;
    if (!state.bosses.length) return;
    this.#rest();
    const shown = [...session.monsters.values()];
    state.bosses.forEach((boss, i) => {
      const { x, y } = shown.find((m) => m.bossIndex === i) ?? session.position;
      session.send(msg.bossInfo({ no: i + 1, id: boss.id, x, y, hp: boss.hp, maxHp: boss.maxHp }));
    });
    session.send(msg.bossDamage(session.character.name, state.damage, state.bosses.reduce((sum, b) => sum + b.maxHp, 0)));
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
    if (!this.#window()) return this.#close();
    const boss = state.bosses[monster.bossIndex];
    this.#rest();
    if (state.reviveAt || !boss || boss.hp <= 0) return this.send();
    const startHp = Object.fromEntries(this.#team().map((f) => [f.id, f.hp]));
    const before = boss.hp;
    let spoils;
    return session.fight({
      foes: [{ data: { ...bossStats(this.#data(boss), session.team.strength), hp: boss.maxHp, startHp: boss.hp, rateHp: bossRateHp(boss.maxHp) } }],
      background: session.place.map.background,
      red: (spec) => startHp[spec.battleId] > 0 && {
        ...spec, startHp: startHp[spec.battleId], attack: spec.attack.map((v) => v + CHEER.attack * state.cheers), specialAttack: spec.specialAttack + CHEER.specialAttack * state.cheers,
      },
      always: true,
      maxTurns: MAX_TURNS,
      spoils: (battle) => {
        spoils = this.#spoils(boss, before - battle.teams.blue[0].hp);
        return spoils;
      },
      won: (battle) => this.#after(boss, battle),
      lost: (battle) => {
        this.#tellSpoils(spoils);
        this.#after(boss, battle);
      },
    });
  }

  /** Thua thì client không hiện phần thưởng, nên phải kể ra. */
  #tellSpoils({ reward: { exp, silver, fame }, items }) {
    const list = [`${exp} kinh nghiệm`, `${silver} bạc`, `${fame} uy danh`, ...items.map(({ item, count }) => `${count} ${item.name.replace(/<[^>]*>/g, '').trim()}`)];
    this.session.notifyLater('Thưởng theo sát thương', `Bạn nhận được ${list.join(', ')}.`);
  }

  /** Thưởng theo phần máu vừa đánh mất: cả con boss đáng giá bằng 25 trận cùng cấp. */
  #spoils(boss, damage) {
    const share = (Math.max(0, damage) / boss.maxHp) * 25 * this.rules.toughness;
    const { exp, silver, fame } = monsterReward({ level: this.#data(boss).level });
    const reward = { exp: Math.round(exp * share), silver: Math.round(silver * share), fame: Math.round(fame * share) };
    return { reward: this.session.holiday?.boost(this.key, reward) ?? reward, items: this.session.festival?.coins(COINS.BOSS) ?? [] };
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

  #after(boss, battle) {
    const { session, state } = this;
    const percent = () => (boss.hp / boss.maxHp) * 100;
    const was = percent();
    const [foe] = battle.teams.blue;
    state.damage += boss.hp - foe.hp;
    if (this.key === 'desert') session.achievements?.best('shukakuDamage', Math.floor((state.damage / boss.maxHp) * 100));
    boss.hp = foe.hp;
    for (const id of Object.keys(state.team)) if (!session.team.has(Number(id))) delete state.team[id];
    for (const f of battle.teams.red) state.team[f.id] = f.hp / f.maxHp;
    this.#rest();
    const fled = FLEE_AT.find((mark) => was > mark && percent() <= mark);
    if (boss.hp <= 0) this.#killed(boss);
    else if (fled) {
      boss.spot += state.bosses.length;
      session.notifyLater('Boss bỏ chạy', `Máu boss xuống dưới ${fled}%. Hắn dùng nhẫn thuật không gian để trốn sang chỗ khác.`);
    }
    this.#save();
    session.activity?.record(DID.BOSS);
    this.#showBosses();
    session.sendProgress();
    this.send();
  }

  #killed(boss) {
    const { session, rules, random } = this;
    const { items } = this.game.data;
    const { fixed, pick, pickCount = 1 } = rules.loot;
    const card = this.#cardOf(boss);
    const found = [...fixed, ...(pick ? [[pick[Math.floor(random() * pick.length)], pickCount]] : []), ...(card ? [[card, 1]] : [])]
      .map(([id, count]) => ({ item: items.get(id), count })).filter((i) => i.item);
    const { festival } = session;
    if (festival) found.push(...festival.coins(COINS.BOSS_KILL), ...festival.jades(JADES.BOSS_KILL));
    found.push(...(session.holiday?.bossGift() ?? []));
    session.reward(rules.reward, found);
    session.send(sceneMsg.awardHint(rules.reward, found, this.game.itemMsg));
    this.#achieve('shukakuKill');
    session.story.happened('boss');
  }

  /** Thẻ biến hình thành chính boss này, nếu game có. */
  #cardOf(boss) {
    const { transforms } = this.game.data;
    return transforms.forms.get(this.#data(boss).appr)?.card;
  }

  #close() {
    this.session.notify('Đã đóng cửa', 'Đã hết giờ. Hẹn lần sau.');
    this.session.enterPlace(TOWN);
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

  revive() {
    if (!this.#left(this.state.reviveAt) || !this.#paid(PRICE.REVIVE)) return;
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
    if (!this.#window()) return void this.#close();
    this.send();
  }
}
