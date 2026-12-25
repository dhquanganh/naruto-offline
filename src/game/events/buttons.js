import { campButton, diceButton, flowerButton, groupBuyButton, realmButton, thanksButton } from './messages.js';

/** Nút sự kiện hiện trên màn hình chính, và cấp bắt đầu thấy nó. settings: EventSettings. */
const BUTTONS = [
  { show: thanksButton, level: () => 1 },
  { show: diceButton, level: (settings) => settings.get('dice').level },
  { show: realmButton, level: (settings) => settings.get('realm').level },
  { show: groupBuyButton, level: (settings) => settings.get('groupBuy').level },
  { show: campButton, level: (settings) => settings.get('camp').level },
  { show: flowerButton, level: (settings) => settings.get('flowers').bouquets[0].level },
];

/** Bật tắt nút của những sự kiện mở theo cấp. */
export class EventButtons {
  constructor(session) {
    this.session = session;
    this.shown = new Set();
  }

  /** Gọi lúc vào game, mỗi khi có thể đã lên cấp, và khi trang quản lý đổi cấp mở. */
  check() {
    const { character, game } = this.session;
    for (const button of BUTTONS) {
      const on = character.level >= button.level(game.settings);
      if (on === this.shown.has(button)) continue;
      if (on) this.shown.add(button);
      else this.shown.delete(button);
      this.session.send(button.show(on));
    }
  }
}
