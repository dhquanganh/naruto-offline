import { pointsOf, profileOf } from './arena-bots.js';
import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { BOT_COUNT } from './data/arena.js';
import { GUILDS, RANK, RANKING_SHOWN } from './data/ranking.js';
import { roster } from './roster.js';

const SAMPLES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 45, 60, 80, 100, 130, 160, 200, 240, 280, 320, 360, 400, 430, 460, 480, BOT_COUNT];
const POOL = 30; // mười người mạnh nhất chắc chắn nằm trong chừng này hạng đầu
const ranks = Array.from({ length: BOT_COUNT }, (_, i) => i + 1);

/** elems: [{ guid, name, param, text, value }]. Trang bang hội: param là số thành viên, text là lực chiến. */
const rankList = (rankid, elems, value, place) => [
  S2C.ELITE_RANKS,
  new BinaryWriter().list([...elems.entries()], (w, [i, e]) => w.int(i + 1).str(e.guid).str(e.name).int(e.param).str(e.text).int(e.value)).ints(rankid, value, place).end(),
];

/**
 * Bảng xếp hạng cả server, gồm mọi nhân vật (cả người không ở trong game) và 500 tài khoản bot của đấu trường.
 * Dựng đủ 500 bot thì chậm, nên lực chiến của bot chỉ tính thật ở nhóm đầu và một số hạng mẫu, còn lại nội suy.
 */
export class EliteRanking {
  #scores = null;

  constructor(game) {
    this.game = game;
  }

  #guildOf = (rank) => GUILDS[(rank * 7 + Math.floor(rank / GUILDS.length)) % GUILDS.length];
  #bot = (rank) => this.game.arenaBots.get(rank);

  /** Lực chiến ước lượng của từng hạng bot. */
  get #botScores() {
    if (this.#scores) return this.#scores;
    const known = SAMPLES.map((rank) => [rank, this.#bot(rank).score]);
    this.#scores = ranks.map((rank) => {
      const i = known.findIndex(([at]) => at >= rank);
      const [high, top] = known[i];
      if (high === rank) return top;
      const [low, bottom] = known[i - 1];
      return bottom + ((top - bottom) * (rank - low)) / (high - low);
    });
    return this.#scores;
  }

  powerOfBot = (rank) => this.#botScores[rank - 1];
  guildRows = () => this.#guilds();

  /** Những bot có thể lọt vào mười hạng đầu. */
  #botRows(value) {
    return ranks.slice(0, POOL).map((rank) => {
      const { guid, name, hero } = this.#bot(rank);
      return { guid, name, param: hero.school, text: this.#guildOf(rank), ...value(rank) };
    });
  }

  #guilds() {
    const guilds = new Map(GUILDS.map((name) => [name, { guid: name, name, param: 0, total: 0 }]));
    ranks.forEach((rank, i) => {
      const guild = guilds.get(this.#guildOf(rank));
      guild.param += 1;
      guild.total += this.#botScores[i];
    });
    return [...guilds.values()].sort((a, b) => b.total - a.total).map((g) => ({ ...g, text: String(Math.round(g.total)), value: Math.round(g.total) }));
  }

  /** Gửi một trang của bảng cho một người chơi. */
  sendTo(session, rankid) {
    if (rankid === RANK.GUILD) return session.send(rankList(rankid, this.#guilds().slice(0, RANKING_SHOWN), 0, 0));
    // value: số hiện trên bảng; tie: bằng nhau thì xét tiếp số này; bots: số đó của mọi bot, theo hạng.
    const page = {
      [RANK.LEVEL]: { player: (p) => ({ value: p.level, tie: p.score }), bot: (rank) => ({ value: profileOf(rank).level, tie: this.#botScores[rank - 1] }) },
      [RANK.POWER]: { player: (p) => ({ value: p.score, tie: 0 }), bot: (rank) => ({ value: rank <= POOL ? this.#bot(rank).score : this.#botScores[rank - 1], tie: 0 }) },
      [RANK.ARENA]: { player: (p) => ({ value: p.points, tie: 1 }), bot: (rank) => ({ value: pointsOf(rank), tie: 0 }) },
    }[rankid];
    if (!page) return undefined;
    const higher = (a, b) => b.value - a.value || b.tie - a.tie;
    const players = roster(this.game).map((p) => ({ guid: p.id, name: p.name, param: p.school, text: '', ...page.player(p) })).filter((p) => p.value > 0);
    const top = [...players, ...this.#botRows(page.bot)].sort(higher).slice(0, RANKING_SHOWN);
    const mine = players.find((p) => p.guid === session.character.id);
    const above = mine ? [...players, ...ranks.map(page.bot)].filter((other) => higher(other, mine) < 0).length : 0;
    return session.send(rankList(rankid, top, mine?.value ?? 0, mine ? above + 1 : 0));
  }
}
