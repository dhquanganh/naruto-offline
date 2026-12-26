import { RED_WIN } from './battle/battle.js';
import { fighterOf } from './fighters.js';
import { stageStats } from './formulas.js';

const SCRATCH = 0.0015; // mỗi đòn của bao cát lấy chừng này máu của người khỏe nhất đội: đủ để xem phản đòn, né, hồi máu mà cả trận không gục
const START = '@battleTest_start';
const PAGE = '@battleTest_page';
const LINES = 4; // khung lựa chọn của client chỉ hiện chừng này dòng
const BACKGROUND = '7';
const RATES = ['speed', 'hit', 'dodge', 'crit', 'toughness', 'block', 'pierce', 'lethal'];
/** Kiểu đứng cho đánh: không thủ, không né, luôn đánh sau. Nhân vật nào cũng như nhau. */
const HARMLESS = { speed: 0, hit: 10_000, defense: [0, 0, 0], specialAttack: 0, specialDefense: 0, dodge: 0, crit: 0, toughness: 0, block: 0, pierce: 0, lethal: 0 };

const count = (value) => Math.round(value).toLocaleString('vi-VN');
const UNITS = [[1e9, 'tỷ'], [1e6, 'triệu']];
/** Số viết gọn: 1.234.567 thành "1,2 triệu". */
const brief = (value) => {
  const [size, name] = UNITS.find(([unit]) => value >= unit) ?? [];
  return size ? `${(value / size).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ${name}` : count(value);
};

/** Tên đã đặt, không đặt thì lấy tên nhân vật, bỏ những dấu mà hội thoại của client hiểu là lệnh. */
const nameOf = ({ name, who }, data) => name || fighterOf(who, data).record.name.replace(/<[^>]*>/g, '').replace(/\s*\([A-Z+0-9]+\)\s*$/, '').replace(/[<>/@|]/g, ' ').trim();

/** Sức công vừa đủ để cào nhẹ đội này. Đòn nào cũng gây ít nhất một phần mười sức công (formulas.js), nên phải tính cả hai cách. */
function scratching(team) {
  const bite = Math.max(...team.map((f) => f.hp)) * SCRATCH;
  return [0, 1, 2].map((school) => Math.round(Math.min(bite * 10, Math.min(...team.map((f) => f.defense[school])) + bite)));
}

/**
 * Một đối thủ thử trận theo cài đặt ở trang quản lý (settings/dummy.js), dạng { data, card } mà PlayerSession.fight hiểu.
 * Ô chỉ số để trống thì tự tính: kiểu bao cát thì hiền theo đội đang đánh, kiểu đánh thật thì như quái cùng cấp.
 */
export function dummyFor(row, session) {
  const { data } = session.game;
  const { kind, record } = fighterOf(row.who, data);
  const level = row.level ?? session.character.level;
  const auto = row.manner === 'real' ? stageStats({ ...record }, { level }, session.team.strength) : { ...record, ...HARMLESS, attack: scratching(session.team.battleSpecs()) };
  const same = (value, all) => (value === null ? all : [value, value, value]);
  return {
    card: kind === 'ninja',
    data: {
      ...auto, ...Object.fromEntries(RATES.filter((key) => row[key] !== null).map((key) => [key, row[key]])),
      name: nameOf(row, data), level, hp: row.hp, attack: same(row.attack, auto.attack), defense: same(row.defense, auto.defense),
      specialAttack: row.special ?? auto.specialAttack, specialDefense: row.specialDefense ?? auto.specialDefense,
      slots: row.skills ? record.slots : [0, 0, 0, 0], talents: row.talents ? record.talents ?? [] : [],
    },
  };
}

/** Thử trận với Gai ở Làng Lá. Không tốn gì, không có thưởng. Đối thủ do trang quản lý đặt, ban đầu là một bao cát máu rất dày và đánh rất nhẹ. */
export class BattleTest {
  constructor(session) {
    this.session = session;
  }

  /** Các đối thủ đang có, kèm title là tên hiện ra. */
  get #dummies() {
    const { settings, data } = this.session.game;
    return settings.get('dummy').dummies.map((row) => ({ ...row, title: nameOf(row, data) }));
  }

  /** Gọi khi chọn một dòng trong hội thoại. Trả về câu nói tiếp, không trả gì là hết chuyện. */
  talk(command) {
    const dummies = this.#dummies;
    const chosen = command.startsWith(START) && dummies[Number(command.slice(START.length + 1) || 0)];
    if (chosen) return this.#fight(chosen);
    const [first] = dummies;
    if (dummies.length === 1) {
      const about = first.manner === 'real' ? 'Nó đánh thật đấy, coi chừng!' : 'Cứ đánh thoải mái!';
      return { tell: `${first.title} có ${count(first.hp)} máu. ${about} Không tốn thể lực, không có thưởng.`, options: [{ label: 'Đánh thử', command: START }] };
    }
    const choices = dummies.map(({ title, hp }, i) => ({ label: `${title} (${brief(hp)} máu)`, command: `${START}_${i}` }));
    return { tell: 'Muốn thử với ai nào? Không tốn thể lực, không có thưởng.', options: this.#pageOf(choices, command.startsWith(PAGE) ? Number(command.slice(PAGE.length + 1)) : 0) };
  }

  /** Nhiều hơn số dòng hiện được thì chia trang, dòng cuối để sang trang sau rồi vòng lại. */
  #pageOf(choices, page) {
    if (choices.length <= LINES) return choices;
    const size = LINES - 1;
    const pages = Math.ceil(choices.length / size);
    const now = page < pages ? page : 0;
    return [...choices.slice(now * size, (now + 1) * size), { label: 'Xem tiếp', command: `${PAGE}_${(now + 1) % pages}` }];
  }

  #fight(row) {
    const { session } = this;
    const report = (battle) => {
      const [foe] = battle.teams.blue;
      const lost = foe.maxHp - foe.hp;
      const rounds = Math.max(1, Math.ceil(battle.turns / 2));
      session.notifyLater('Kết quả thử trận', `${row.title} mất ${count(lost)} máu trong ${rounds} hiệp, trung bình ${count(lost / rounds)} mỗi hiệp.`);
    };
    return session.fight({
      foes: [dummyFor(row, session)], pvp: row.pvp, background: BACKGROUND, spoils: () => ({ reward: {}, items: [] }),
      won: report, lost: report, free: true, maxTurns: row.rounds * 2, timeUp: RED_WIN,
    });
  }
}
