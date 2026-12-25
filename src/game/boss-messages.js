import { BinaryWriter, INT_MAX, hpUnit } from './codec.js';
import { S2C } from './commands.js';

/** no: boss thứ mấy trong lượt, đếm từ 1; x, y: chỗ đang đứng, tính bằng px. */
export function bossInfo({ no, id, x, y, hp, maxHp }) {
  const unit = hpUnit(maxHp); // bảng này chỉ hiện phần trăm
  return [S2C.BOSS_INFO, { fighterId: id, x, y, hp: Math.ceil(hp / unit), maxhp: Math.round(maxHp / unit), alive: hp > 0, boss: no }];
}
/** Hiện hay ẩn nút sự kiện Akatsuki. */
export const hideoutOpen = (open) => [S2C.HIDEOUT_OPEN, new BinaryWriter().bool(open).end()];
const RANKS_SHOWN = 10;
/** damage: của chính người chơi. ranking: [{ name, damage }] của mọi người đã đánh, cao nhất đứng đầu. */
export function bossDamage(damage, maxHp, ranking) {
  const rate = (value) => Math.round((value / maxHp) * 10_000) / 100;
  // Dòng của mình client đọc bằng số 32 bit, còn bảng xếp hạng thì ghi được số lớn tùy ý.
  return [S2C.BOSS_DAMAGE, { damage: Math.min(INT_MAX, damage), rate: Math.round(rate(damage)), billboard: ranking.slice(0, RANKS_SHOWN).map((h) => ({ name: h.name, damage: h.damage, rate: rate(h.damage) })) }];
}
export const bossTeam = (team) => [S2C.BOSS_TEAM, { hps: team.map((f) => ({ id: f.pos, hp: f.hp, maxHp: f.maxHp })) }];
/** Số giây còn phải chờ của từng nút. */
export const bossTimers = ({ potion, jump, revive }) => [S2C.BOSS_TIMERS, { pk: 0, umcdt: potion, rmcdt: jump, rtl: 0, rcdt: revive }];
export const cheered = (times) => [S2C.BOSS_CHEERED, new BinaryWriter().int(times).end()];
