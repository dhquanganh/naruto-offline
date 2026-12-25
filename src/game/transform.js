import { DID } from './activity.js';
import { LOOK } from './boosts.js';
import { statsOfProp } from './equipment.js';
import * as sceneMsg from './messages.js';
import * as msg from './transform-messages.js';

const FEATURE = 'transform';
const POINTS_PER_BUY = 1000;
const BUY_PRICE = 100;
const MAIN = sceneMsg.MAIN_FIGHTER_ID;

/** Biến hình của nhân vật chính: luyện cấp bằng sức mạnh biến hình, và mượn hình của nhẫn giả khác. Bảng apprnew.xml. */
export class Transform {
  constructor(session) {
    Object.assign(this, { session, character: session.character, game: session.game, features: session.features });
    this.data = this.game.data.transforms;
    this.state = this.features.get(FEATURE, { level: 1, exp: 0, points: 0, cards: {}, evolved: [], ownSkills: false });
  }

  #save = () => this.features.set(FEATURE, this.state);
  #row = () => this.data.levels[this.state.level - 1];

  // ---- Ảnh hưởng lên nhân vật ----

  /** Chỉ số cộng thêm từ cấp biến hình, chỉ nhân vật chính có. */
  bonusOf(id) {
    if (id !== MAIN) return {};
    const bonus = {};
    for (const { type, value } of this.#row()?.props ?? []) for (const stat of statsOfProp(type)) bonus[stat] = (bonus[stat] ?? 0) + value;
    return bonus;
  }

  /** Nhẫn giả đang mượn hình, undefined nếu đang là chính mình. */
  get form() {
    const { active, data } = this.session.team.boosts;
    const effect = active.flatMap((b) => data.get(b.id).effects).find((e) => e.type === LOOK);
    return effect && this.game.data.ninjas.get(effect.value);
  }

  /** Hình ra trận và chiêu của nhân vật chính. ninja: khi không biến hình. */
  fighter(ninja) {
    const { form } = this;
    if (!form) return {};
    return { appr: form.appr, slots: this.state.ownSkills ? ninja.slots : form.slots };
  }

  status = () => ({ appr: this.session.look, formSkills: !this.state.ownSkills });

  // ---- Lệnh của người chơi ----

  send() {
    const { cards, evolved } = this.state;
    this.session.send(msg.transformInfo(this.state, Object.entries(cards), evolved));
  }

  #sendBase = () => this.session.send(msg.transformBase(this.state));

  gain(points) {
    this.state.points += points;
    this.#save();
    this.#sendBase();
  }

  buyPoints() {
    if (this.session.team.pay({ gold: BUY_PRICE })) this.gain(POINTS_PER_BUY);
  }

  /** Mỗi điểm sức mạnh là một kinh nghiệm. amount: dùng tối đa bấy nhiêu điểm. */
  #train(amount) {
    const { state } = this;
    const points = state.points;
    let left = Math.min(amount, points);
    if (left <= 0 || state.level >= this.data.levels.length) return;
    const before = state.level;
    while (left > 0 && state.level < this.data.levels.length) {
      const need = this.#row().exp - state.exp;
      const part = Math.min(need, left);
      left -= part;
      state.points -= part;
      state.exp += part;
      if (state.exp < this.#row().exp) break;
      state.level += 1;
      state.exp = 0;
      if (state.level > before) break; // mỗi lần bấm lên nhiều nhất một cấp
    }
    this.#save();
    this.#sendBase();
    this.session.activity?.record(DID.TRANSFORM, { amount: points - state.points });
    if (state.level === before) return;
    this.sendBonus();
    this.session.team.refresh();
    this.session.story?.happened('transform');
  }

  train = () => this.#train(1);
  levelUp = () => this.#train(Infinity);

  sendBonus = () => this.session.send(msg.transformBonus(this.#row()?.props ?? []));

  #unlocked = (form) => Boolean(form) && this.state.level >= form.level;

  use({ app }) {
    const form = this.data.forms.get(app);
    if (this.session.battle || !this.#unlocked(form)) return;
    const { state } = this;
    const evolved = state.evolved.includes(app);
    if (!evolved) {
      if (form.cost > 0) {
        if (!this.session.team.pay({ silver: form.cost })) return;
      } else if (state.cards[app] > 0) {
        this.#setCards(app, state.cards[app] - 1);
      } else {
        this.session.notify('Chưa biến hình được', 'Hình này cần thẻ biến hình. Dùng thẻ để có lượt, hoặc tiến hóa để dùng mãi mãi.');
        return;
      }
    }
    this.#wear(evolved ? form.upgradeBoost : form.boost);
    this.session.achievements?.collect('forms', app);
  }

  /** Bùa của hình đã tiến hóa: dùng vĩnh viễn, dù bảng của game chỉ ghi 30 ngày. */
  isForever = (boost) => this.state.evolved.some((appr) => this.data.forms.get(appr)?.upgradeBoost === boost);

  #wear(boost) {
    this.session.team.boosts.use(boost, { force: true });
    this.session.lookChanged();
  }

  #setCards(app, count) {
    this.state.cards[app] = count;
    this.#save();
    this.session.send(msg.transformCards(app, count));
  }

  /** Thẻ của Akatsuki, dùng một thẻ còn được thêm một lượt biến hình trong bảng. */
  cardUsed(itemId) {
    const form = [...this.data.forms.values()].find((f) => f.card === itemId && f.cost <= 0);
    if (form) this.#setCards(form.appr, (this.state.cards[form.appr] ?? 0) + 1);
  }

  /** Tiến hóa: từ đó biến hình này miễn phí, không hết hạn và mạnh hơn. */
  evolve({ appr }) {
    const form = this.data.forms.get(appr);
    const { state } = this;
    if (!this.#unlocked(form) || state.evolved.includes(appr)) return;
    if (state.cards[appr] > 0) this.#setCards(appr, state.cards[appr] - 1);
    else if (!this.session.team.pay({ gold: form.evolvePrice })) return;
    state.evolved.push(appr);
    this.#save();
    this.session.send(msg.transformEvolved(appr));
    this.#wear(form.upgradeBoost);
    this.session.achievements?.refresh();
  }

  useFormSkills({ useskill }) {
    this.state.ownSkills = !useskill;
    this.#save();
  }

  // ---- Dành cho trang quản lý ----

  get maxLevel() { return this.data.levels.length; }

  put({ level, points, evolved }) {
    const { state } = this;
    if (level !== undefined && level !== state.level) Object.assign(state, { level: Math.min(this.maxLevel, level), exp: 0 });
    if (points !== undefined) state.points = points;
    if (evolved) state.evolved = evolved.filter((appr) => this.data.forms.has(appr));
    this.#save();
    this.#sendBase();
    this.sendBonus();
  }

  /** Đổi hình ngay, không xét cấp hay thẻ. appr 0 là trở về hình của mình. */
  become(appr) {
    const { boosts } = this.session.team;
    const form = this.data.forms.get(appr);
    if (form) this.#wear(this.state.evolved.includes(appr) ? form.upgradeBoost : form.boost);
    else {
      for (const { id } of boosts.active.filter((b) => boosts.data.get(b.id).effects.some((e) => e.type === LOOK))) boosts.clear(id);
      this.session.lookChanged();
    }
  }
}
