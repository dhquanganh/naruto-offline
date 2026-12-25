import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { EVENT_RATE, EVENT_WEEKDAYS, OPEN_LEVEL as TREASURE_LEVEL } from './data/escort.js';
import { HOLIDAYS } from './data/holidays.js';
import { solarOf } from './lunar.js';
import { thingsOf } from './rewards.js';
import { plainName } from './text.js';

const FEATURE = 'holiday';
const TREASURE_NEWS = 'treasureNews';
const RATES_PANEL = 1; // mã nút nhân thưởng trong gói bật tắt các nút hoạt động
const at = (year, month, day) => new Date(year, month - 1, day);

/** Khoảng ngày của một lễ tính theo năm bắt đầu. ends là 0 giờ sau ngày cuối. */
function spanOf(holiday, year) {
  if (holiday.lunar) {
    const day = solarOf(year, ...holiday.lunar);
    return { starts: at(day.year, day.month, day.day - holiday.before), ends: at(day.year, day.month, day.day + holiday.after + 1) };
  }
  const { from, to } = holiday;
  return { starts: at(year, ...from), ends: at(year + Number(to[0] < from[0]), to[0], to[1] + 1) };
}

/** Ngày lễ đang diễn ra, null nếu là ngày thường. day: ngày thứ mấy của dịp lễ, từ 1. */
export function holidayAt(time) {
  const now = new Date(time);
  for (const holiday of HOLIDAYS) {
    for (const year of [now.getFullYear() - 1, now.getFullYear()]) {
      const { starts, ends } = spanOf(holiday, year);
      if (now < starts || now >= ends) continue;
      const day = 1 + Math.round((at(now.getFullYear(), now.getMonth() + 1, now.getDate()) - starts) / 86_400_000);
      return { ...holiday, id: `${holiday.key}-${year}`, day, startsAt: starts.getTime(), endsAt: ends.getTime() };
    }
  }
  return null;
}

/** Dịp lễ: quà đăng nhập từng ngày, nhân thưởng nhiều hoạt động, boss rơi hộp quà. */
export class Holiday {
  constructor(session, { now = Date.now, random = Math.random } = {}) {
    Object.assign(this, { session, now, random, features: session.features, data: session.game.data });
  }

  get current() { return holidayAt(this.now()); }

  /** Sự kiện tầm bảo: dịp lễ và cuối tuần. */
  get treasureEvent() { return Boolean(this.current) || EVENT_WEEKDAYS.includes(new Date(this.now()).getDay()); }

  /** Hệ số thưởng của một hoạt động, 1 vào ngày thường. */
  rate(activity) {
    if (activity === 'escort') return this.treasureEvent ? EVENT_RATE : 1;
    return this.current ? this.data.holidayRates.get(activity) ?? 1 : 1;
  }

  /** Nhân mọi loại tiền trong một phần thưởng. Vật phẩm giữ nguyên, như bảng của game ghi. */
  boost(activity, reward) {
    const rate = this.rate(activity);
    return rate === 1 ? reward : Object.fromEntries(Object.entries(reward).map(([key, value]) => [key, Math.round(value * rate)]));
  }

  #things = (list) => thingsOf(this.session.game, list);

  /** Hộp quà rơi khi hạ boss trong dịp lễ. */
  bossGift() {
    const { current } = this;
    return current ? this.#things([[current.boss[Math.floor(this.random() * current.boss.length)], 1]]) : [];
  }

  start() {
    this.#sendButton();
    this.#giveToday();
    this.#tellTreasure();
    const { current } = this;
    const tomorrow = new Date(this.now());
    tomorrow.setHours(24, 0, 1, 0);
    this.session.later(() => {
      this.start();
      this.session.funds?.sendButtons();
    }, Math.min(current?.endsAt ?? Infinity, tomorrow.getTime()) - this.now() + 500);
  }

  #sendButton() {
    const { current } = this;
    const seconds = (time) => Math.floor(time / 1000);
    this.session.send([S2C.ACTIVITY_BUTTON, new BinaryWriter().bool(Boolean(current)).ints(seconds(current?.startsAt ?? 0), seconds(current?.endsAt ?? 0), RATES_PANEL).end()]);
  }

  /** Cuối tuần: nhắc một lần mỗi ngày rằng đang có sự kiện tầm bảo. Dịp lễ thì đã nói trong lời chúc. */
  #tellTreasure() {
    const today = new Date(this.now()).toLocaleDateString('sv');
    const { character } = this.session;
    if (this.current || !this.treasureEvent || character.level < TREASURE_LEVEL || this.features.get(TREASURE_NEWS, null) === today) return;
    this.features.set(TREASURE_NEWS, today);
    this.session.notify('Cuối tuần tầm bảo', `Hôm nay Đại hải trình được nhân ${EVENT_RATE} bạc và uy danh, cả khi thuyền về bến lẫn khi đi cướp. Lệnh Vàng được nhiều nhất.`);
  }

  /** Mỗi ngày lễ một phần quà, vào túi luôn. */
  #giveToday() {
    const { current, session } = this;
    if (!current) return;
    const today = `${current.id}-${current.day}`;
    if (this.features.get(FEATURE, {}).gift === today) return;
    const gifts = this.#things([current.gifts[current.day - 1] ?? current.gifts.at(-1)]);
    this.features.set(FEATURE, { gift: today });
    session.gain({}, gifts);
    const names = gifts.map(({ item, count }) => `${plainName(item.name)} x${count}`).join(', ');
    session.notify(current.name, `Ngày ${current.day} của ${current.name}. ${names ? `Quà hôm nay: ${names}. ` : ''}Trong dịp lễ, kết ấn, chiêu tài, đấu trường và đánh boss được nhân thưởng, riêng Đại hải trình được nhân ${EVENT_RATE}.`);
  }
}
