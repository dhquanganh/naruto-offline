import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { GearIcons } from './art/gear-icons.js';
import { itemIcons, skillIcons } from './art/substitutes.js';
import { POTION as ARENA_POTION } from './arena.js';
import { SLOT_KEY } from './bonds.js';
import { WAR_ITEMS } from './data/ninja-war.js';
import { boostWorks, isBotBoost } from './boosts.js';
import { CURRENCY } from './currency.js';
import { CHAPTERS } from './data/chapters.js';
import { ELITES } from './data/elites.js';
import { GROUP_THINGS, PLAIN_THINGS } from './data/icon-kinds.js';
import { RANKS, isNewStep } from './data/ladder.js';
import { QUESTS } from './data/quests.js';
import { ITEM } from './data/tables.js';
import { knownProp } from './equipment.js';
import { fighterKey } from './fighters.js';
import { JADE } from './foster.js';
import { SEAL_CARD } from './gestures.js';
import { MAX_LEVEL } from './formulas.js';
import { INSTANT_CARD, openItem } from './loot.js';
import { SHIPS } from './data/escort.js';
import { COUPON } from './data/festival.js';
import { BOUQUETS } from './data/fun.js';
import { TOKEN, ZONE } from './data/guilds.js';
import { HORN } from './friends.js';
import { FRUIT, isContract } from './pets.js';
import { drawings } from './pictures.js';
import { powerCatalog } from './power-catalog.js';
import { plainText as plain } from './text.js';
import { POTION as TOWER_POTION } from './tower.js';
import { HIRE_CARD, USABLES, isHireCard } from './usables.js';
import { SKILL_LIMITS } from './skill-book.js';

const HEROES = 8; // mã 1-8 là nhân vật chính

/* Danh mục cho trang quản lý: mọi vật phẩm và nhẫn giả của game, kèm hình và ghi chú món nào có tác dụng trong bản offline. */

