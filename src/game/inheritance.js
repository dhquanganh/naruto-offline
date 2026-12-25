import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { CARDS } from './data/ladder.js';
import { awardHint } from './messages.js';
import { PERK } from './vip.js';

const LEVEL = 50; // client hiện nút trong bảng Đội hình từ cấp này
const LOWEST_RANK = 4; // chỉ người từ hạng B mới có trong hai danh sách của client
/** Phần chuyển được, client tính sẵn theo hai số này để cho xem trước. */
const NORMAL = 0.8;
const PERFECT = 1;
// ƯỚC LƯỢNG: hai mức giá.
const silverPrice = (level) => 10_000 * level;
const GOLD_PRICE = 500;

/**
 * Truyền thừa nhẫn giả: điểm bồi dưỡng chuyển sang người kế thừa, huyết kế đổi chỗ cho nhau. Người truyền về lại bậc đầu và đóng hết bát môn,
 * đổi lại được hoàn kinh nghiệm và mảnh lõi bát môn, số thẻ và các loại cuộn đã dùng để thăng cấp. Tỉ lệ và luật lấy theo lời ghi trên bảng.
 */
export class Inheritance {
  constructor(session) {
    this.session = session;
  }

  #valid({ fightid: from, inheritid: to }) {
    const { character, team, game } = this.session;
    const suits = (id) => team.owned.has(id) && game.data.ninjas.get(id).rank >= LOWEST_RANK;
    return character.level >= LEVEL && from !== to && suits(from) && suits(to);
  }

  /** Những gì đã tốn để thăng cấp một người từ bậc đầu: số thẻ, và [vật phẩm, số lượng]. */
  #spentOn(id) {
    const { data, recruitable } = this.session.game;
    const steps = recruitable.stepsFrom(recruitable.familyOf(id)).slice(1, recruitable.stepOf(id) + 1);
    const items = new Map();
    let cards = 0;
    for (const row of steps.map((step) => data.recruits.get(step))) {
      for (const { type, amount } of row?.costs ?? []) if (type === CARDS) cards += amount;
      for (const { id: item, count } of row?.items ?? []) items.set(item, (items.get(item) ?? 0) + count);
    }
    return { cards, items };
  }

  preview(data) {
    if (!this.#valid(data)) return;
    const { session } = this;
    const { fightid } = data;
    const gates = session.gates.spentOn(fightid);
    const { cards, items } = this.#spentOn(fightid);
    const scrolls = [...items.values()].reduce((a, b) => a + b, 0);
    const w = new BinaryWriter().ints(fightid, ...session.foster.pointsOf(fightid), gates.chakra, gates.shards, cards, scrolls, silverPrice(session.character.level), GOLD_PRICE);
    session.send([S2C.INHERIT_INFO, w.end()]);
  }

  /** inherittype 1: truyền thừa hoàn mỹ, giữ nguyên trọn vẹn, dành cho VIP 9. */
  inherit(data) {
    if (!this.#valid(data)) return;
    const { session } = this;
    const { team, game } = session;
    const { fightid: from, inheritid: to, inherittype } = data;
    const perfect = inherittype === 1;
    if (perfect && !session.wallet.perk(PERK.PERFECT_INHERIT)) return;
    if (!team.pay(perfect ? { gold: GOLD_PRICE } : { silver: silverPrice(session.character.level) })) return;
    const rate = perfect ? PERFECT : NORMAL;
    const back = (amount) => Math.floor(amount * rate);
    const gates = session.gates.spentOn(from);
    const { cards, items } = this.#spentOn(from);
    session.foster.pass(from, to, rate);
    session.kekkei.swap(from, to);
    session.gates.clear(from);
    team.changeRank(from, game.recruitable.familyOf(from));
    const reward = { cards: back(cards), gateChakra: back(gates.chakra), gateShards: back(gates.shards) };
    const things = [...items].map(([id, count]) => ({ item: game.data.items.get(id), count: back(count) })).filter(({ item, count }) => item && count);
    session.send([S2C.INHERITED, new BinaryWriter().int(from).end()]);
    session.reward(reward, things);
    if (things.length || Object.values(reward).some(Boolean)) session.send(awardHint(reward, things, game.itemMsg));
  }
}
