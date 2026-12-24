import { DID } from './activity.js';
import { BOSS_LEVELS, DESERT, FLEE_AT, KILL_REWARD, OPEN_LEVEL, PRICE, SPOTS, SUMMON_MINUTES, WINDOWS } from './data/boss.js';
import { SLOT_KEY } from './bonds.js';
import * as msg from './boss-messages.js';
import { today } from './features.js';
import { bossStats, monsterReward } from './formulas.js';
import * as sceneMsg from './messages.js';
import { TOWN } from './data/world.js';

const FEATURE = 'boss';
const MINUTE = 60_000;
const REVIVE_MS = 30_000;
const POTION_MS = 60_000;
const JUMP_MS = 15_000;
const CHEER_ARCANA = 25;
const CHEER = { specialAttack: 500, attack: 300 }; // ghi trong lời mô tả nút cổ vũ
const CHEER_MAX = 10;
const TAILED_SHARDS = Array.from({ length: 9 }, (_, i) => 21_609 + i * 100); // tinh linh Nhất Vĩ tới Cửu Vĩ, 30 cái ghép thành khế ước
const MAX_TURNS = 30; // hết từng này hiệp thì hai bên tạm lui, máu giữ nguyên
const ANSWER = { ENTER: '@boss_enter', CALL: '@boss_call', CLOSE: '@close' };
const clock = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** Boss thế giới của một người chơi: máu boss và máu cả đội giữ nguyên giữa các trận. */
export class WorldBoss {
  constructor(session, { now = () => new Date(), random = Math.random } = {}) {
    Object.assign(this, { session, now, random, game: session.game, features: session.features });
    this.state = this.features.get(FEATURE, { key: '' });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #time = () => this.now().getTime();
  #left = (until) => Math.max(0, Math.ceil((until - this.#time()) / 1000));

  /** Khung giờ đang mở: { key, until }, hoặc null. */
  #window() {
    const now = this.now();
    const minutes = now.getHours() * 60 + now.getMinutes();
    const slot = WINDOWS.findIndex((w) => minutes >= w.from && minutes < w.to);
    if (slot >= 0) return { key: `${today()}#${slot}`, slot, until: now.getTime() + (WINDOWS[slot].to - minutes) * MINUTE - now.getSeconds() * 1000 };
    const { summon } = this.state;
    return summon && summon.until > now.getTime() ? { key: summon.key, slot: WINDOWS.length, until: summon.until } : null;
  }

  /** Mỗi ngày và mỗi khung giờ một boss khác nhau. */
  #pick(slot) {
    const { bosses } = this.game.data;
    const families = [...bosses.values()];
    const days = Math.floor(this.#time() / (24 * 60 * MINUTE));
    const [low, high] = BOSS_LEVELS;
    const level = Math.min(high, Math.max(low, this.session.character.level));
    const family = families[(days * (WINDOWS.length + 1) + slot) % families.length];
    return family.get(level) ?? [...family.values()].at(-1);
  }

  #bossOf = () => this.game.data.bossById.get(this.state.bossId);

