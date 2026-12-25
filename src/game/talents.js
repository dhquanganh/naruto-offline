import { MAIN_FIGHTER_ID } from './messages.js';

const plain = (name) => name.replace(/<[^>]*>/g, '').trim();
const SHOWN = 4; // khung thông báo chỉ hiện được chừng này dòng

/**
 * Thiên phú theo đồng hành sở hữu. Bảng của game ghi mỗi thiên phú cần những nhẫn giả nào, ở bậc nào, và huyết kế của chính người mang nó
 * phải đạt cấp mấy. Đủ hết thì thiên phú mới có tác dụng; client tự tính lại để ghi "Đang kích hoạt" hay "chưa kích hoạt".
 */
export class Talents {
  constructor(session) {
    this.session = session;
    this.on = this.#listOn();
    this.roster = this.#roster;
  }

  get #roster() {
    return [...this.session.team.owned].join();
  }

  /** Bậc cao nhất đang có của từng nhẫn giả: gốc -> số lần thăng cấp. */
  get #steps() {
    const { team, game: { recruitable } } = this.session;
    const steps = new Map();
    for (const id of team.owned) steps.set(recruitable.familyOf(id), Math.max(recruitable.stepOf(id), steps.get(recruitable.familyOf(id)) ?? 0));
    return steps;
  }

  /** Những thiên phú đang bật của một người. */
  activeOf(id, ninja, steps = this.#steps) {
    const { recruitable, data } = this.session.game;
    const level = this.session.kekkei?.levelOf(id) ?? 0;
    return ninja.talents.filter((t) => {
      const talent = data.talents.get(t);
      return talent && level >= talent.kekkei && talent.needs.every((need) => (steps.get(recruitable.familyOf(need)) ?? -1) >= recruitable.stepOf(need));
    });
  }

  /** Thiên phú có điều kiện đang bật của cả đội: "mã người:mã thiên phú" -> câu để thông báo. */
  #listOn() {
    const { team, game: { data, recruitable } } = this.session;
    const steps = this.#steps;
    const on = new Map();
    for (const id of [MAIN_FIGHTER_ID, ...team.owned]) {
      const ninja = team.recordOf(id);
      for (const t of this.activeOf(id, ninja, steps)) {
        const { name, needs, kekkei } = data.talents.get(t);
        if (needs.length || kekkei) on.set(`${id === MAIN_FIGHTER_ID ? id : recruitable.familyOf(id)}:${t}`, `${team.nameOf(id)}: ${plain(name)}`);
      }
    }
    return on;
  }

  /** Gọi sau khi đội hay huyết kế thay đổi: báo những thiên phú vừa bật. */
  check() {
    const before = this.on;
    this.on = this.#listOn();
    if (this.roster !== this.#roster) {
      this.roster = this.#roster;
      this.session.kekkei?.send(); // thăng cấp là đổi mã, client phải biết huyết kế theo mã mới
    }
    const added = [...this.on].filter(([key]) => !before.has(key)).map(([, text]) => text);
    if (!added.length) return;
    const rest = added.length - SHOWN;
    this.session.notifyLater('Thiên phú vừa kích hoạt', [...added.slice(0, SHOWN), rest > 0 && `và ${rest} thiên phú khác`].filter(Boolean).join('<br>'));
  }
}
