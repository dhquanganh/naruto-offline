import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { itemIcons, skillIcons } from './art/substitutes.js';
import { POTION as ARENA_POTION } from './arena.js';
import { SLOT_KEY } from './bonds.js';
import { boostWorks } from './boosts.js';
import { CURRENCY } from './currency.js';
import { CHAPTERS } from './data/chapters.js';
import { ELITES } from './data/elites.js';
import { QUESTS } from './data/quests.js';
import { ITEM } from './data/tables.js';
import { knownProp } from './equipment.js';
import { JADE } from './foster.js';
import { SEAL_CARD } from './gestures.js';
import { MAX_LEVEL } from './formulas.js';
import { INSTANT_CARD, openItem } from './loot.js';
import { SHIPS } from './data/escort.js';
import { COUPON } from './data/festival.js';
import { FRUIT, isContract } from './pets.js';
import { POTION as TOWER_POTION } from './tower.js';
import { HIRE_CARD, USABLES, isHireCard } from './usables.js';
import { SKILL_LIMITS } from './skill-book.js';

const HEROES = 8; // mã 1-8 là nhân vật chính

/* Danh mục cho trang quản lý: mọi vật phẩm và nhẫn giả của game, kèm hình và ghi chú món nào có tác dụng trong bản offline. */

const plain = (html) => html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

/** Nhóm trên trang quản lý, theo thứ tự hiện. */
const GROUPS = {
  equip: 'Trang bị', gem: 'Ngọc', card: 'Thẻ nhẫn giả', scroll: 'Cuộn, nguyên liệu', gift: 'Rương, đồ dùng', boost: 'Bùa, bình', shard: 'Mảnh ghép', recipe: 'Công thức', other: 'Khác',
};
const GROUP_OF_TYPE = { [ITEM.EQUIP]: 'equip', [ITEM.GEM]: 'gem', [ITEM.SHARD]: 'shard', [ITEM.RECIPE]: 'recipe', [ITEM.BOOST]: 'boost', [ITEM.TREASURE]: 'gift', [ITEM.MATERIAL]: 'scroll' };
const CARD_NAME = /^(\[[^\]]*\] )?thẻ (chiêu mộ|biến hình|dùng thử|ninja|\[)/i;

function groupOf(item, name, works) {
  if (item.ninja || CARD_NAME.test(name)) return 'card';
  if (GROUP_OF_TYPE[item.type]) return GROUP_OF_TYPE[item.type];
  if (/^cuộn/i.test(name)) return 'scroll';
  return works ? 'gift' : 'other';
}

// ---- Món nào có tác dụng trong bản offline ----

/** Mã những vật phẩm dùng để trả giá: chiêu mộ, thăng cấp, rèn, đổi hàng. */
function spentItems({ recruits, items, sales, festivals }, recruitable) {
  const events = festivals.flatMap((f) => [f, ...Object.values(f.vip).map((rows) => ({ rows }))]).flatMap(({ rows }) => rows).filter((r) => r.currency < 0).map((r) => -r.currency);
  const ids = new Set([...events, COUPON, ...SHIPS.map((s) => s.item), JADE, SEAL_CARD, FRUIT, ARENA_POTION, TOWER_POTION, SLOT_KEY]);
  for (const r of recruits.values()) if (recruitable.canUse(r.id)) for (const i of r.items) ids.add(i.id);
  for (const { materials } of items.values()) for (const m of materials ?? []) ids.add(m.id);
  for (const { currency } of Object.values(sales).flat()) if (currency < 0) ids.add(-currency);
  return ids;
}

function worksHere(item, data, recruitable, spent) {
  const equip = (id) => data.items.get(id)?.type === ITEM.EQUIP;
  switch (item.type) {
    case ITEM.EQUIP: return true;
    case ITEM.GEM: return knownProp(item.prop.type);
    case ITEM.SHARD: return data.items.has(item.makes) && worksHere(data.items.get(item.makes), data, recruitable, spent);
    case ITEM.RECIPE: return equip(item.base) && equip(item.makes);
    case ITEM.BOOST: return item.id in USABLES || boostWorks(data.boosts.get(item.boost));
    default:
      if (isHireCard(item.id, data.ninjas)) return recruitable.canUse(item.id - HIRE_CARD);
      if (isContract(item.id) || spent.has(item.id) || recruitable.canUse(item.id - INSTANT_CARD)) return true;
      return openItem(item, MAX_LEVEL, data, { has: () => true }) !== null;
  }
}

// ---- Hình ----

const NINJA_ITEM = /^(\[[^\]]*\] )?thẻ (?!triệu hồi)|^orochimaru/i;
/** Các từ trong tên, bỏ dấu câu và số: những món cùng một họ bắt đầu giống nhau. */
const wordsOf = (name) => name.toLowerCase().match(/\p{L}+/gu) ?? [];
/** Hình vẽ sẵn trong src/public/admin/glyphs, cho những món không còn cách nào khác. */
const GLYPHS = [
  ['paw', /triệu hồi|tinh linh|linh hồn|khế ước|vĩ thú|cưng|đồng hành/i],
  ['book', /sách/i],
  ['scroll', /cuộn|công thức|lệnh|thông tin|trang |bản đồ/i],
  ['gift', /quà|gói|hộp|rương|bao lì xì|túi|phần thưởng|mục tiêu|thưởng/i],
  ['medal', /huy hiệu|huy chương|cúp|dấu ấn|cờ /i],
  ['coin', /xu\b|đồng xu|nạp tiền/i],
  ['card', /thẻ|phiếu/i],
  ['gem', /tinh thể|ngọc|đá|khoáng|lõi/i],
  ['food', /bánh|trái|táo|dưa|dừa|xoài|bơ|sầu|sữa|trứng|bột|socola|bí ngô|gà|ngải|gừng|tráng miệng|hoa/i],
];

