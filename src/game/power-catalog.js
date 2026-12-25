import { TWINS } from './data/art.js';
import { BATTLE_EXP, LOOK, QUEST_EXP, boostWorks } from './boosts.js';
import { ITEM } from './data/tables.js';
import { ordinaryGem, statsOfProp, traitsOfProps } from './equipment.js';
import { GATE_TABLE } from './gates.js';

/* Danh mục các hệ thống sức mạnh cho trang quản lý: tên, hình, mức cao nhất và lời mô tả của từng thứ. */

const plain = (html) => html.normalize('NFC').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
const count = (n) => n.toLocaleString('vi');
const percent = (n) => `${Number((n * 100).toFixed(2)).toLocaleString('vi')}%`;

export const STAT_NAMES = {
  hp: 'Máu', attack0: 'Công thể thuật', attack1: 'Công nhẫn thuật', attack2: 'Công ảo thuật', defense0: 'Thủ thể thuật', defense1: 'Thủ nhẫn thuật', defense2: 'Thủ ảo thuật',
  specialAttack: 'Công đặc biệt', specialDefense: 'Thủ đặc biệt', speed: 'Tốc độ', chakra: 'Chakra', hit: 'Chính xác', dodge: 'Né tránh', crit: 'Bạo kích', toughness: 'Kháng bạo', block: 'Đỡ đòn', pierce: 'Xuyên phá', lethal: 'Sát thương bạo kích',
  body: 'Thể', ninjutsu: 'Nhẫn', genjutsu: 'Ảo', special: 'Kỹ năng',
};
const TRAIT_NAMES = { controlHit: 'Khống chế', resistControl: 'Kháng khống chế', silenceHit: 'Câm lặng', resistSilence: 'Kháng câm lặng', passiveChance: 'Kỹ năng bị động', resistBleed: 'Kháng mất máu' };
const GEM_TEXT = { 101: 'Kháng khống chế', 113: 'Giảm sát thương kỹ năng', 114: 'Giảm sát thương', 1111: 'Kỹ năng bị động' };
const EXP_NAMES = { [BATTLE_EXP]: 'Kinh nghiệm trận đấu', [QUEST_EXP]: 'Kinh nghiệm nhiệm vụ' };

/** Tên một loại chỉ số của bảng dữ liệu. */
function propName(type) {
  const stats = statsOfProp(type);
  if (stats.length === 3) return stats[0].startsWith('attack') ? 'Công' : 'Thủ';
  return stats.map((s) => STAT_NAMES[s] ?? s).join(', ') || GEM_TEXT[type] || TRAIT_NAMES[Object.keys(traitsOfProps([{ type, value: 1 }])[0] ?? {})[0]] || EXP_NAMES[type] || '';
}

const propText = ({ type, value }) => {
  const name = propName(type);
  if (!name) return '';
  if (type in GEM_TEXT || traitsOfProps([{ type, value }]).length) return `${name} +${percent(value / 10_000)}`;
  return `${name} +${value > 0 && value <= 1 ? percent(value) : count(value)}`;
};
const propsText = (props) => props.map(propText).filter(Boolean).join(', ');

/** Bùa ghi phần thưởng kinh nghiệm bằng phần trăm khi lớn hơn 1. */
const effectText = (effect) => (effect.type in EXP_NAMES ? `${EXP_NAMES[effect.type]} +${effect.value > 1 ? `${count(effect.value)}%` : percent(effect.value)}` : propText(effect));

const LEVEL_TAIL = /\s*(-\s*)?(cấp( độ)?|lv\.?)\s*\d+$/i;
const kekkeiOf = ({ kekkei }, root) => {
  const icon = (row) => `${root}/Resource/icon/${row}.png`;
  const maxLevel = Math.max(0, kekkei.levels.length - 2); // xem Kekkei.maxLevel
  const first = { name: plain(kekkei.life[0]?.name ?? '').replace(LEVEL_TAIL, '') || 'Kỹ năng chính', icon: '/_app/icons/heart.png', steps: kekkei.life.filter((s) => s.need <= maxLevel).map((s) => ({ need: s.need, text: `Máu +${count(s.hp)}` })) };
  const others = [...kekkei.skills].sort(([a], [b]) => a - b).map(([, rows]) => ({
    name: plain(rows[0].name).replace(LEVEL_TAIL, ''), icon: icon(rows[0].row), steps: rows.map((s) => ({ need: s.need, text: plain(s.tips) })),
  }));
  return { maxLevel, skills: [first, ...others] };
};

