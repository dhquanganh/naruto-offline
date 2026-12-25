import * as worldModel from '../../models/world.model.js';
import { REALM, REALM_CELLS, THING } from '../data/fun.js';
import { awardHint } from '../messages.js';
import { midnight, weekStart } from '../metrics.js';
import * as msg from './messages.js';

const FEATURE = 'realm';
const STORE = 'realm';
const GOLD_TIMES = 'realmGold';
const WINNERS_SHOWN = 6;
const GOLD = 1; // cách quay client gửi lên: 0 dùng ngọc, 1 dùng nguyên bảo

/** Trúng ô nào. blessing: điểm chúc phúc dùng cho lần này, 100 điểm thì giải lớn dễ trúng gấp đôi. */
export function pickCell(blessing, random = Math.random) {
  const weights = REALM_CELLS.map(([, , weight, big]) => weight * (big ? 1 + blessing / 100 : 1));
  let left = random() * weights.reduce((a, b) => a + b, 0);
  return Math.max(0, weights.findIndex((w) => (left -= w) < 0));
}

/** Lục Đạo Bí Cảnh: thả linh hồn đi tìm báu vật bằng Ngọc trai đen hoặc nguyên bảo. */
export class SecretRealm {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random });
    this.state = session.features.get(FEATURE, { blessing: 0, pending: null });
  }

  #save(change) {
    Object.assign(this.state, change);
    this.session.features.set(FEATURE, this.state);
  }

  #prize = (cell) => ({ items: [{ item: this.session.game.data.items.get(REALM_CELLS[cell][0]), count: REALM_CELLS[cell][1] }].filter((i) => i.item) });
  get #goldMax() { return REALM.goldTimes + REALM.goldTimesPerVip * this.session.wallet.vip.level; }
  get #goldUsed() { return this.session.features.used(GOLD_TIMES); }

  /** Những người trúng giải lớn gần đây; server mới thì lấy tên các bot cho đủ bảng. */
  #winners() {
    const real = worldModel.get(STORE)?.winners ?? [];
    const big = REALM_CELLS.flatMap(([, , , top], i) => (top ? [i] : []));
    const bots = big.slice(0, WINNERS_SHOWN).map((cell, i) => ({ name: this.session.game.arenaBots.nameOf(40 + i * 11), cell }));
    return [...real, ...bots].slice(0, WINNERS_SHOWN).map(({ name, cell }) => ({ name, prize: this.#prize(cell) }));
  }

  #sendState = () => this.session.send(msg.realmState({ blessing: this.state.blessing, goldUsed: this.#goldUsed, goldMax: this.#goldMax }));

  /** Lần trước thoát game giữa chừng thì trao nốt quà. */
  start() { this.collect(); }

  open() {
    const { itemMsg } = this.session.game;
    const starts = weekStart(this.now());
    this.#sendState();
    this.session.send(msg.realmInfo({ starts, ends: midnight(starts, 7), ...REALM, cells: REALM_CELLS.map((_, i) => this.#prize(i)), winners: this.#winners() }, itemMsg));
  }

  bless() {
    const { session, state } = this;
    if (session.wallet.vip.level < 1 || state.blessing >= REALM.blessMax) return;
    if (!session.team.pay({ gold: REALM.blessPrice })) return session.notify('Không đủ nguyên bảo', `Cần ${REALM.blessPrice} nguyên bảo hoặc phiếu.`);
    this.#save({ blessing: Math.min(REALM.blessMax, state.blessing + REALM.blessing) });
    this.#sendState();
  }

  #charge(type) {
    const { features, team } = this.session;
    if (type === GOLD) {
      if (this.#goldUsed >= this.#goldMax || !team.pay({ gold: REALM.soulPrice })) return false;
      features.use(GOLD_TIMES);
      return true;
    }
    if (team.inventory.count(THING.BLACK_PEARL) < 1) return false;
    team.inventory.take(THING.BLACK_PEARL, 1);
    return true;
  }

  roll({ type, useWishValue }) {
    const { session, state } = this;
    this.collect();
    if (!this.#charge(type)) return session.notify('Chưa quay được', 'Không đủ Ngọc trai đen hoặc nguyên bảo, hay đã hết lượt trong ngày.');
    const used = useWishValue === 1 ? state.blessing : 0;
    const cell = pickCell(used, this.random);
    this.#save({ pending: cell, blessing: Math.min(REALM.blessMax, state.blessing - used + Math.floor(this.random() * 4)) });
    if (REALM_CELLS[cell][3]) {
      const winners = [{ name: session.character.name, cell }, ...(worldModel.get(STORE)?.winners ?? [])].slice(0, WINNERS_SHOWN);
      worldModel.save(STORE, { winners });
    }
    const { itemMsg } = session.game;
    this.#sendState();
    session.send(msg.realmWinners(this.#winners(), itemMsg));
    session.send(msg.realmWon(this.#prize(cell), itemMsg));
    session.send(msg.realmStop(cell));
  }

  /** Client gọi khi bàn quay dừng hẳn, hoặc khi đóng bảng. */
  collect() {
    const { pending } = this.state;
    if (pending === null) return;
    this.#save({ pending: null });
    const { items } = this.#prize(pending);
    this.session.reward({}, items);
    this.session.send(awardHint({}, items, this.session.game.itemMsg));
  }
}
