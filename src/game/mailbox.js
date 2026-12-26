import { awardHint } from './messages.js';
import { MONEY } from './settings/fields.js';
import * as msg from './war-messages.js';

const RESEND_MS = 8000;
const NAMES = { ...MONEY, gateShards: 'Mảnh bát môn', gateChakra: 'Chakra bát môn' };
const say = (n) => Math.round(n).toLocaleString('vi');
const MOST_LINES = 16; // khung thông báo của client tự giãn theo số dòng, nhưng nhiều quá thì cao hơn màn hình
/** Những gì có trong một phần thưởng, mỗi món một dòng; nhiều quá thì hai món một dòng. */
export function listOf({ reward = {}, items }) {
  const things = [
    ...Object.entries(reward).filter(([, amount]) => amount > 0).map(([key, amount]) => `${NAMES[key] ?? key}: +${say(amount)}`),
    ...items.map(({ item, count }) => `${item.name} x${say(count)}`),
  ];
  return things.length <= MOST_LINES ? things : things.flatMap((thing, i) => (i % 2 ? [] : [things.slice(i, i + 2).join(' · ')]));
}

/** Hộp thư thưởng (biểu tượng đỏ ở góc trên): gom những phần thưởng đang chờ nhận của boss thế giới, Đại chiến Nhẫn giả, bang hội và các sự kiện. */
export class Mailbox {
  constructor(session) {
    this.session = session;
    this.sent = '';
  }

  start() {
    this.send();
    // Lúc vào game giao diện của client có thể chưa dựng xong nên bỏ lỡ gói đầu.
    this.session.later(() => this.send(true), RESEND_MS);
  }

  /** Báo số thư của từng loại, chỉ khi có thay đổi. again: gửi lại dù không đổi. */
  send(again = false) {
    const { desert, akatsuki, war, guild, zone, flowers, tournament } = this.session;
    const [flowersSent, flowersGot] = flowers.mail;
    const counts = { desert: desert.prizes, akatsuki: akatsuki.prizes, war: Number(war.hasMail), honor: Number(guild.hasHonorPrize), zone: Number(zone.hasPrize), tournament: Number(tournament.hasPrize), flowersSent: Number(flowersSent ?? 0), flowersGot: Number(flowersGot ?? 0) };
    const key = Object.values(counts).join();
    if (key === this.sent && !again) return;
    this.sent = key;
    this.session.send(msg.allPrizes(counts));
  }

  /** Trao phần thưởng trong một lá thư và kể ra trong đó có những gì. title: thư của cái gì. */
  open(title, { reward = {}, items }) {
    const { session } = this;
    session.reward(reward, items);
    session.send(awardHint(reward, items, session.game.itemMsg));
    session.notify(title, `Bạn vừa nhận được:<br>${listOf({ reward, items }).join('<br>')}`);
    this.send(true);
  }

  /** Còn đủ chỗ cho chừng này món không. Không đủ thì báo, để thư nằm chờ chứ không mất đồ. */
  hasRoom(count) {
    if (this.session.team.inventory.room >= count) return true;
    this.session.notify('Túi đầy', `Cần ${count} ô trống trong túi hoặc kho để nhận thư này.`);
    return false;
  }
}