const GATE_NAMES = ['Khai Môn', 'Thương Môn', 'Sinh Môn', 'Đỗ Môn', 'Cảnh Môn', 'Kinh Môn', 'Kỳ Môn', 'Tử Môn'];

/** Chân dung linh thú, thiếu thì lấy của con cùng số đuôi. */
const petPicture = (appr, portraits) => {
  const found = [appr, TWINS.get(appr)].find((a) => a && portraits.get(a, 'head'));
  return found ? `/admin/portraits/head/${found}.svg` : '/_app/icons/paw.png';
};

export function powerCatalog({ data, recruitable, icons, portraits }) {
  const petFamilies = Map.groupBy(data.pets.kinds.entries(), ([kind]) => Math.floor(kind / 1000));
  const skillText = (row) => row.skills.map((id) => data.pets.skills.get(id)).filter(Boolean).map((s) => `${plain(s.name)}: ${propText(s.prop)}`);
  const itemOfBoost = new Map([...data.items.values()].filter((i) => i.type === ITEM.BOOST).map((i) => [i.boost, i]));
  const forms = [...data.transforms.forms.values()];
  const formBoosts = new Set(forms.flatMap((f) => [f.boost, f.upgradeBoost]));
  const lookOf = (boost) => data.boosts.get(boost)?.effects.find((e) => e.type === LOOK)?.value;
  const ninjas = [...data.ninjas.values()].filter((n) => recruitable.canUse(n.id));
  const talents = new Set(ninjas.flatMap((n) => n.talents));
  return {
    stats: STAT_NAMES,
    kekkei: kekkeiOf(data, icons.root),
    gates: GATE_TABLE.map(({ type, amounts }, i) => ({ name: GATE_NAMES[i], stat: propName(type), amounts })),
    foster: ['body', 'ninjutsu', 'genjutsu', 'special'].map((key) => STAT_NAMES[key]),
    transform: {
      maxLevel: data.transforms.levels.length,
      forms: forms.map((f) => ({ appr: f.appr, level: f.level, name: plain(data.ninjas.get(lookOf(f.boost))?.name ?? data.boosts.get(f.boost)?.name ?? `Hình ${f.appr}`).replace(/ \([^)]*\)$/, '') })),
    },
    pets: [...petFamilies].map(([family, kinds]) => {
      const [first] = kinds[0][1];
      return {
        family, name: plain(first.name).replace(/\s*\([^)]*\)$/, ''), icon: petPicture(first.appr, portraits), quality: first.quality, needLevel: first.needLevel,
        kinds: kinds.map(([kind, rows]) => ({ kind, star: kind % 1000, levels: rows.map((row) => [propsText(row.props), ...skillText(row)].join('\n')) })),
      };
    }).sort((a, b) => b.quality - a.quality || a.family - b.family),
    bonds: [...data.bonds.values()].map((b) => ({ id: b.id, name: plain(b.name), text: propsText(b.props), ninjas: b.ninjas })),
    boosts: [...data.boosts.values()].filter((b) => !b.retired && boostWorks(b) && !formBoosts.has(b.id)).map((b) => ({ id: b.id, name: plain(b.name), kind: b.kind, text: b.effects.map(effectText).filter(Boolean).join(', '), item: itemOfBoost.get(b.id) }))
      .filter((b) => b.text).map(({ item, ...b }) => ({ ...b, icon: item ? icons.item(item).url : '/_app/icons/boost.png' })),
    talents: Object.fromEntries([...data.talents.values()].filter((t) => talents.has(t.id)).map((t) => [t.id, { name: plain(t.name), text: plain(t.tips), needs: t.needs, kekkei: t.kekkei }])),
    gems: [...Map.groupBy([...data.items.values()].filter((i) => i.type === ITEM.GEM && (ordinaryGem(i.prop.type) || i.prop.type in GEM_TEXT)), (i) => i.family).values()]
      .map((gems) => ({ name: propName(gems[0].prop.type), gems: gems.toSorted((a, b) => a.level - b.level).map((g) => ({ id: g.id, level: g.level, text: propText(g.prop) })) })),
  };
}
