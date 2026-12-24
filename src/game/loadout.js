/** Mã kỹ năng ở một cấp: các cấp của cùng kỹ năng có mã liền nhau. */
const atLevel = (table, id, level) => table.get(id + level - 1) ?? table.get(id);

/**
 * Thanh kỹ năng của một người: mảng { skill } hoặc { passive }, đúng thứ tự ô.
 * levels: cấp của từng ô, 0 là chưa kích hoạt (từ ô đó trở đi bị khóa).
 */
export function loadoutOf({ slots, appr }, { data, art }, levels = [1, 1, 1, 1]) {
  const loadout = [];
  for (const [i, id] of slots.entries()) {
    if (!id) continue;
    if (!levels[i]) break;
    if (id > 0) {
      const skill = atLevel(data.skills, id, levels[i]);
      if (skill) loadout.push({ skill: art.withAction(appr, skill) });
    } else {
      const passive = atLevel(data.passives, -id, levels[i]);
      if (passive) loadout.push({ passive: art.withAction(appr, passive) });
    }
  }
  return loadout;
}