/** Tìm hình cho vật phẩm và kỹ năng. Trả về { url, exact }; exact là false khi phải dùng hình khác thay thế. */
export class Icons {
  #files;
  #skills;
  #names;
  #known; // những món có hình gốc, để tìm món cùng họ

  /** root: địa chỉ thư mục game trên web, ví dụ /cdn_rus. */
  constructor({ resourceDir, root, data, recruitable }) {
    const pngs = (name) => {
      const dir = path.join(resourceDir, name);
      return new Set(existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => Number(f.slice(0, -4))) : []);
    };
    Object.assign(this, { root, data });
    this.#files = pngs('icon');
    this.#skills = pngs('icon/skill');
    // Tên trơn hoặc tên gọi (từ cuối) của từng nhẫn giả -> người đó. Tên dài đứng trước để "Pain Thiên Đạo" không nhầm thành "Pain".
    this.#names = [...data.ninjas.values()]
      .filter((n) => n.id > HEROES && recruitable.canUse(n.id) && recruitable.familyOf(n.id) === n.id)
      .flatMap((n) => {
        const words = wordsOf(plain(n.name).replace(/ \(.*/, ''));
        return [[words.join(' '), n], [words.at(-1), n]];
      })
      .sort((a, b) => b[0].length - a[0].length);
    this.#known = [...data.items.values()].filter((i) => this.#files.has(i.icon)).map((i) => ({ icon: i.icon, type: i.type, words: wordsOf(plain(i.name)) }));
  }

  #file = (id) => (this.#files.has(id) ? `${this.root}/Resource/icon/${id}.png` : null);
  #firstFile = (ids) => ids.map(this.#file).find(Boolean) ?? null;
  portrait = (appr, size = 'head') => `/admin/portraits/${size}/${appr}.svg`;

  #ninjaOn(item) {
    const { ninjas } = this.data;
    const direct = ninjas.get(item.ninja) ?? ninjas.get(item.id - INSTANT_CARD);
    const name = plain(item.name).toLowerCase();
    return direct ?? (NINJA_ITEM.test(name) ? this.#names.find(([n]) => ` ${wordsOf(name).join(' ')} `.includes(` ${n} `))?.[1] : null);
  }

  /** Món cùng loại gần giống nhất mà có hình. */
  #similar(item) {
    const { items } = this.data;
    if (item.type === ITEM.SHARD || item.type === ITEM.RECIPE) {
      const product = items.get(item.makes);
      return product?.type === ITEM.EQUIP ? this.item(product).url : null;
    }
    const closest = (match, key) => [...items.values()].filter((i) => i.type === item.type && this.#files.has(i.icon) && match(i)).sort((a, b) => Math.abs(a[key] - item[key]) - Math.abs(b[key] - item[key]))[0];
    const other = (item.type === ITEM.EQUIP && closest((i) => i.slot === item.slot && i.tier >= 4, 'useLevel')) || (item.type === ITEM.GEM && closest(() => true, 'level'));
    return other ? this.#file(other.icon) : null;
  }

