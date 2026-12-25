/* Một ô đất: lớn lên, sinh bệnh, chín, bị hái. Dùng chung cho nông trại của mình, của bạn và của bot. Thời gian và sản lượng là ƯỚC LƯỢNG. */

export const HOUR = 3_600_000;
export const [EMPTY, GROWING, RIPE, WITHERED] = [0, 1, 2, 3];
/** Việc làm trên một ô, theo mã của client. 3, 4, 5: tưới nước, bắt sâu, nhổ cỏ. */
export const DO = { OPEN: 1, PLANT: 2, WATER: 3, INSECTS: 4, WEEDS: 5, HARVEST: 6, DIG: 7 };
export const isNursing = (type) => type >= DO.WATER && type <= DO.WEEDS;
/** Cấp nông trại cần có để khai phá từng ô. */
export const FIELD_LEVELS = [1, 1, 1, 2, 4, 6, 9, 12, 15];
export const GROW_MS = 4 * HOUR;
const NURSE_EVERY = 0.75 * HOUR;
const PROTECT_MS = HOUR / 6; // quả vừa chín thì chủ ruộng có chừng này thời gian để hái trước
const SEEDS = 5;
const SICK_LOSS = 0.7; // lúc chín còn sâu cỏ thì hao
const STEAL_SHARE = 0.1;
const KEPT_SHARE = 2 / 3; // client không cho hái trộm khi chỉ còn chừng này

export function refreshField(field, now, random) {
  if (field.state !== GROWING) return;
  if (now >= field.ripeAt) field.state = RIPE;
  else if (!field.nurse && now >= field.nurseAt) field.nurse = DO.WATER + Math.floor(random() * 3);
}

/** Cả ô khi chưa ai hái: số quả, bạc bán được, số linh thú quả. */
export const cropOf = (field, { farmLevel, level }) => ({ count: 8 + farmLevel * 2, silver: 300 * level + 100 * field.seed, fruit: 20 + farmLevel * 8 });
export const leftOf = (field, crop) => crop.count - (field.stolen ?? 0);
const portion = (crop, count, rate = 1) => ({ count, silver: Math.round((crop.silver * count * rate) / crop.count), fruit: Math.max(1, Math.round((crop.fruit * count * rate) / crop.count)) });
/** Phần một người khách hái được. */
export const cutOf = (crop) => (crop.count ? portion(crop, Math.max(1, Math.floor(crop.count * STEAL_SHARE))) : crop);
/** Phần chủ ruộng thu được sau khi trừ số quả đã mất. */
export const harvestOf = (field, crop) => portion(crop, leftOf(field, crop), field.nurse ? SICK_LOSS : 1);

export const protectedUntil = (field) => field.ripeAt + PROTECT_MS;
export const canPick = (field, crop, guest, now) =>
  field.state === RIPE && now >= protectedUntil(field) && !field.thieves?.includes(guest) && leftOf(field, crop) > crop.count * KEPT_SHARE;
export function steal(field, crop, guest) {
  const cut = cutOf(crop);
  Object.assign(field, { stolen: (field.stolen ?? 0) + cut.count, thieves: [...(field.thieves ?? []), guest] });
  return cut;
}

/** Trồng, chăm, xới: những việc cả chủ lẫn khách đều làm được. Trả về false nếu việc này không hợp với ô đất. */
export function workField(field, type, now, random) {
  if (type === DO.PLANT && field.state === EMPTY) Object.assign(field, { state: GROWING, seed: 1 + Math.floor(random() * SEEDS), ripeAt: now + GROW_MS, nurseAt: now + NURSE_EVERY * random(), nurse: 0, stolen: 0, thieves: [] });
  else if (isNursing(type) && field.state === GROWING && field.nurse === type) Object.assign(field, { nurse: 0, nurseAt: now + NURSE_EVERY, ripeAt: field.ripeAt - HOUR / 4 }); // chăm thì chín sớm hơn
  else if (type === DO.DIG && field.state === WITHERED) Object.assign(field, { state: EMPTY, seed: 0 });
  else return false;
  return true;
}
