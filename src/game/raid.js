import { starsFor } from './campaign.js';
import { DROPS, DROP_CHANCE, FULL_STAR, OPEN_LEVEL } from './data/raids.js';
import { monsterReward } from './formulas.js';
import { COINS } from './data/festival.js';
import * as msg from './messages.js';
import * as raidMsg from './raid-messages.js';
import { thingsOf } from './rewards.js';

const FEATURE = 'raid';
const MAX_STARS = 5;
const SWEEP_MAX = 40; // bằng 200 thể lực chia 5 mỗi lượt, giống số client cho nhập
const FIRST_RIVALS = [23, 61]; // chọn bot nào hiện tên ở mục những người qua đầu tiên
const chestKey = (chapter, difficulty) => `${chapter.id}-${difficulty}`;

/**
 * Phó bản ẩn: các chương truyện bên lề, mỗi chương vài độ khó, mỗi độ khó nhiều màn đánh lần lượt.
 * Chương, màn, quái và chỉ số quái đều lấy từ bảng của game; chỉ phần thưởng là tự đặt (data/raids.js).
 */
export class HiddenRaids {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, features: session.features, chapters: session.game.data.raids });
    this.state = this.features.get(FEATURE, { stars: {}, chests: [] });
  }

  starsOf = (id) => this.state.stars[id] ?? 0;
  /** Đã qua hết các màn của một độ khó chưa. */
  hasPassed = (chapter, difficulty = 0) => chapter.difficulties[difficulty].every((s) => this.starsOf(s.id));
  #starsIn = (sections) => sections.reduce((sum, s) => sum + this.starsOf(s.id), 0);
  #save = () => this.features.set(FEATURE, this.state);

  /** Chỗ của một màn: { chapter, difficulty, index, section }. */
  #find(id) {
    for (const chapter of this.chapters) {
      for (const [difficulty, sections] of chapter.difficulties.entries()) {
        const index = sections.findIndex((s) => s.id === id);
        if (index >= 0) return { chapter, difficulty, index, section: sections[index] };
      }
    }
    return null;
  }

  /** Màn mở lần lượt. Màn đầu của độ khó sau chờ qua độ khó trước; chương sau chờ đủ cấp và qua chương trước ở độ khó đầu. */
  #isOpen({ chapter, difficulty, index }) {
    const sections = chapter.difficulties[difficulty];
    if (this.starsOf(sections[index].id)) return true;
    if (index) return this.starsOf(sections[index - 1].id) > 0;
    if (this.session.character.level < Math.max(OPEN_LEVEL, sections[0].openLevel)) return false;
    if (difficulty) return this.hasPassed(chapter, difficulty - 1);
    const before = this.chapters[this.chapters.indexOf(chapter) - 1];
    return !before || this.hasPassed(before);
  }

  // ---- Thưởng ----

  #items = (list) => thingsOf(this.session.game, list);
  #levelOf = (section) => Math.max(...section.foes.map((id) => this.session.game.data.monsters.get(id).level));

  #passPrize(section) {
    const { exp, silver } = monsterReward({ level: this.#levelOf(section) });
    return { exp: Math.round(exp * 1.5), silver };
  }

  #drops = (difficulty) => this.#items(DROPS.slice(0, difficulty + 1).flatMap((d) => d.also ?? []).concat([DROPS[difficulty].ticket]));
  /** Tiền sự kiện đứng đầu: bảng kết quả trận chỉ hiện bốn món, kể cả bạc và kinh nghiệm. */
  #roll = ({ chapter, difficulty, index }, first) => [
    ...(this.session.festival?.coins(COINS.RAID + (index === chapter.difficulties[difficulty].length - 1 ? COINS.BOSS_ROUND : 0)) ?? []),
    ...this.#drops(difficulty).filter(() => first || this.random() < DROP_CHANCE),
    ...(this.session.camp?.finds() ?? []),
  ];

  #fullPrize(sections, difficulty) {
    const level = this.#levelOf(sections.at(-1));
    const { gift, silver, transform, items } = FULL_STAR[difficulty];
    return { reward: { gift, silver: silver * level, transform: transform * level }, items: this.#items(items) };
  }

  // ---- Gửi cho client ----

  #passedBy(place) {
    const { character, look, game } = this.session;
    const rivals = FIRST_RIVALS.map((step) => game.arenaBots.get(1 + ((place.section.id * step) % 60)));
    const self = this.starsOf(place.section.id) ? [{ name: character.name, appr: look }] : [];
    return [...self, ...rivals.map(({ name, appr }) => ({ name, appr }))];
  }

  #view(chapter) {
    return {
      id: chapter.id,
      difficulties: chapter.difficulties.map((sections, difficulty) => ({
        difficulty, prize: this.#fullPrize(sections, difficulty), claimed: this.state.chests.includes(chestKey(chapter, difficulty)),
        sections: sections.map((section, index) => {
          const place = { chapter, difficulty, index, section };
          return { id: section.id, open: this.#isOpen(place), stars: this.starsOf(section.id), pass: this.#passPrize(section), drops: this.#drops(difficulty), players: this.#passedBy(place) };
        }),
      })),
    };
  }

  /** Client không hỏi, nên server gửi trước khi vào game và mỗi khi có gì đổi. */
  send() {
    const { session } = this;
    if (session.character.level < OPEN_LEVEL) return;
    session.send(raidMsg.raidsBegin());
    for (const chapter of this.chapters) session.send(raidMsg.raidChapter(this.#view(chapter), session.game.itemMsg));
    session.send(raidMsg.raidsEnd());
    this.sentLevel = session.character.level;
  }

  /** Lên cấp có thể mở thêm chương. */
  levelChanged() {
    const { level } = this.session.character;
    const gates = [OPEN_LEVEL, ...this.chapters.map((c) => c.difficulties[0][0].openLevel)];
    if (gates.some((gate) => gate > (this.sentLevel ?? 0) && gate <= level)) this.send();
  }

  // ---- Đánh ----

  fight(id) {
    const { session } = this;
    const { game } = session;
    const place = this.#find(id);
    if (!place || !this.#isOpen(place) || !session.wallet.hasVigour()) return;
    const { section } = place;
    session.fight({
      foes: section.foes.map((foe) => ({ data: game.data.monsters.get(foe) })),
      background: String(section.background),
      spoils: () => ({ reward: this.#passPrize(section), items: this.#roll(place, !this.starsOf(id)) }),
      won: (battle) => {
        session.wallet.spendVigour();
        this.#won(place, battle);
      },
    });
  }

  #won({ section, chapter, difficulty, index }, battle) {
    const { session, state } = this;
    const { red } = battle.teams;
    const left = red.reduce((sum, f) => sum + Math.max(0, f.hp) / f.maxHp, 0) / red.length;
    const stars = starsFor({ fights: 1, turns: battle.turns, lost: 1 - left });
    const before = this.starsOf(section.id);
    if (stars > before) {
      state.stars[section.id] = stars;
      this.#save();
    }
    session.sendProgress();
    if (!before) this.send(); // có màn mới mở
    session.send(raidMsg.raidStars(section.id, this.starsOf(section.id)));
    if (!before && index === chapter.difficulties[difficulty].length - 1) session.achievements?.refresh();
  }

  // ---- Rương đủ sao, càn quét ----

  claimChest({ id, difficulty }) {
    const { session, state } = this;
    const chapter = this.chapters.find((c) => c.id === id);
    const sections = chapter?.difficulties[difficulty];
    if (!sections || state.chests.includes(chestKey(chapter, difficulty)) || this.#starsIn(sections) < sections.length * MAX_STARS) return;
    state.chests.push(chestKey(chapter, difficulty));
    this.#save();
    const { reward, items } = this.#fullPrize(sections, difficulty);
    session.reward(reward, items);
    session.send(msg.awardHint(reward, items, session.game.itemMsg));
    session.send(raidMsg.raidChestTaken(id, difficulty));
  }

  /** Màn đã đủ năm sao thì càn quét được, xong ngay. */
  sweep({ id, count }) {
    const { session } = this;
    const place = this.#find(id);
    if (!place || this.starsOf(id) < MAX_STARS || !session.wallet.hasVigour()) return;
    const rounds = Math.min(SWEEP_MAX, session.wallet.roundsLeft, Math.max(1, Math.trunc(count) || 1));
    session.send(raidMsg.raidSweepStarted(id, rounds));
    for (let i = 0; i < rounds; i += 1) {
      const reward = this.#passPrize(place.section);
      const items = this.#roll(place, false);
      session.wallet.spendVigour();
      const fits = session.gain(reward, items);
      session.send(msg.award(reward, [], session.game.itemMsg));
      session.send(msg.chest({}, items, session.game.itemMsg));
      if (!fits) break;
    }
    session.sendProgress();
    session.send(raidMsg.raidSweepStopped());
  }
}
