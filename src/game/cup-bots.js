import { ITEM } from './data/tables.js';
import { fosterCap } from './foster.js';
import { GATE_COUNT, MAX_RANK } from './gates.js';
import { ALL_POINTS } from './kekkei.js';
import { MAIN_FIGHTER_ID as MAIN } from './messages.js';
import { SKILL_LIMITS } from './skill-book.js';

/*
 * Bot dự giải liên server: người của các server khác, không có mặt trong bảng đấu trường. Ai cũng nâng đủ mọi hệ thống như mười người đầu đấu trường,
 * chỉ khác nhau ở mức nâng (share): 1 là hết mức, 0,7 là bảy phần. Không ai được cộng thẳng chỉ số.
 *
 * Mã của họ là bot-<hạng> như bot đấu trường, "hạng" từ một triệu trở lên và gồm số thứ tự cùng mức nâng, nên chỉ từ mã là dựng lại được đúng người đó.
 */
const FIRST = 1_000_000;
const EACH = 1000;
export const CUP_POOL = 120; // số tên khác nhau, để mỗi kỳ gặp những người khác
export const isCupRank = (rank) => rank >= FIRST;
export const cupRank = (no, share) => FIRST + no * EACH + Math.round(share * 100);
export const cupNo = (rank) => Math.floor((rank - FIRST) / EACH);
export const cupShare = (rank) => ((rank - FIRST) % EACH) / 100;

/** Hạ một đội đã nâng hết mức xuống còn share phần ở mọi hệ thống. */
export function holdBack(session, share) {
  if (share >= 1) return;
  const { team, game: { data, recruitable }, character: { level } } = session;
  team.changeRanks((id) => {
    const steps = recruitable.stepsFrom(recruitable.familyOf(id)).filter(recruitable.canUse);
    return steps[Math.round((steps.length - 1) * share)] ?? id;
  }, [...team.owned].filter((id) => id !== MAIN));
  for (const [kind, limits] of Object.entries(SKILL_LIMITS)) limits.forEach(({ min, max }, slot) => team.book.setLevel(kind, slot, Math.max(min, Math.round(max * share))));
  const ids = team.everyone;
  session.kekkei.put(ids, { level: Math.round(session.kekkei.maxLevel * share), skills: ALL_POINTS });
  session.gates.put(ids, Array(GATE_COUNT).fill(Math.round((MAX_RANK + 1) * share)));
  session.foster.put(ids, Array(4).fill(Math.round(fosterCap(level) * share)));
  session.transform.put({ level: Math.max(1, Math.round(session.transform.maxLevel * share)) });
  const gemOf = (id) => {
    const best = data.items.get(id);
    return best && [...data.items.values()].find((i) => i.type === ITEM.GEM && i.family === best.family && i.level === Math.max(1, Math.round(best.level * share)))?.id;
  };
  for (const wearer of team.formation.filter(Boolean)) {
    for (const entry of team.inventory.wornBy(wearer)) {
      const { qualities } = entry.item;
      Object.assign(entry, { level: Math.round(entry.level * share), quality: qualities[Math.floor((qualities.length - 0.01) * share)], gems: entry.gems.map((id) => gemOf(id) ?? id) });
      team.inventory.changed(entry);
    }
  }
}
