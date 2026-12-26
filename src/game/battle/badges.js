import { STAT_FUNCS } from './buffs.js';
import { traitsOf } from './traits.js';

/*
 * Icon trong trận của những thứ không phải kỹ năng: thiên phú, đồ đỏ, huyết kế. Bảng Buff của game có sẵn dòng cho từng cái, client
 * lấy tên và mô tả từ đó. Cái nào bảng không có dòng (thiên phú chỉ cộng chỉ số, vài thanh kiếm) thì bản gốc cũng không hiện.
 */
const STACK_ROWS = [100_000, 100_051]; // các dòng "Cộng dồn ..."
const EVERY_ATTACK = 45; // dòng cộng dồn công của cả ba hệ
const LASTS = /(?:hiệu lực|duy trì|kéo dài)[^.\d]*(\d+) lượt/i;

/** Tỉ lệ khống chế, câm lặng... cũng có dòng cộng dồn riêng. */
const WARD_STATS = { 1101: 'controlHit', 1103: 'resistControl', 1105: 'silenceHit', 1107: 'resistSilence', 1123: 'resistBleed' };

const words = (tips) => new Set(tips.replace(/<[^>]*>/g, ' ').toLowerCase().match(/[\p{L}\d]+/gu) ?? []);
const likeness = (a, b) => [...a].filter((w) => b.has(w)).length / Math.max(1, a.size, b.size);

const indexes = new WeakMap();
function indexOf(buffs) {
  if (!indexes.has(buffs)) {
    const real = [...buffs.values()].filter((b) => b.name && b.name !== 'NotSpecified');
    const inStack = (b) => b.id >= STACK_ROWS[0] && b.id < STACK_ROWS[1];
    indexes.set(buffs, {
      byIcon: Map.groupBy(real.filter((b) => !inStack(b)), (b) => b.icon),
      stacks: new Map(real.filter(inStack).flatMap((b) => {
        if (WARD_STATS[b.func]) return [[WARD_STATS[b.func], b]];
        if (b.func === EVERY_ATTACK) return [['attack', b]];
        const effect = STAT_FUNCS.get(b.func);
        return effect?.sign === 1 && effect.stats.length === 1 ? [[effect.stats[0], b]] : [];
      })),
      talents: new Map(),
    });
  }
  return indexes.get(buffs);
}

const badge = (row, extra) => ({ id: row.id, icon: row.icon, location: row.location, value: 0, chance: 0, rounds: 0, effectId: 0, ...extra });

/** Dòng buff của một thiên phú: cùng icon, mô tả giống nhất. */
function talentRow(talent, { buffs }) {
  const { byIcon, talents } = indexOf(buffs);
  if (!talents.has(talent.id)) {
    const own = words(talent.tips);
    const rows = byIcon.get(talent.icon) ?? [];
    talents.set(talent.id, rows.toSorted((a, b) => likeness(own, words(b.tips)) - likeness(own, words(a.tips)))[0] ?? null);
  }
  return talents.get(talent.id);
}

/** Icon của các thiên phú đang bật. aura: tác dụng cho cả đội nên ai trong đội cũng hiện. Thiên phú cộng dồn thì đợi có rồi mới hiện. */
export function talentBadges(ids, data, pvp = false) {
  return (ids ?? []).flatMap((id) => {
    const talent = data.talents.get(id);
    const row = talent && talentRow(talent, data);
    if (!row) return [];
    const { self, team } = traitsOf([id], data.talents, pvp);
    const isAura = Object.keys(team).some((key) => key !== 'onSkill');
    if (!isAura && !Object.keys(self).length) return []; // chưa có tác dụng gì thì đừng khoe
    return [badge(row, { aura: isAura, rounds: Number(LASTS.exec(talent.tips)?.[1] ?? 0) })];
  });
}

/** Icon của món đồ hay bộ đồ đang mặc. Mã hiệu ứng thường trùng mã dòng buff. */
export function gearBadges(effects, data) {
  return effects.flatMap(({ talent }) => {
    const row = data.buffs.get(talent.id) ?? talentRow(talent, data);
    return row && row.icon === talent.icon ? [badge(row)] : [];
  });
}

export const rowBadge = (id, data) => (data.buffs.has(id) ? [badge(data.buffs.get(id))] : []);

/** Icon "Cộng dồn ..." của một chỉ số. */
export function stackBadge(stat, value, data) {
  const row = indexOf(data.buffs).stacks.get(stat);
  return row ? badge(row, { value }) : null;
}
