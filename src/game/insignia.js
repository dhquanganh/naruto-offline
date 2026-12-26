import { isMedal } from './art/insignia-art.js';

const FEATURE = 'insignia';

/**
 * Danh hiệu và huy chương người chơi chọn để hiện trên đầu, ở bảng Cài đặt của client (nút bánh răng cạnh bản đồ nhỏ). Mỗi thứ là một bùa đang có;
 * bùa nào có hình thì chọn được. Lúc đầu không hiện gì, như bản gốc,
 * trừ buff tự tạo được gắn hiệu ứng ở trang quản lý: nó tự hiện cho tới khi người chơi chọn thứ khác.
 */
export class Insignia {
  constructor(session) {
    this.session = session;
  }

  /** { title, medal }: mỗi ô là { id, kind } của bùa đã chọn, null là không hiện, chưa chọn bao giờ thì không có. */
  get #chosen() { return this.session.features.get(FEATURE, {}); }

  /** Các bùa đang có kèm danh hiệu Đấu trường: [{ boost, left, effect, shown }]. effect là mã hình, 0 nếu không có hình. */
  list() {
    const { team, arena, game } = this.session;
    const { title, medal } = this.#chosen;
    const own = [...team.boosts.list(), ...(arena?.titleBoost ? [{ boost: arena.titleBoost, left: arena.titleBoost.seconds }] : [])];
    const rows = own.map((row) => ({ ...row, effect: game.insigniaArt.canShow(row.boost.effect) ? row.boost.effect : 0, shown: false }));
    for (const [chosen, ofMedals] of [[title, false], [medal, true]]) {
      if (chosen === null) continue;
      const usable = rows.filter((r) => r.effect && isMedal(r.effect) === ofMedals);
      // Danh hiệu lên bậc, bùa đổi cấp thì mã khác đi nhưng vẫn cùng loại.
      const row = chosen ? usable.find((r) => r.boost.id === chosen.id) ?? usable.find((r) => r.boost.kind === chosen.kind) : usable.findLast((r) => r.boost.showsItself);
      if (row) row.shown = true;
    }
    return rows;
  }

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
