import * as msg from './war-messages.js';

const RESEND_MS = 8000;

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

  /** Còn đủ chỗ cho chừng này món không. Không đủ thì báo, để thư nằm chờ chứ không mất đồ. */
  hasRoom(count) {
    if (this.session.team.inventory.room >= count) return true;
    this.session.notify('Túi đầy', `Cần ${count} ô trống trong túi hoặc kho để nhận thư này.`);
    return false;
  }
}
