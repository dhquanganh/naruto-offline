import { isMedal } from './art/insignia-art.js';

const FEATURE = 'insignia';
const NONE = { title: null, medal: null };

/**
 * Danh hiệu và huy chương người chơi chọn để hiện trên đầu, ở bảng Cài đặt của client (nút bánh răng cạnh bản đồ nhỏ). Mỗi thứ là một bùa đang có;
 * bùa nào có hình thì chọn được. Lúc đầu không hiện gì, như bản gốc.
 */
export class Insignia {
  constructor(session) {
    this.session = session;
  }

  /** { title, medal }: mỗi ô là { id, kind } của bùa đã chọn, null là không hiện. */
  get #chosen() { return { ...NONE, ...this.session.features.get(FEATURE, NONE) }; }

  /** Các bùa đang có kèm danh hiệu Đấu trường: [{ boost, left, effect, shown }]. effect là mã hình, 0 nếu không có hình. */
  list() {
    const { team, arena, game } = this.session;
    const { title, medal } = this.#chosen;
    const own = [...team.boosts.list(), ...(arena?.titleBoost ? [{ boost: arena.titleBoost, left: arena.titleBoost.seconds }] : [])];
    const rows = own.map((row) => ({ ...row, effect: game.insigniaArt.canShow(row.boost.effect) ? row.boost.effect : 0, shown: false }));
    for (const [chosen, ofMedals] of [[title, false], [medal, true]]) {
      const usable = chosen ? rows.filter((r) => r.effect && isMedal(r.effect) === ofMedals) : [];
      // Danh hiệu lên bậc, bùa đổi cấp thì mã khác đi nhưng vẫn cùng loại.
      const row = usable.find((r) => r.boost.id === chosen.id) ?? usable.find((r) => r.boost.kind === chosen.kind);
      if (row) row.shown = true;
    }
    return rows;
  }

  /** Những thứ đang hiện, để người khác cũng thấy. */
  get shown() { return this.list().filter((r) => r.shown); }

  /** Người chơi bấm Lưu trong bảng Cài đặt: mỗi ô một lệnh. vip: ô huy chương; buffid từ 0 trở xuống là không hiện. */
  choose({ buffid, vip }) {
    const medal = vip === true;
    const row = this.list().find((r) => r.boost.id === buffid && r.effect && isMedal(r.effect) === medal);
    if (!row && !(buffid <= 0)) return;
    const { features } = this.session;
    features.set(FEATURE, { ...this.#chosen, [medal ? 'medal' : 'title']: row ? { id: row.boost.id, kind: row.boost.kind } : null });
    this.session.boostsChanged();
  }
}