  /** Món có tên bắt đầu giống nhất, như các Huy hiệu hay các hộp Quà. */
  #relative(item) {
    const words = wordsOf(plain(item.name));
    let best = null;
    for (const known of this.#known) {
      let same = 0;
      while (same < words.length && words[same] === known.words[same]) same += 1;
      const score = same * 10 + (known.type === item.type ? 5 : 0) - Math.abs(known.words.length - words.length);
      if (same && score > (best?.score ?? -Infinity)) best = { icon: known.icon, score };
    }
    return best && this.#file(best.icon);
  }

  item(item) {
    const exact = this.#file(item.icon);
    if (exact) return { url: exact, exact: true };
    const ninja = this.#ninjaOn(item);
    const url = this.#firstFile(itemIcons(item.icon)) ?? (ninja ? this.portrait(ninja.appr) : this.#similar(item) ?? this.#relative(item));
    const name = plain(item.name);
    return { url: url ?? `/_app/admin/glyphs/${GLYPHS.find(([, match]) => match.test(name))?.[0] ?? 'pouch'}.svg`, exact: false };
  }

  skill(icon) {
    const id = [icon, ...skillIcons(icon)].find((i) => this.#skills.has(i));
    return id ? `${this.root}/Resource/icon/skill/${id}.png` : '/_app/admin/glyphs/scroll.svg';
  }

  /** Icon loại tiền, theo tên trong nhân vật. */
  currency = (name) => this.#file(Number(Object.keys(CURRENCY).find((code) => CURRENCY[code] === name))) ?? '/_app/admin/glyphs/coin.svg';
}

// ---- Danh mục ----

const RANKS = { 0: '', 3: 'C', 4: 'B', 5: 'A', 6: 'S', 7: 'SS', 8: 'SSS' };

/** Các bậc của một nhẫn giả, từ dạng ban đầu tới cao nhất. */
function stepsOf(root, { ninjas, upgrades }, recruitable) {
  const steps = [];
  for (let id = root; id && recruitable.canUse(id); id = upgrades.get(id)) {
    const { name, rank, appr } = ninjas.get(id);
    steps.push({ id, name: plain(name), rank: RANKS[rank] ?? '', appr });
  }
  return steps;
}

export function buildCatalog({ data, recruitable, icons }) {
  const spent = spentItems(data, recruitable);
  const items = [...data.items.values()].map((item) => {
    const name = plain(item.name);
    const { url, exact } = icons.item(item);
    const works = worksHere(item, data, recruitable, spent);
    return {
      id: item.id, name, icon: url, exact, group: groupOf(item, name, works), color: item.color, level: item.useLevel, stack: item.maxStack,
      note: plain(item.tips), works,
      ...(item.type === ITEM.EQUIP && { slot: item.slot, tier: item.tier, qualities: item.qualities }),
    };
  });
  const roots = [...data.ninjas.keys()].filter((id) => id > HEROES && recruitable.canUse(id) && recruitable.familyOf(id) === id);
  const ninjas = roots.map((id) => {
    const steps = stepsOf(id, data, recruitable);
    return { id, name: steps[0].name.replace(/ \([^)]*\)$/, ''), school: data.ninjas.get(id).school, level: data.recruits.get(id)?.level ?? 0, steps };
  });
  return {
    groups: GROUPS,
    items,
    ninjas,
    currencies: { ...Object.fromEntries(Object.values(CURRENCY).map((name) => [name, icons.currency(name)])), vipExp: '/_app/admin/glyphs/medal.svg', vigour: '/_app/admin/glyphs/food.svg' },
    quests: storyOf(),
    elites: ELITES.map(({ id, name, level }) => ({ id, name, level })),
    maxLevel: MAX_LEVEL,
    skillLimits: SKILL_LIMITS,
  };
}

/** Nhiệm vụ chính, xếp theo chương của ải gần nhất phía sau nó. */
function storyOf() {
  const main = QUESTS.filter((q) => q.main);
  const chapterOf = new Map(CHAPTERS.flatMap((c) => c.stages.map((s) => [s.id, c.name])));
  let chapter = CHAPTERS.at(-1).name;
  return main.toReversed().map((q) => {
    chapter = chapterOf.get(q.objective.stage) ?? chapter;
    return { id: q.id, name: q.name, chapter };
  }).reverse();
}
