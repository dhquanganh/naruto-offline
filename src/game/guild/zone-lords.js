import { FUNC } from '../battle/buffs.js';
import { EFFECT } from '../battle/effects.js';
import { ZONE_AREAS, ZONE_LORD, ZONE_MAPS, areaOf, zoneFoe } from '../data/guilds.js';
import { fighterOf } from '../fighters.js';
import { zoneLordStats } from '../formulas.js';
import { plainName } from '../text.js';

/*
 * Trận cuối khu cấm địa của bang: boss trong bảng của game ra trước, rồi tới trùm của khu đó. Ba bậc (dễ, khó, địa ngục) của một khu chung một trùm, chọn ở
 * trang quản lý. Sức của cả hai theo đội đang đánh và không có trần, nên lên bậc cao thì đội mạnh mấy cũng phải đánh thật.
 */

/** Trùm của một bậc { kind, record, tuning }, null nếu bộ file game không có hình chiến đấu của người này. lords: cài đặt đang sửa ở trang quản lý. */
export function lordOf(game, zone, lords = game.settings.get('guild').lords) {
  const tuning = lords[areaOf(zone)];
  const found = tuning && fighterOf(tuning.who, game.data);
  return found && game.art.canFight(found.record.appr) ? { ...found, tuning } : null;
}

/**
 * Chiêu phản lại sát thương, như Huyết Nguyền của Hidan: boss dày máu mà phản tới 90% thì ai đánh cũng tự chết trước, nên ở đây không dùng.
 * slots: mã chiêu, số âm là bị động, 0 là ô trống.
 */
const withoutReflect = ({ slots }, { skills, buffs }) =>
  slots.map((id) => (skills.get(id)?.effects.some((e) => e.type === EFFECT.BUFF && !e.onEnemy && buffs.get(e.buff)?.func === FUNC.REFLECT) ? 0 : id));

/** Những đối thủ của trận cuối theo thứ tự ra trận, dạng dùng cho PlayerSession.fight. */
export function zoneLords(game, zone, { level, strength }, lords) {
  const { data } = game.foeOf({ id: zoneFoe(zone, ZONE_MAPS.length - 1), boss: true });
  const lord = lordOf(game, zone, lords);
  const { hp, attack, defense } = lord?.tuning ?? { hp: 1, attack: 1, defense: 1 };
  const hard = ZONE_LORD.easiest + ((ZONE_LORD.hardest - ZONE_LORD.easiest) * (zone - 1)) / (ZONE_AREAS * 3 - 1);
  const stats = (record, share) => zoneLordStats({ ...record, slots: withoutReflect(record, game.data), level: Math.max(data.level, level) }, { hp: ZONE_LORD.hp * hard * hp * share, attack: ZONE_LORD.attack * hard * attack, defense: ZONE_LORD.defense * hard * defense }, strength);
  if (!lord) return [{ data: stats(data, 1) }];
  const { kind, record } = lord;
  // Trùm lấy hình và chiêu của nhẫn giả nhưng không có thiên phú, như quái giữ mỏ.
  return [{ data: stats(data, ZONE_LORD.vanguard) }, { data: { ...stats(record, 1), name: plainName(record.name), talents: [] }, card: kind === 'ninja' }];
}
