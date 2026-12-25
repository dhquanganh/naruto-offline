/* Ghép dữ liệu server gửi về với danh mục, để các thẻ chỉ việc vẽ. */

export const MAIN = 1; // mã của nhân vật chính trong đội
export const GEAR_SLOTS = ['Vũ khí', 'Áo', 'Đai lưng', 'Dây chuyền', 'Băng trán', 'Bùa'];

const cache = new WeakMap();
/** Tra nhanh trong danh mục: vật phẩm, nhẫn giả, linh thú, ràng buộc, bùa. */
export function lookup(catalog) {
  if (!cache.has(catalog)) {
    const { power } = catalog;
    cache.set(catalog, {
      items: new Map(catalog.items.map((i) => [i.id, i])),
      families: new Map(catalog.ninjas.flatMap((n) => n.steps.map((s) => [s.id, n]))),
      pets: new Map(power.pets.flatMap((p) => p.kinds.map((k) => [k.kind, { ...k, family: p }]))),
      bonds: new Map(power.bonds.map((b) => [b.id, b])),
      boosts: new Map(power.boosts.map((b) => [b.id, b])),
      gems: new Map(power.gems.flatMap((g, type) => g.gems.map((gem) => [gem.id, { ...gem, type }]))),
    });
  }
  return cache.get(catalog);
}

/** Tên một nhẫn giả bất kỳ, kể cả người chưa có. */
export const ninjaName = (catalog, id) => lookup(catalog).families.get(id)?.steps.find((s) => s.id === id)?.name ?? `Nhẫn giả số ${id}`;

export function readTeam({ detail: { character }, power }, catalog) {
  const { items, families } = lookup(catalog);
  const members = power.members.map((m) => {
    const family = families.get(m.id);
    const step = family?.steps.find((s) => s.id === m.id);
    const worn = Array(GEAR_SLOTS.length).fill(null);
    for (const entry of character.items) if (entry.place === 'worn' && entry.wearer === m.id) worn[items.get(entry.itemId).slot] = { ...entry, item: items.get(entry.itemId) };
    return {
      ...m, worn, place: character.formation.indexOf(m.id) + 1, steps: family?.steps ?? [], rank: step?.rank ?? '', family: family?.name ?? character.name,
      name: step?.name ?? character.name, appr: step?.appr ?? (power.transform.form || character.appr),
    };
  });
  members.sort((a, b) => (a.place || 9) - (b.place || 9) || b.score - a.score);
  return { character, power, members, lineup: members.filter((m) => m.place) };
}

const span = (values) => {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return low === high ? `${high}` : `${low} đến ${high}`;
};

/** Các hệ thống ở phần "Cả đội". status: một dòng tình trạng của đội ra trận; tab: mục sửa chi tiết ở nơi khác. */
export const SYSTEMS = [
  { key: 'level', name: 'Cấp nhân vật', tab: 'hero', status: ({ character }, catalog) => `Cấp ${character.level} trên ${catalog.maxLevel}` },
  { key: 'ranks', name: 'Hạng nhẫn giả', status: ({ lineup }) => lineup.filter((m) => m.rank).map((m) => m.rank).join(', ') || 'Chưa có đồng đội ra trận' },
  { key: 'skills', name: 'Kỹ năng, cấm thuật', tab: 'skills', status: ({ character: { skills, arts } }) => `Kỹ năng cấp ${span(skills.map((s) => s.level))}, cấm thuật cấp ${span(arts.map((s) => s.level))}` },
  { key: 'kekkei', name: 'Huyết kế', status: ({ lineup }, { power }) => `Cấp ${span(lineup.map((m) => m.kekkei.level))} trên ${power.kekkei.maxLevel}` },
  { key: 'gates', name: 'Bát môn', status: ({ lineup }) => `Mở ${span(lineup.map((m) => m.gates.filter(Boolean).length))} cổng, bậc cao nhất ${Math.max(...lineup.flatMap((m) => m.gates))}` },
  { key: 'foster', name: 'Bồi dưỡng', status: ({ lineup, power }) => `${span(lineup.flatMap((m) => m.foster))} điểm trên ${power.fosterCap}` },
  { key: 'transform', name: 'Biến hình', status: ({ power }, catalog) => `Cấp ${power.transform.level} trên ${catalog.power.transform.maxLevel}, tiến hóa ${power.transform.evolved.length} hình` },
  { key: 'gear', name: 'Trang bị, ngọc', status: ({ lineup }) => `Đang mặc ${lineup.flatMap((m) => m.worn).filter(Boolean).length} trên ${lineup.length * GEAR_SLOTS.length} món` },
  { key: 'pets', name: 'Linh thú', status: ({ lineup }) => `${lineup.filter((m) => m.pet).length} trên ${lineup.length} người có thú` },
  { key: 'bonds', name: 'Ràng buộc', status: ({ lineup }) => `Đã gắn ${lineup.flatMap((m) => m.bonds).filter((b) => b > 0).length} trên ${lineup.length * 3} ô` },
];