/** Nhóm trên trang quản lý, theo thứ tự hiện. */
const GROUPS = {
  equip: 'Trang bị', gem: 'Ngọc', card: 'Thẻ nhẫn giả', scroll: 'Cuộn, nguyên liệu', gift: 'Rương, đồ dùng', boost: 'Bùa, bình', shard: 'Mảnh ghép', recipe: 'Công thức', custom: 'Buff tự tạo', other: 'Khác',
};
const GROUP_OF_TYPE = { [ITEM.EQUIP]: 'equip', [ITEM.GEM]: 'gem', [ITEM.SHARD]: 'shard', [ITEM.RECIPE]: 'recipe', [ITEM.BOOST]: 'boost', [ITEM.TREASURE]: 'gift', [ITEM.MATERIAL]: 'scroll' };
const CARD_NAME = /^(\[[^\]]*\] )?thẻ (chiêu mộ|biến hình|dùng thử|ninja|\[)/i;

function groupOf(item, name, works) {
  if (item.custom) return 'custom';
  if (item.ninja || CARD_NAME.test(name)) return 'card';
  if (GROUP_OF_TYPE[item.type]) return GROUP_OF_TYPE[item.type];
  if (/^cuộn/i.test(name)) return 'scroll';
  return works ? 'gift' : 'other';
}

// ---- Món nào có tác dụng trong bản offline ----

/** Mã những vật phẩm dùng để trả giá: chiêu mộ, thăng cấp, rèn, đổi hàng. */
function spentItems({ recruits, items, sales, festivals }, recruitable) {
  const events = festivals.flatMap((f) => [f, ...Object.values(f.vip).map((rows) => ({ rows }))]).flatMap(({ rows }) => rows).filter((r) => r.currency < 0).map((r) => -r.currency);
  const ids = new Set([...events, COUPON, ...SHIPS.map((s) => s.item), JADE, SEAL_CARD, FRUIT, ARENA_POTION, TOWER_POTION, SLOT_KEY, HORN, TOKEN, ZONE.heal, ...BOUQUETS.map((b) => b.item), ...Object.values(WAR_ITEMS)]);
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
/** Các từ trong tên, bỏ dấu câu và số: những món cùng một họ bắt đầu giống nhau. Bảng của game trộn hai kiểu ghép dấu nên phải chuẩn hóa. */
const wordsOf = (name) => name.normalize('NFC').toLowerCase().match(/\p{L}+/gu) ?? [];
/** Những món liên quan tới linh thú, và phiên bản nhỏ của vĩ thú. */
const PET_ITEM = /khế ước|hợp đồng|tinh linh|linh hồn/i;
const SMALL_PET = /mini|tiểu|\bcon$/i;
const PET_NOISE = new Set(['sao', 'vĩ', 'mini', 'tiểu', 'con', 'ninja']);

/** Hình vẽ sẵn, tên file không có đuôi. */
const DRAWINGS = new Set(readdirSync(new URL('../public/icons', import.meta.url)).map((f) => path.parse(f).name));

/**
 * Tìm hình cho vật phẩm và kỹ năng, dùng chung cho trang quản lý và client. Cache của launcher chỉ có những icon từng hiện ra, nên thiếu
 * nhiều; thiếu thì lần lượt thử hình vẽ riêng, trang bị dựng từ phẩm khác của chính món đó, món cùng loại, chân dung nhẫn giả hay linh thú, món cùng họ, rồi tới hình của cả nhóm.
 */
export class Icons {
  #files;
  #skills;
  #names;
  #known; // những món có hình gốc, để tìm món cùng họ

  /** root: địa chỉ thư mục game trên web, ví dụ /cdn_rus. */
  constructor({ resourceDir, root, data, recruitable, portraits }) {
    const pngs = (name) => {
      const dir = path.join(resourceDir, name);
      return new Set(existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => Number(f.slice(0, -4))) : []);
    };
    Object.assign(this, { root, data, portraits });
    this.#files = pngs('icon');
    this.#skills = pngs('icon/skill');
    this.gear = new GearIcons(path.join(resourceDir, 'icon'), data.items);
    // Tên trơn hoặc tên gọi (từ cuối) của từng nhẫn giả -> người đó. Tên dài đứng trước để "Pain Thiên Đạo" không nhầm thành "Pain".
    this.#names = [...data.ninjas.values()]
      .filter((n) => n.id > HEROES && recruitable.canUse(n.id) && recruitable.familyOf(n.id) === n.id)
      .flatMap((n) => {
        const words = wordsOf(plain(n.name).replace(/ \(.*/, ''));
        return [[words.join(' '), n], [words.at(-1), n]];
      })
      .sort((a, b) => b[0].length - a[0].length);
    this.byIcon = Map.groupBy(data.items.values(), (i) => i.icon);
    this.pets = [...new Map([...data.pets.kinds.values()].map(([p]) => [p.appr, p])).values()].map((p) => ({ appr: p.appr, small: SMALL_PET.test(plain(p.name)), words: wordsOf(plain(p.name)).filter((w) => !PET_NOISE.has(w)) }));
    this.#known = [...data.items.values()].filter((i) => this.#files.has(i.icon)).map((i) => ({ icon: i.icon, type: i.type, words: wordsOf(plain(i.name)) }));
  }

  #file = (id) => (this.#files.has(id) ? `${this.root}/Resource/icon/${id}.png` : null);
  #firstFile = (ids) => ids.find((id) => this.#files.has(id));
  portrait = (appr, size = 'head') => `/admin/portraits/${size}/${appr}.svg`;

  #ninjaOn(item) {
    const { ninjas } = this.data;
    const direct = ninjas.get(item.ninja) ?? ninjas.get(item.id - INSTANT_CARD);
    const name = plain(item.name).toLowerCase();
    return direct ?? (NINJA_ITEM.test(name) ? this.#names.find(([n]) => ` ${wordsOf(name).join(' ')} `.includes(` ${n} `))?.[1] : null);
  }

  /** Hình của linh thú ghi trong tên món đồ. Loài nhỏ không có hình thì dùng hình của loài lớn, và ngược lại. */
  #petOn(item) {
    const name = plain(item.name);
    if (!PET_ITEM.test(name)) return undefined;
    const words = wordsOf(name);
    const small = SMALL_PET.test(name);
    const score = (pet) => pet.words.filter((w) => words.some((own) => w.endsWith(own))).length / pet.words.length;
    const near = this.pets.filter((pet) => score(pet) > 0).sort((a, b) => score(b) - score(a) || Number(b.small === small) - Number(a.small === small));
    const [best] = near;
    return near.filter((pet) => pet.words[0] === best.words[0]).sort((a, b) => Number(b.small === small) - Number(a.small === small)).find((pet) => this.portraits?.icon(pet.appr))?.appr;
  }

  /** Icon của trang bị cùng ô, gần cấp nhất mà có hình. */
  #similar(item) {
    if (item.type !== ITEM.EQUIP) return undefined;
    return [...this.data.items.values()].filter((i) => i.type === ITEM.EQUIP && i.slot === item.slot && i.tier >= 4 && this.#files.has(i.icon))
      .sort((a, b) => Math.abs(a.useLevel - item.useLevel) - Math.abs(b.useLevel - item.useLevel))[0]?.icon;
  }

  /** Icon của món có tên bắt đầu giống nhất, như các Huy hiệu hay các hộp Quà. */
  #relative(item) {
    const words = wordsOf(plain(item.name));
    let best = null;
    for (const known of this.#known) {
      let same = 0;
      while (same < words.length && words[same] === known.words[same]) same += 1;
      const score = same * 10 + (known.type === item.type ? 5 : 0) - Math.abs(known.words.length - words.length);
      if (same && score > (best?.score ?? -Infinity)) best = { icon: known.icon, score };
    }
    return best?.icon;
  }

  /** Lấy hình ở đâu: { icon } là mã icon của game, { gear } là icon dựng từ phẩm khác, { appr } là chân dung, { drawing } là hình vẽ sẵn. */
  #source(item) {
    if (this.#files.has(item.icon)) return { icon: item.icon };
    if (DRAWINGS.has(String(item.icon))) return { drawing: String(item.icon) };
    if (this.gear.canBuild(item.icon)) return { gear: item.icon };
    const name = plain(item.name);
    const thing = (list) => list.find(([, match]) => match.test(name))?.[0];
    const sameNumber = this.#firstFile(itemIcons(item.icon));
    if (sameNumber) return { icon: sameNumber };
    const appr = this.#ninjaOn(item)?.appr ?? this.#petOn(item);
    if (appr && this.portraits?.icon(appr)) return { appr };
    const drawing = thing(PLAIN_THINGS);
    if (drawing) return { drawing };
    const product = [ITEM.SHARD, ITEM.RECIPE].includes(item.type) ? this.data.items.get(item.makes) : null;
    if (product?.type === ITEM.EQUIP) return this.#source(product); // mảnh và công thức mượn hình của món nó làm ra
    const icon = this.#similar(item) ?? this.#relative(item);
    return icon ? { icon } : { drawing: thing(GROUP_THINGS) };
  }

  /** Hình cho client, theo mã icon mà nó hỏi. undefined nếu không phải icon vật phẩm. */
  forGame(icon) {
    const [item] = this.byIcon.get(icon) ?? [];
    return item && this.#source({ ...item, icon }); // món đó có thể đã được đổi hình
  }

  item(item) {
    if (item.custom || item.repainted) return { url: `${this.root}/Resource/icon/${item.icon}.png`, exact: true };
    const { icon, gear, appr, drawing } = this.#source(item);
    if (gear) return { url: `${this.root}/Resource/icon/${gear}.png`, exact: gear === item.icon }; // missing-art.js trả hình đã dựng
    const url = icon ? this.#file(icon) : appr ? this.portrait(appr) : `/_app/icons/${drawing}.png`;
    return { url, exact: icon === item.icon };
  }

  skill(icon) {
    const id = [icon, ...skillIcons(icon)].find((i) => this.#skills.has(i));
    return id ? `${this.root}/Resource/icon/skill/${id}.png` : '/_app/admin/glyphs/scroll.svg';
  }

  /** Icon loại tiền, theo tên trong nhân vật. */
  currency = (name) => this.money(Number(Object.keys(CURRENCY).find((code) => CURRENCY[code] === name)));
  /** code: mã loại tiền của client, cũng là mã icon của nó. */
  money = (code) => this.#file(code) ?? '/_app/admin/glyphs/coin.svg';
}

// ---- Danh mục ----

/** Các bậc của một nhẫn giả, từ dạng ban đầu tới cao nhất. */
const stepsOf = (root, { ninjas }, recruitable) => recruitable.stepsFrom(root).filter(recruitable.canUse).map((id) => {
  const { name, rank, appr } = ninjas.get(id);
  return { id, name: plain(name), rank: RANKS[rank] ?? '', appr };
});

/** Mọi nhẫn giả và quái có đủ hình để ra trận, làm đối thủ ở trang quản lý. Quái trùng cả tên lẫn hình thì chỉ lấy con cấp cao nhất. */
function foesOf({ ninjas, monsters }, art) {
  const entry = (kind) => ({ id, name, appr, level }) => ({ key: fighterKey(kind, id), name: plain(name), appr, level: kind === 'quai' ? level : 0 });
  const people = [...ninjas.values()].filter((n) => n.id > HEROES && !isNewStep(n.id) && art.canFight(n.appr)).map(entry('ninja'));
  const beasts = [...monsters.values()].filter((m) => art.canFight(m.appr)).map(entry('quai')).sort((a, b) => b.level - a.level);
  return [...people, ...new Map(beasts.toReversed().map((m) => [`${m.name}|${m.appr}`, m])).values()].filter((f) => f.name);
}

export function buildCatalog({ data, recruitable, icons, portraits, art }) {
  const spent = spentItems(data, recruitable);
  const items = [...data.items.values()].filter((item) => !item.retired).map((item) => {
    const name = plain(item.name);
    const { url, exact } = icons.item(item);
    const works = worksHere(item, data, recruitable, spent);
    return {
      id: item.id, name, icon: url, exact, group: groupOf(item, name, works), color: item.color, level: item.useLevel, stack: item.maxStack,
      note: plain(item.tips), works, repainted: Boolean(item.repainted), custom: Boolean(item.custom),
      ...(isBotBoost(data.boosts.get(item.boost)) && { buff: true }), // gán được cho bot
      ...(item.type === ITEM.EQUIP && { slot: item.slot, tier: item.tier, qualities: item.qualities, sockets: item.sockets ?? 0 }),
    };
  });
  const roots = [...data.ninjas.keys()].filter((id) => id > HEROES && recruitable.canUse(id) && recruitable.familyOf(id) === id);
  const ninjas = roots.map((id) => {
    const steps = stepsOf(id, data, recruitable);
    return { id, name: steps[0].name.replace(/ \([^)]*\)$/, ''), school: data.ninjas.get(id).school, level: data.recruits.get(id)?.level ?? 0, steps };
  });
  return {
    groups: GROUPS,
    drawings: drawings(),
    items,
    ninjas,
    foes: foesOf(data, art),
    currencies: { ...Object.fromEntries(Object.values(CURRENCY).map((name) => [name, icons.currency(name)])), vipExp: '/_app/admin/glyphs/medal.svg', vigour: '/_app/admin/glyphs/food.svg', exp: icons.money(1), transform: icons.money(18) },
    quests: storyOf(),
    elites: ELITES.map(({ id, name, level }) => ({ id, name, level })),
    maxLevel: MAX_LEVEL,
    skillLimits: SKILL_LIMITS,
    power: powerCatalog({ data, recruitable, icons, portraits }),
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