  /** Bắt đầu một lượt boss mới nếu khung giờ này chưa có. */
  #begin({ key, slot }) {
    if (this.state.key === key) return;
    const boss = this.#pick(slot);
    const { hp } = bossStats(boss, this.session.team.strength);
    this.state = { ...this.state, key, bossId: boss.id, hp, maxHp: hp, damage: 0, spot: 0, team: {}, cheers: 0, reviveAt: 0, potionAt: 0, jumpAt: 0 };
    this.#save();
  }

  // ---- Lời mời của NPC ----

  /** Gọi khi chọn dòng về boss trong hội thoại, và khi trả lời tiếp. */
  talk(npc, command) {
    const { session } = this;
    if (session.character.level < OPEN_LEVEL) return session.notify('Chưa đủ cấp', `Hoang mạc Lục Đạo mở từ cấp ${OPEN_LEVEL}.`);
    if (command === ANSWER.ENTER) return this.enter();
    if (command === ANSWER.CALL) return this.summon();
    const open = this.#window();
    const hours = WINDOWS.map((w) => `${clock(w.from)}-${clock(w.to)}`).join(' và ');
    const called = this.features.used('bossCall') > 0;
    const options = [
      open && { label: 'Vào hoang mạc', command: ANSWER.ENTER },
      !open && !called && { label: 'Triệu hồi boss ngay', command: ANSWER.CALL },
      { label: 'Để sau', command: ANSWER.CLOSE },
    ].filter(Boolean);
    const tell = open ? `Có kẻ đang phá phong ấn ở Hoang mạc Lục Đạo. Còn ${Math.ceil(this.#left(open.until) / 60)} phút.`
      : `Mỗi ngày hoang mạc mở lúc ${hours}. ${called ? 'Hôm nay ngươi đã triệu hồi rồi.' : 'Ngươi có thể tự triệu hồi thêm một lần mỗi ngày.'}`;
    return session.send(sceneMsg.npcDialog(npc, tell, options));
  }

  summon() {
    if (this.#window() || this.features.used('bossCall')) return;
    this.features.use('bossCall');
    this.state.summon = { key: `${today()}#call`, until: this.#time() + SUMMON_MINUTES * MINUTE };
    this.#save();
    this.enter();
  }

  enter() {
    const open = this.#window();
    if (!open || this.session.character.level < OPEN_LEVEL) return this.session.notify('Chưa tới giờ', 'Gặp Ibiki ở Làng Lá để biết giờ mở Hoang mạc Lục Đạo.');
    this.#begin(open);
    this.session.enterPlace(DESERT);
  }

  // ---- Trong hoang mạc ----

  placeEntered(place) {
    this.#showBoss(place);
    this.send();
  }

  #showBoss(place = this.session.place) {
    const { hp, spot } = this.state;
    const boss = this.#bossOf();
    const at = place.map.nearest(SPOTS[spot % SPOTS.length], place.map.connected(place.spawn));
    this.session.showSquads(hp > 0 ? [{ data: boss, at, squad: 0, worldBoss: true }] : []);
  }

  send() {
    const { state, session } = this;
    if (!state.bossId) return;
    const [target] = session.monsters.values();
    const { x, y } = target ?? session.position;
    session.send(msg.bossInfo({ id: state.bossId, x, y, hp: state.hp, maxHp: state.maxHp }));
    session.send(msg.bossDamage(session.character.name, state.damage, state.maxHp));
    session.send(msg.bossTeam(this.#team()));
    session.send(msg.bossTimers({ potion: this.#left(state.potionAt), jump: this.#left(state.jumpAt), revive: this.#left(state.reviveAt) }));
  }

  /** Máu từng người trong đội hình, theo vị trí. */
  #team = () => this.session.team.battleSpecs().map((f) => {
    const pos = this.session.team.formation.indexOf(f.battleId);
    return { pos, id: f.battleId, maxHp: f.hp, hp: Math.round(f.hp * (this.state.team[f.battleId] ?? 1)) };
  });

  fight() {
    const { session, state } = this;
    if (!this.#window()) return this.#close();
    if (this.#left(state.reviveAt) || state.hp <= 0) return undefined;
    const boss = bossStats(this.#bossOf(), session.team.strength);
    const ready = this.#team();
    const startHp = Object.fromEntries(ready.map((f) => [f.id, f.hp]));
    if (ready.every((f) => f.hp <= 0)) return undefined;
    const before = state.hp;
    return session.fight({
      foes: [{ data: { ...boss, hp: state.maxHp, startHp: state.hp } }],
      background: session.place.map.background,
      red: (spec) => ({ ...spec, startHp: startHp[spec.battleId], attack: spec.attack.map((v) => v + CHEER.attack * state.cheers), specialAttack: spec.specialAttack + CHEER.specialAttack * state.cheers }),
      always: true,
      maxTurns: MAX_TURNS,
      spoils: (battle) => this.#spoils(before - battle.teams.blue[0].hp),
      won: (battle) => this.#after(battle),
      lost: (battle) => this.#after(battle),
    });
  }

  /** Thưởng theo phần máu boss vừa đánh mất: cả con boss đáng giá bằng 25 trận cùng cấp. */
  #spoils(damage) {
    const share = Math.max(0, damage) / this.state.maxHp;
    const { exp, silver, fame } = monsterReward({ level: this.#bossOf().level });
    const reward = { exp: Math.round(exp * 25 * share), silver: Math.round(silver * 25 * share), fame: Math.round(fame * 25 * share) };
    return { reward, items: [] };
  }

  #after(battle) {
    const { session, state } = this;
    const percent = () => (state.hp / state.maxHp) * 100;
    const was = percent();
    const [boss] = battle.teams.blue;
    state.damage += state.hp - boss.hp;
    state.hp = boss.hp;
    for (const f of battle.teams.red) state.team[f.id] = f.hp / f.maxHp;
    if (battle.teams.red.every((f) => f.hp <= 0)) state.reviveAt = this.#time() + REVIVE_MS;
    const fled = FLEE_AT.find((mark) => was > mark && percent() <= mark);
    if (state.hp <= 0) this.#killed();
    else if (fled) {
      state.spot += 1;
      session.notify('Boss bỏ chạy', `Máu boss xuống dưới ${fled}%. Hắn dùng nhẫn thuật không gian để trốn sang chỗ khác.`);
    }
    this.#save();
    session.activity?.record(DID.BOSS);
    this.#showBoss();
    session.sendProgress();
    this.send();
  }

  #killed() {
    const { session } = this;
    const shard = TAILED_SHARDS[Math.floor(this.random() * TAILED_SHARDS.length)];
    const items = [[250_040, 2], [250_041, 2], [SLOT_KEY, 1], [shard, 5]].map(([id, count]) => ({ item: this.game.data.items.get(id), count })).filter((i) => i.item);
    session.reward(KILL_REWARD, items);
    session.send(sceneMsg.awardHint(KILL_REWARD, items, this.game.itemMsg));
    session.story.happened('boss');
  }

  #close() {
    this.session.notify('Hoang mạc đã đóng', 'Đã hết giờ. Hẹn lần sau.');
    this.session.enterPlace(TOWN);
  }

  // ---- Thuốc, dịch chuyển, hồi sinh, cổ vũ ----

  #paid(price) {
    if (this.session.place?.key !== DESERT || this.session.battle) return false;
    if (this.session.team.pay({ gold: price })) return true;
    this.session.notify('Không đủ nguyên bảo', `Cần ${price} nguyên bảo hoặc phiếu.`);
    return false;
  }

  potion() {
    if (this.#left(this.state.potionAt) || this.#left(this.state.reviveAt) || !this.#paid(PRICE.POTION)) return;
    Object.assign(this.state, { team: {}, potionAt: this.#time() + POTION_MS });
    this.#save();
    this.send();
  }

  revive() {
    if (!this.#left(this.state.reviveAt) || !this.#paid(PRICE.REVIVE)) return;
    Object.assign(this.state, { team: {}, reviveAt: 0 });
    this.#save();
    this.send();
  }

  jump() {
    if (this.#left(this.state.jumpAt) || this.#left(this.state.reviveAt) || !this.#paid(PRICE.JUMP)) return;
    this.state.jumpAt = this.#time() + JUMP_MS;
    this.#save();
    const { map, spawn } = this.session.place;
    const spots = SPOTS.map((at) => map.nearest(at, map.connected(spawn)));
    this.session.teleport(spots[Math.floor(this.random() * spots.length)]);
    this.send();
  }

  cheer() {
    const { session, state } = this;
    if (session.place?.key !== DESERT || state.cheers >= CHEER_MAX || !session.team.pay({ arcana: CHEER_ARCANA })) return;
    state.cheers += 1;
    this.#save();
    session.send(msg.cheered(state.cheers));
  }

  /** Client hỏi đều đặn khi đang ở trong hoang mạc; cũng là lúc kiểm tra hết giờ và hồi sinh xong. */
  poll() {
    if (this.session.place?.key !== DESERT || this.session.battle) return;
    if (!this.#window()) return void this.#close();
    if (this.state.reviveAt && !this.#left(this.state.reviveAt)) {
      Object.assign(this.state, { team: {}, reviveAt: 0 });
      this.#save();
    }
    this.send();
  }
}
