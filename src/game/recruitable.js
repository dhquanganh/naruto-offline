const OROCHIMARU = 100; // bảng gốc không ghi điều kiện phó bản, nhưng thẻ của ông ta chỉ rơi ở phó bản tinh anh

/** Những nhẫn giả chiêu mộ được trên máy này: có trong bảng dữ liệu và đủ hình để ra trận. */
export class Recruitable {
  constructor({ recruits, ninjas, upgrades, items }, art) {
    const previous = new Map([...upgrades].map(([from, to]) => [to, from]));
    /** Mã của dạng ban đầu, trước mọi lần thăng cấp. */
    this.familyOf = (id) => {
      let root = id;
      while (previous.has(root)) root = previous.get(root);
      return root;
    };
    /** Đã thăng cấp mấy lần. */
    this.stepOf = (id) => (previous.has(id) ? 1 + this.stepOf(previous.get(id)) : 0);
    /** Có người owned thì có đạt điều kiện "phải có required" không: cùng một người, bậc bằng hoặc cao hơn. */
    this.covers = (owned, required) => this.familyOf(owned) === this.familyOf(required) && this.stepOf(owned) >= this.stepOf(required);
    this.canUse = (id) => ninjas.has(id) && art.canFight(ninjas.get(id).appr);
    // Bảng của game đánh dấu cả các bậc +1, +2...; chiêu mộ thì chỉ lấy bậc đầu. elite: phải qua một phó bản tinh anh trước.
    this.list = [...recruits.values()].filter((r) => (r.listed || r.elite || r.id === OROCHIMARU) && !previous.has(r.id) && this.canUse(r.id)).map((r) => r.id);

    // Đối thủ ở bãi luyện tập: thắng ai thì có thể nhận thẻ chiêu mộ của người đó.
    const cardByAppr = new Map();
    for (const item of items.values()) {
      const ninja = ninjas.get(item.ninja);
      if (ninja) cardByAppr.set(ninja.appr, item);
    }
    this.sparring = this.list
      .filter((id) => recruits.get(id).listed)
      .map((id) => ({ ninja: ninjas.get(id), level: recruits.get(id).level, card: cardByAppr.get(ninjas.get(id).appr) }))
      .filter((s) => s.card)
      .sort((a, b) => a.level - b.level);
  }

  /** Chọn ngẫu nhiên đối thủ hợp với cấp người chơi. */
  pickSparring(level, count, random = Math.random) {
    const limit = Math.max(35, level + 10);
    const suitable = this.sparring.filter((s) => s.level <= limit);
    const picked = [];
    let pool = [];
    while (suitable.length && picked.length < count) {
      if (!pool.length) pool = [...suitable]; // ít người quá thì cho lặp lại
      picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
    }
    return picked;
  }
}
