import { randomBytes } from 'node:crypto';

const TTL_MS = 5 * 60_000;

/**
 * Vé vào game: trang /play phát cho người đã đăng nhập, client gửi lại qua socket.
 * Mỗi vé dùng một lần. Không đưa phiên đăng nhập thật cho Flash.
 */
export class TicketStore {
  #tickets = new Map();

  constructor(now = Date.now) {
    this.now = now;
  }

  issue(userId) {
    for (const [key, t] of this.#tickets) if (t.expiresAt <= this.now()) this.#tickets.delete(key);
    const ticket = randomBytes(24).toString('base64url');
    this.#tickets.set(ticket, { userId, expiresAt: this.now() + TTL_MS });
    return ticket;
  }

  redeem(ticket) {
    const found = this.#tickets.get(ticket);
    this.#tickets.delete(ticket);
    return found && found.expiresAt > this.now() ? found.userId : null;
  }
}
