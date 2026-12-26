import { FUNC } from './buffs.js';
import { EFFECT } from './effects.js';

/**
 * Rút phần trăm máu tối đa của đối thủ: chảy máu, bỏng, độc, và những chiêu trừ thẳng một phần máu. Đánh boss hay thủ quân mỏ mà có tác dụng thì quá dễ, vì máu
 * càng dày càng mất nhiều; nên đội của người chơi và của bot chỉ dùng được ở các trận PvP, xem Battle.
 * Riêng độc của bộ Manda có tác dụng ở mọi trận (everywhere trong traits.js).
 */
export const isDrain = (e, buffs) => Boolean(e.onEnemy && e.value) && Math.abs(e.value) <= 1
  && ((e.type === EFFECT.HP && e.value < 0) || (e.type === EFFECT.BUFF && buffs.get(e.buff)?.func === FUNC.DAMAGE_OVER_TIME));

/** Chiêu chỉ để rút máu, không gây sát thương và cũng không có tác dụng nào khác lên đối thủ. */
export const onlyDrains = (skill, buffs) => !skill.power && skill.effects.some((e) => isDrain(e, buffs)) && skill.effects.every((e) => !e.onEnemy || isDrain(e, buffs));

/** Ghi thêm vào mô tả chiêu. */
export const DRAIN_NOTE = '<br><font face="Tahoma" color="#FF9900">Hiệu ứng mất % HP chỉ có tác dụng trong PvP.</font>';
const DRAINING_TRAITS = ['auraHp', 'toxicSkin', 'skillBurn', 'venoms', 'igniteChance'];
const onlyInPvp = (trait) => (Array.isArray(trait) ? trait.some((t) => !t.everywhere) : Boolean(trait));
/** Thiên phú hay món đồ này có phần rút máu nào chỉ dùng được trong PvP không. */
export const traitDrains = ({ self = {}, team = {} }) => DRAINING_TRAITS.some((key) => onlyInPvp(self[key]) || onlyInPvp(team[key]));

/** Đánh dấu những chiêu có rút máu (drains) và ghi chú vào mô tả hiện trong trận. */
export function markDrains({ skills, buffs }) {
  for (const skill of skills.values()) {
    if (skill.drains || !skill.effects.some((e) => isDrain(e, buffs))) continue;
    skill.drains = true;
    skill.tips += DRAIN_NOTE;
  }
}
