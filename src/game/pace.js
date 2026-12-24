import { CHAPTERS, STAGES } from './data/chapters.js';
import { QUESTS } from './data/quests.js';
import { MAX_LEVEL, expToNext, monsterReward } from './formulas.js';

/*
 * Nhịp thưởng của cốt truyện. ƯỚC LƯỢNG: mức thưởng gốc chỉ có trên server của nhà phát hành.
 * Kinh nghiệm được tính sao cho chỉ cần đi theo cốt truyện là tới ải nào cũng vừa cấp của ải đó.
 */
const FIRST_CLEAR = 0.1; // phần của một cấp, cho lần đầu qua ải
const LEAST = 0.05; // nhiệm vụ nào cũng cho ít nhất chừng này
const STAGE_WEIGHT = 2; // nhiệm vụ đánh ải thưởng gấp mấy lần nhiệm vụ nói chuyện

export const levelOf = (foes) => Math.max(...foes.map((f) => f.level));

/** Thưởng của rương cuối ải. Lần đầu qua ải thì nhiều hơn. */
export const clearReward = (level, { boss = false, first = false } = {}) => {
  const scale = (first ? 2 : 1) * (boss ? 2 : 1);
  return {
    exp: Math.round(expToNext(level) * FIRST_CLEAR * (first ? 1 : 0.5)),
    silver: (600 + level * 250) * scale,
    arcana: (4 + Math.floor(level / 2)) * scale,
    fame: (20 + level * 10) * scale,
  };
};

/** Thưởng khi gom đủ sao của một chương. step: mốc thứ mấy (0, 1, 2). */
export const starReward = (level, step) => ({
  gold: 30 * (step + 1),
  silver: (4000 + level * 1200) * (step + 1),
  arcana: (30 + level * 3) * (step + 1),
  fame: (100 + level * 40) * (step + 1),
});

/**
 * Thưởng mỗi cửa của phó bản tinh anh, bằng thêm một trận cùng cấp; qua trọn (pass) thì bằng bốn trận.
 * Bảng của client chỉ có bốn ô cho mỗi phần thưởng, kể cả vật phẩm, nên chỉ đưa ra hai loại tiền.
 */
export function eliteReward(level, { pass = false } = {}) {
  const { silver, fame } = monsterReward({ level });
  return pass ? { silver: silver * 4 } : { silver, fame };
}

const total = (level) => Array.from({ length: Math.max(0, level - 1) }, (_, i) => expToNext(i + 1)).reduce((a, b) => a + b, 0);

/**
 * Kinh nghiệm và cấp của từng nhiệm vụ chính. foesOf(stageId | quest): quái đã gắn cấp.
 * Trả về Map: mã nhiệm vụ -> { level, exp }.
 */
export function planPace(foesOf) {
  const fightExp = (foes) => foes.reduce((sum, f) => sum + monsterReward(f).exp, 0);
  const isFight = (q) => q.objective.type === 'stage' || q.objective.type === 'scene';
  const main = QUESTS.filter((q) => q.main);
  const order = CHAPTERS.flatMap((c) => c.stages.map((s) => s.id));
  const plan = new Map();
  let earned = 0;
  let level = 1;
  let group = []; // nhiệm vụ nhận thưởng trước khi tới ải kế tiếp
  let stage = -1; // ải gần nhất đã qua

  const settle = (goal) => {
    const need = Math.max(0, total(Math.min(goal, MAX_LEVEL)) - earned);
    const weight = (q) => (isFight(q) ? STAGE_WEIGHT : 1);
    const parts = group.reduce((sum, q) => sum + weight(q), 0);
    for (const q of group) {
      const exp = Math.round(Math.max(expToNext(level) * LEAST, (need * weight(q)) / parts));
      plan.set(q.id, { level, exp });
      earned += exp;
    }
    group = [];
  };

  for (const quest of main) {
    if (isFight(quest)) {
      const foes = foesOf(quest);
      const goal = levelOf(foes);
      // Các ải không có nhiệm vụ nằm giữa ải trước và ải này cũng cho kinh nghiệm.
      const index = quest.objective.stage ? order.indexOf(quest.objective.stage) : stage;
      const between = order.slice(stage + 1, index);
      for (const id of between) {
        const passed = foesOf(STAGES.get(id));
        earned += fightExp(passed) + clearReward(levelOf(passed), { first: true }).exp;
      }
      settle(goal);
      level = goal;
      earned += fightExp(foes) + (quest.objective.stage ? clearReward(goal, { first: true, boss: STAGES.get(quest.objective.stage).boss }).exp : 0);
      stage = index;
    }
    group.push(quest);
  }
  settle(MAX_LEVEL);
  return plan;
}

/**
 * Phần thưởng đầy đủ của một nhiệm vụ. Nhiệm vụ phụ ghi sẵn mức thưởng, nhiệm vụ chính tính theo cấp.
 * Không thưởng uy danh: client có lỗi, danh sách nhiệm vụ nào có uy danh là không đọc được (Task.GetTaskOtherPrize).
 */
export function questReward(quest, plan) {
  if (!quest.main) return quest.reward;
  const { level, exp } = plan.get(quest.id);
  const isFight = quest.objective.type !== 'talk';
  const { items, gold = 0 } = quest.reward;
  return {
    exp,
    gold: gold + (isFight ? 6 + Math.floor(level / 5) : 0),
    silver: (1000 + level * 400) * (isFight ? 2 : 1),
    arcana: (20 + level * 2) * (isFight ? 2 : 1),
    items,
  };
}
