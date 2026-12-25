import { BOUQUETS, CAMP, DICE, GROUP_BUY, REALM } from '../data/fun.js';
import { campButton, diceButton, flowerButton, groupBuyButton, realmButton, thanksButton } from './messages.js';

/** Nút sự kiện hiện trên màn hình chính, từ cấp nào. */
const BUTTONS = [
  { level: 1, on: thanksButton },
  { level: DICE.level, on: diceButton },
  { level: REALM.level, on: realmButton },
  { level: GROUP_BUY.level, on: groupBuyButton },
  { level: CAMP.level, on: campButton },
  { level: BOUQUETS[0].level, on: flowerButton },
];

/** Bật nút của những sự kiện mở theo cấp. */
export class EventButtons {
  constructor(session) {
    this.session = session;
    this.shown = new Set();
  }

  /** Gọi lúc vào game và mỗi khi có thể đã lên cấp. */
  check() {
    for (const button of BUTTONS) {
      if (this.shown.has(button) || this.session.character.level < button.level) continue;
      this.shown.add(button);
      this.session.send(button.on(true));
    }
  }
}
