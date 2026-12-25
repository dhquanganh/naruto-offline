const FEATURE = 'metrics';
export const OPENING_DAYS = 7;
export const CLAIM_DAYS = 3; // hết kỳ khai mở còn chừng này ngày để nhận thưởng

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (time) => { const d = new Date(time); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** 0 giờ thứ Hai của tuần chứa thời điểm này. */
export function weekStart(time) {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)).getTime();
}
/** Số thứ tự của tuần, để những thứ xoay vòng theo tuần biết tới lượt nào. */
export const weekNo = (time) => Math.round(weekStart(time) / (7 * 86_400_000));
/** 0 giờ của ngày cách đó days ngày. Cộng theo lịch để không lệch khi đổi giờ. */
export const midnight = (time, days = 0) => { const d = new Date(time); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime(); };

/**
 * Đếm những gì người chơi làm được theo từng kỳ: hôm nay, tuần này, bảy ngày khai mở của nhân vật, và từ trước tới giờ.
 * Các hoạt động, bảng đua và quà nạp đều đọc số ở đây.
 */
export class Metrics {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { features: session.features, now });
    this.state = this.features.get(FEATURE, { opening: now(), totals: {} });
    this.watchers = [];
  }

  /** Bảy ngày khai mở tính từ lần đầu nhân vật vào game có phần này, tròn ngày. */
  get openingStart() { return midnight(this.state.opening); }
  get openingEnd() { return midnight(this.state.opening, OPENING_DAYS); }

  #keyOf(period) {
    const now = this.now();
    if (period === 'day') return dayKey(now);
    if (period === 'week') return dayKey(weekStart(now));
    if (period === 'opening') return now < this.openingEnd ? 'opening' : null; // hết kỳ thì chốt số
    return 'ever';
  }

  #bucket(period, create) {
    const { totals } = this.state;
    const key = this.#keyOf(period);
    if (create && key && totals[period]?.key !== key) {
      if (period === 'week' && totals.week) totals.lastWeek = totals.week;
      totals[period] = { key, counts: {} };
    }
    const bucket = totals[period];
    return period === 'opening' || bucket?.key === key ? bucket : undefined;
  }

  add(metric, amount) {
    if (!(amount > 0)) return;
    for (const period of ['day', 'week', 'opening', 'ever']) {
      if (!this.#keyOf(period)) continue;
      const { counts } = this.#bucket(period, true);
      counts[metric] = (counts[metric] ?? 0) + amount;
    }
    this.features.set(FEATURE, this.state);
    for (const watch of this.watchers) watch(metric);
  }

  get = (period, metric) => this.#bucket(period, false)?.counts[metric] ?? 0;

  /** Số của tuần vừa qua, cho những bảng nhận thưởng vào thứ Hai. */
  lastWeek(metric) {
    const { week, lastWeek } = this.state.totals;
    const key = dayKey(midnight(weekStart(this.now()), -7));
    return [week, lastWeek].find((b) => b?.key === key)?.counts[metric] ?? 0;
  }

  /** Client chỉ đọc được số 32 bit. */
  shown = (period, metric) => Math.min(2_000_000_000, Math.floor(this.get(period, metric)));
}
