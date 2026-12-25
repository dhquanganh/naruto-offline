import { RED_WIN } from './battle/battle.js';

const HP = 250_000_000;
const SHUKAKU = 50_001; // hình của bao cát, to nên dễ nhìn
const SCRATCH = 0.0015; // mỗi đòn của nó lấy chừng này máu của người khỏe nhất đội: đủ để xem phản đòn, né, hồi máu mà cả trận không gục
const MAX_TURNS = 1000;
const START = '@battleTest_start';

const count = (value) => Math.round(value).toLocaleString('vi-VN');

/** Thử trận với Gai ở Làng Lá: một bao cát máu rất dày, chỉ biết đánh thường và đánh rất nhẹ. Không tốn gì, không có thưởng. */
export class BattleTest {
  constructor(session) {
    this.session = session;
    const monsters = [...session.game.data.monsters.values()];
    this.dummy = monsters.find((m) => m.appr === SHUKAKU) ?? monsters[0];
  }

  /** Gọi khi chọn một dòng trong hội thoại. Trả về câu nói tiếp, không trả gì là hết chuyện. */
  talk(command) {
    if (command === START) return this.#fight();
    return {
      tell: `Bao cát này có ${count(HP)} máu, cứ đánh thoải mái! Không tốn thể lực, không có thưởng.`,
      options: [{ label: 'Đánh thử', command: START }],
    };
  }

  /** Chỉ số tính theo đội đang ra trận. */
  #stats() {
    const { session, dummy } = this;
    const team = session.team.battleSpecs();
    const bite = Math.max(...team.map((f) => f.hp)) * SCRATCH;
    // Đòn nào cũng gây ít nhất một phần mười sức công (formulas.js), nên công vừa đủ để cả hai cách tính đều ra chừng ấy.
    const attackOn = (school) => Math.round(Math.min(bite * 10, Math.min(...team.map((f) => f.defense[school])) + bite));
    return {
      ...dummy, name: 'Bao cát', level: session.character.level, hp: HP, talents: [], slots: [0, 0, 0, 0],
      attack: [0, 1, 2].map(attackOn), defense: [0, 0, 0], specialAttack: 0, specialDefense: 0,
      crit: 0, toughness: 0, dodge: 0, block: 0, pierce: 0, lethal: 0,
    };
  }

  #fight() {
    const { session } = this;
    const report = (battle) => {
      const [foe] = battle.teams.blue;
      const dealt = foe.maxHp - foe.hp;
      const rounds = Math.max(1, Math.ceil(battle.turns / 2));
      session.notifyLater('Kết quả thử trận', `Bạn gây ${count(dealt)} sát thương trong ${rounds} hiệp, trung bình ${count(dealt / rounds)} mỗi hiệp.`);
    };
    return session.fight({ foes: [{ data: this.#stats() }], background: '7', spoils: () => ({ reward: {}, items: [] }), won: report, lost: report, free: true, maxTurns: MAX_TURNS, timeUp: RED_WIN });
  }
}
