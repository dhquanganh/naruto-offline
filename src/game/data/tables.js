import { CURRENCY } from '../currency.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { RATE_ROWS } from './holidays.js';
import { extendLadders } from './ladder.js';

/** Nằm trong thư mục Resource. */
export const TABLES_FILE = 'ui/newshare/CompressXML.swf';

/*
 * Bảng dữ liệu của game nằm trong CompressXML.swf (thật ra là XML nén zlib, các bảng nối nhau
 * theo dạng "<config>...</config>tên@"). Server đọc thẳng từ file của người chơi khi khởi động,
 * nên repo không chứa dữ liệu game.
 */
export function splitTables(text) {
  const tables = new Map();
  for (const part of text.split('@')) {
    const end = part.lastIndexOf('>') + 1;
    const name = part.slice(end).trim();
    if (end && name) tables.set(name, part.slice(0, end));
  }
  return tables;
}

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescape = (s) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ENTITIES[e]);
const num = (v) => Number.parseFloat(v) || 0;

/** Các cột của một dòng: tên -> chữ. */
export function fieldsOf(body) {
  const fields = {};
  for (const [, key, value] of body.matchAll(/<([^\s/<>]+)>([^<]*)<\/\1>/g)) fields[key] ??= unescape(value);
  return fields;
}

/** Phần ruột của mọi dòng trong một bảng. */
export const recordsOf = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map(([, body]) => body);

function* records(xml, tag) {
  for (const body of recordsOf(xml, tag)) yield fieldsOf(body);
}

/** Đọc các cột đánh số: tên1, tên2... */
const numbered = (r, name, count) => Array.from({ length: count }, (_, i) => r[`${name}${i + 1}`]);

const commonFighter = (r) => ({
  id: num(r.武将编号),
  name: r.名字,
  appr: num(r.外形),
  school: num(r.流派), // 0 thể thuật, 1 nhẫn thuật, 2 ảo thuật
  distance: num(r.远近),
  attackDistance: num(r.攻击距离),
  hitEffect: num(r.打击特效),
  hp: num(r.生命),
  chakra: num(r.查克拉),
  speed: num(r.速度),
  crit: num(r.暴击),
  toughness: num(r.韧性),
  hit: num(r.命中),
  dodge: num(r.闪避),
  block: num(r.格挡),
  pierce: num(r.破击),
  lethal: num(r.必杀),
  slots: numbered(r, '技能', 4).map(num), // số dương là kỹ năng chủ động, số âm là bị động
  talents: (r.天赋 ?? '').split('|').map(num).filter(Boolean),
});

/** Nhẫn giả của người chơi: các chỉ số ở đây là hệ số, giá trị cuối tính trong formulas.js. */
const parseNinja = (r) => ({
  ...commonFighter(r),
  rank: num(r.等级), // 3 C, 4 B, 5 A, 6 S, 7 SS, 8 SSS; nhân vật chính là 0
  rates: { body: num(r.体术), ninjutsu: num(r.忍术), genjutsu: num(r.幻术), special: num(r.特技) },
});

const parseMonster = (r) => ({
  ...commonFighter(r),
  level: Math.round(num(r.等级)),
  hp: Math.round(num(r.生命)),
  attack: [r.体术攻击, r.忍术攻击, r.幻术攻击].map((v) => Math.round(num(v))),
  defense: [r.体术防御, r.忍术防御, r.幻术防御].map((v) => Math.round(num(v))),
  specialAttack: Math.round(num(r.特技攻击)),
  specialDefense: Math.round(num(r.特技防御)),
});

const parseEffects = (r) =>
  [1, 2, 3, 4, 5]
    .map((i) => ({
      type: num(r[`附加效果${i}`]),
      buff: num(r[`buff编号${i}`]),
      onEnemy: num(r[`buff目标${i}`]) === 1,
      chance: num(r[`命中概率${i}`]),
      rounds: num(r[`持续回合${i}`]),
      value: num(r[`buff伤害值${i}`]),
      proc: num(r[`触发概率${i}`] ?? r[`buff触发概率${i}`]), // tỉ lệ buff tự phát huy, ví dụ hồi sinh
      effectId: num(r[`特效编号${i}`]),
      cap: num(r[`上限值${i}`]),
    }))
    .filter((e) => e.type);

const commonSkill = (r) => ({
  id: num(r.技能编号),
  name: r.名称,
  icon: num(r.icon),
  tips: r.tips ?? '',
  cooldown: num(r.冷却CD回合),
  effects: parseEffects(r),
});

const parseSkill = (r) => ({
  ...commonSkill(r),
  action: num(r.动作编号),
  hurtAction: num(r.受击动作),
  hurtEffect: num(r.受击特效),
  distance: num(r.远近),
  castDistance: num(r.施法距离),
  power: num(r.伤害系数),
  cost: -num(r.怒气消耗),
});

const parsePassive = (r) => ({
  ...commonSkill(r),
  action: num(r.动作编号),
  distance: num(r.施法距离),
  chance: num(r.触发概率),
  kind: num(r.特殊功能),
});

const parseArt = (r) => ({ ...commonSkill(r), effectId: num(r.特效编号) });

const parseBuff = (r) => ({
  id: num(r.编号),
  name: r.名称,
  tips: r.tips ?? '',
  icon: num(r.icon),
  location: num(r.Icon显示位置),
  effectId: num(r.特效编号),
  func: num(r.功能), // ý nghĩa xem battle/buffs.js
  stacks: num(r.属性叠加) === 1,
});

/** needs: những nhẫn giả phải có, đúng bậc đó trở lên; kekkei: cấp huyết kế tối thiểu của người mang thiên phú. */
const parseTalent = (r) => ({ id: num(r.index), name: r.name, icon: num(r.icon), tips: r.tips ?? '', needs: (r.fighter ?? '').split('|').map(num).filter(Boolean), kekkei: num(r.xueji) });

/**
 * Huyết kế giới hạn. levels[n]: giá và cấp nhân vật để lên cấp n; life: kỹ năng cộng máu, need là cấp huyết kế;
 * skills: loại -> các cấp của kỹ năng phụ, need là cấp của kỹ năng cộng máu, times là số lần tối đa trong một trận,
 * row là dòng buff để hiện icon.
 */
function parseKekkei(xml) {
  const skills = Map.groupBy([...records(xml, '副技能')], (r) => num(r.技能类型));
  const byLevel = (a, b) => a.level - b.level;
  return {
    levels: [...records(xml, '升级表')].map((r) => ({ level: num(r.level), heroLevel: num(r.角色等级), exp: num(r.经验), arcana: num(r.奥义) })).sort(byLevel),
    life: [...records(xml, '主技能')].map((r) => ({ level: num(r.等级), name: r.名字 ?? '', need: num(r.血继限界等级), hp: num(r.附加生命值) })).sort(byLevel),
    skills: new Map([...skills].map(([type, rows]) => [type, rows.map((r) => ({
      level: num(r.技能等级), name: r.技能名字 ?? '', tips: r.技能描述 ?? '', row: num(r.buff), need: num(r.主技能等级), values: r.数值参数.split('|').map(Number), times: num(/tối đa (\d+) lần/i.exec(r.技能描述)?.[1]),
    })).sort(byLevel)])),
  };
}

/** Chỉ số của một cửa trong phó bản tinh anh. */
const parseEliteRound = (r) => ({
  elite: num(r.副本编号),
  round: num(r.出场轮次),
  hp: num(r.生命),
  speed: Math.round(num(r.速度)),
  crit: num(r.暴击),
  toughness: num(r.韧性),
  hit: num(r.命中),
  dodge: num(r.闪避),
  block: num(r.格挡),
  pierce: num(r.破击),
  lethal: num(r.必杀),
});

const pairs = (values) => values.filter((v) => v?.includes('|')).map((v) => v.split('|').map(num));

/** Điều kiện để có một nhẫn giả. Client tự kiểm tra theo đúng bảng này trước khi cho bấm. */
const parseRecruit = (r) => ({
  id: num(r.index),
  listed: num(r.type) === 1, // hiện trong danh sách chiêu mộ
  level: num(r.level),
  elite: Number(/^2\|(\d+)$/.exec(r.dup1 ?? '')?.[1] ?? 0), // phải qua phó bản tinh anh nào trước
  owned: { 3: num(r.C), 4: num(r.B), 5: num(r.A), 6: num(r.S) }, // số đồng đội cần có theo hạng
  requires: numbered(r, 'require', 2).map(num).filter(Boolean),
  costs: pairs(numbered(r, 'waste', 3)).map(([type, amount]) => ({ type: Math.abs(type), amount })),
  items: pairs(numbered(r, 'love', 4)).map(([id, count]) => ({ id, count })),
});

/** Trả về Map: mã phó bản tinh anh -> các cửa theo thứ tự. */
function parseElites(xml) {
  const rounds = [...records(xml, '精英副本')].map(parseEliteRound).filter((r) => r.elite);
  return new Map([...new Set(rounds.map((r) => r.elite))].map((id) => [id, rounds.filter((r) => r.elite === id).sort((a, b) => a.round - b.round)]));
}

/** Loại vật phẩm, trùng với mã loại của client. */
export const ITEM = { EQUIP: 1, MATERIAL: 3, RECIPE: 4, BOOST: 5, SCRIPT: 6, TREASURE: 7, PORTRAIT: 8, CRYSTAL: 9, SHARD: 10, GEM: 11 };

const GIFT_SCRIPTS = new Set(['libao', 'scriptlibao', 'scriptzhanyi', 'scriptitem']);

const parseItem = (type) => (r) => ({
  id: num(r.编号),
  type,
  name: r.道具名,
  icon: num(r.Icon编号),
  color: num(r.名字颜色 ?? r.颜色),
  useLevel: num(r.使用等级),
  sellType: num(r.出售类型),
  price: num(r.道具价格),
  maxStack: num(r.可叠加上限) || 1,
  ninja: num(r.武将), // thẻ này dùng để chiêu mộ ai
  tips: r.Tips ?? '',
  gift: GIFT_SCRIPTS.has(r.脚本名), // có thể là hộp quà
  stages: (r.产出副本ID ?? '').split('|').map(num).filter((id) => id > 0), // mã các ải rơi món này, xem chapters.js
});

const parseEquip = (r) => ({
  ...parseItem(ITEM.EQUIP)(r),
  slot: num(r.道具类型), // 0 vũ khí, 1 áo, 2 đai lưng, 3 dây chuyền, 4 băng trán, 5 bùa
  tier: num(r.装备品质), // 1 trắng ... 5 vàng, 6 đặc biệt, 0 đồ cũ
  suit: num(r.套装编号),
  props: [1, 2, 3].map((i) => ({ type: num(r[`属性类型${i}`]), base: num(r[`属性值${i}`]), growth: num(r[`成长值${i}`]) })).filter((p) => p.type),
  qualities: (r.随机品质 ?? '0').split('|').map(num),
  costFactor: num(r.强化品质等级) || 1,
  refineCost: num(r.洗炼消耗?.split('|')[1]),
  sockets: num(r.镶嵌位),
  fuseCost: num(r.装备合成消耗), // bạc để ghép lên phẩm kế tiếp, xem fusion.js
});

/** Mảnh trang bị: gom đủ một chồng thì ghép thành trang bị. */
const parseShard = (r) => ({ ...parseItem(ITEM.SHARD)(r), makes: num(r.合成装备ID) });

const parseGem = (r) => ({
  ...parseItem(ITEM.GEM)(r),
  useLevel: num(r.需求等级),
  family: num(r.类型), // mỗi trang bị chỉ khảm một viên mỗi loại
  level: num(r.级别),
  prop: { type: num(r.属性1), value: num(r.数值1) },
  mergeCost: num(r.消耗价格),
});

/** Công thức rèn: base cộng nguyên liệu thành makes. keep*: vàng để giữ cấp cường hóa, giữ phẩm chất, hoặc thay nguyên liệu. */
const parseRecipe = (r) => ({
  ...parseItem(ITEM.RECIPE)(r),
  base: num(r.合成前道具),
  makes: num(r.合成道具ID),
  materials: [1, 2, 3, 4, 5, 6].map((i) => ({ id: num(r[`材料${i}`]), count: num(r[`数量${i}`]) })).filter((m) => m.id && m.count),
  keepLevel: num(r.保留强化),
  keepQuality: num(r.保留品质),
  skipMaterials: num(r.元宝合成),
});

const parseBoostItem = (r) => ({ ...parseItem(ITEM.BOOST)(r), boost: num(r.buff编号) });
const parsePortrait = (r) => ({ ...parseItem(ITEM.PORTRAIT)(r), appr: num(r.怪物Appr), prop: { type: num(r.属性1), value: num(r.数值1) } });
const parseCrystal = (r) => ({ ...parseItem(ITEM.CRYSTAL)(r), chakra: num(r.查克拉), shards: num(r.碎片) });

/** Tăng sức có thời hạn, dùng ngoài trận. Giá trị từ 1 trở xuống là phần trăm, giống buff trong trận. */
const parseBoost = (r) => ({
  id: num(r.编号),
  name: r.名称,
  icon: num(r.Icon),
  location: num(r.Icon显示位置),
  effect: num(r.特效编号), // hình danh hiệu hay huy chương trên đầu nhân vật, xem insignia.js
  kind: num(r.类型), // cùng loại thì thay thế nhau
  level: num(r.等级),
  timing: num(r.持续类型),
  seconds: num(r.持续时间),
  clearing: num(r.清除方式),
  scope: num(r.加成对象),
  effects: [1, 2, 3, 4, 5].map((i) => ({ type: num(r[`功能${i}`]), value: num(r[`数值${i}`]) })).filter((e) => e.type && e.value),
});

/** Một dòng hàng của NPC. currency: số dương là loại tiền (xem currency.js), số âm là đổi bằng vật phẩm có mã đó. */
const parseSale = (r) => ({ id: num(r.道具id), price: num(r.价格), currency: -num(r.购买货币类型) });
/**
 * Cửa hàng của từng sự kiện: trang guoqingMMH, và VIP4shopMMH, VIP6shopMMH, VIP9shopMMH đi kèm.
 * coin là tiền của sự kiện, badge là huy hiệu VIP của nó: hai dòng đầu của trang nào cũng theo thứ tự này.
 */
function parseFestivals(xml) {
  const sheets = new Map();
  for (const [, tag, body] of xml.matchAll(/<(guoqing\d{3}|VIP\dshop\d{3})>([\s\S]*?)<\/\1>/g)) {
    const r = fieldsOf(body);
    sheets.set(tag, [...(sheets.get(tag) ?? []), { ...parseSale(r), stock: num(r.道具数量), order: num(r.排序ID) }]);
  }
  for (const rows of sheets.values()) rows.sort((a, b) => a.order - b.order);
  return [...sheets.keys()].filter((tag) => tag.startsWith('guoqing')).sort().map((tag) => {
    const code = tag.slice(-3);
    const rows = sheets.get(tag);
    return { code, coin: rows[0].id, badge: rows[1].id, rows, vip: Object.fromEntries([4, 6, 9].map((tier) => [tier, sheets.get(`VIP${tier}shop${code}`)]).filter(([, list]) => list)) };
  });
}

const SALE_TABS = [
  'Gemstone', 'Material', 'Buffshop', 'Integration', 'Crossserver', // ngọc, nguyên liệu, bùa, đổi điểm, liên server
  'faction', // cửa hàng cống hiến của bang
  'changeshop', // thẻ biến hình, đổi bằng Mặt nạ biến thân
  'fcard', 'xiaocard', 'wuyingcard', 'SSScard', // thẻ chiêu mộ: thường, Akatsuki, Ngũ Ảnh, SSS
  'Equiplevel60', 'Equiplevel80', 'Equiplevel100', 'Equiplevel120',
  'EquipVIP50', 'EquipVIP90', 'EquipVIP100', // công thức rèn
];

/** Bảng của game có vài dòng trống không có mã. */
const byId = (xml, tag, parse) => new Map([...records(xml, tag)].map(parse).filter((x) => x.id).map((x) => [x.id, x]));

/** Thăng cấp nhẫn giả: mã hiện tại -> mã kế tiếp. */
function parseUpgrades(xml) {
  const next = new Map();
  for (const r of records(xml, 'levelup')) {
    let from = num(r.fighterid);
    for (let i = 1; num(r[`level${i}`]); i += 1) {
      const to = num(r[`level${i}`]);
      next.set(from, to);
      from = to;
    }
  }
  return next;
}

/** Ghép trang bị: mã món -> mã món cùng loại, cao hơn một phẩm. */
function parseFusions(xml) {
  const next = new Map();
  for (const r of records(xml, '装备合成')) numbered(r, 'level', 5).map(num).reduce((from, to) => (from && to && next.set(from, to), to));
  return next;
}

/** Đặc quyền VIP. Trả về Map: mã đặc quyền -> giá trị theo cấp VIP 0 tới 12, xem vip.js. */
const parseVip = (xml) => new Map([...records(xml, 'vipfunction')].map((r) => [num(r.类型), Array.from({ length: 13 }, (_, i) => num(r[`Vip${i}`]))]));

/** Biến hình. levels: từng cấp { exp, props }; forms: Map theo hình, cost âm nghĩa là chỉ dùng được bằng thẻ. */
function parseTransforms(xml) {
  // Dòng của mỗi cấp tên là exp mà bên trong cũng có một ô tên exp, nên không dùng records được.
  const levels = [...xml.matchAll(/<level>\d+<\/level>[^<]*<exp>(\d+)<\/exp>([^]*?)<\/exp>/g)].map(([, exp, row]) => {
    const cell = (name) => num(row.match(new RegExp(`<${name}>([^<]*)<`))?.[1]);
    return { exp: num(exp), props: [1, 2, 3, 4, 5].map((i) => ({ type: cell(`att${i}`), value: cell(`num${i}`) })) };
  });
  const catalogs = [...records(xml, 'catalog')].map((r) => r.name);
  const forms = catalogs.flatMap((name) => [...records(xml, name)]).filter((r) => num(r.appr)).map((r) => ({
    appr: num(r.appr), level: num(r.needlevel), cost: num(r.cost), card: num(r.itemid), boost: num(r.buffid), upgradeBoost: num(r.upgrade), evolvePrice: num(r.upprize),
  }));
  return { levels, forms: new Map(forms.map((f) => [f.appr, f])) };
}

/** Việc tính điểm tiên phong. param: phó bản hay chiến dịch nào, hoặc lượng tinh lực cho mỗi lần cộng điểm. */
const parseActivity = (r) => ({
  type: num(r.type), event: num(r.evt), param: num(r.param), from: num(r.levelmin), to: num(r.levelmax), score: num(r.tscore), max: num(r.maxscore),
});

/** Linh thú. kinds: Map: loài * 1000 + số sao -> từng cấp; skills: kỹ năng bị động cộng thẳng cho người mang. */
function parsePets(xml, skillXml) {
  const kinds = new Map();
  for (const r of records(xml, 'pet')) {
    const id = num(r.index);
    if (!kinds.has(id)) kinds.set(id, []);
    kinds.get(id).push({
      name: r.name, appr: num(r.appr), quality: num(r.quality), level: num(r.level), exp: num(r.exp), needLevel: num(r.needlevel),
      props: [1, 2, 3, 4, 5].map((i) => ({ type: num(r[`att${i}`]), value: num(r[`num${i}`]) })).filter((p) => p.type),
      skills: [1, 2, 3, 4, 5].map((i) => num(r[`petskill${i}`])).filter(Boolean),
      currency: CURRENCY[-num(r.selltype)] ?? 'silver', price: num(r.sellnum),
    });
  }
  for (const levels of kinds.values()) levels.sort((a, b) => a.level - b.level);
  const skills = new Map([...records(skillXml, 'Sheet1')].map((r) => ({ id: num(r.skillID), icon: num(r.icon), name: r.skillname, prop: { type: num(r.att), value: num(r.num) } })).map((s) => [s.id, s]));
  return { kinds, skills };
}

/** Ràng buộc giữa các nhẫn giả. */
const parseBond = (r) => ({
  id: num(r.ID), name: r.羁绊名称,
  ninjas: [1, 2, 3, 4, 5].map((i) => num(r[`id${i}`])).filter(Boolean),
  props: [1, 2, 3].map((i) => ({ type: num(r[`att${i}`]), value: num(r[`num${i}`]) })).filter((p) => p.type),
});

/** Tháp Lãng Quên, mỗi dòng một tầng. Trong prizes, mã âm là loại tiền và rate tính bằng phần trăm. */
const parseFloor = (r) => ({
  scene: num(r.scene),
  foes: [1, 2, 3, 4].map((i) => num(r[`monsterid${i}`])).filter(Boolean),
  prizes: Array.from({ length: 9 }, (_, i) => ({ id: num(r[`prize${i + 1}`]), count: num(r[`number${i + 1}`]), rate: num(r[`rate${i + 1}`]) })).filter((p) => p.id),
});

/** Con đường Hokage. steps: từng bậc { count: số lần phải làm, amount: số quà }; item: mã vật phẩm, âm là loại tiền. */
const parseRoadTask = (r) => ({
  id: num(r.ID), param: num(r.param), stars: num(r.recommend), from: num(r.levelmin), to: num(r.levelmax), item: num(r.itemID),
  steps: Array.from({ length: 10 }, (_, i) => ({ count: num(r[`No${i + 1}`]), amount: num(r[`Num${i + 1}`]) })).filter((s) => s.count),
});

const minutesOf = (time = '') => time.split(':').reduce((sum, part) => sum * 60 + num(part), 0);
/** Lịch sự kiện trong bảng mở bằng icon đồng hồ. from, to: phút trong ngày; mapId: khu vực sự kiện dẫn tới. */
const parseEvent = (r) => ({ name: r.name.replace(/<[^>]*>/g, ''), from: minutesOf(r.stime), to: minutesOf(r.etime), mapId: num(r.mapid) });

/** Bảng nhân thưởng của game -> Map: hoạt động -> hệ số. Lấy số client hiện trong bảng, ví dụ "Tỷ lệ thưởng: 200%". */
function parseHolidayRates(rows) {
  return new Map(rows.filter((r) => RATE_ROWS[r.index]).map((r) => [RATE_ROWS[r.index], Number((r.uiwords.match(/(\d+)\s*%/) ?? r.tips.match(/(\d+)\s*%/))?.[1] ?? 100) / 100]));
}

/** Phó bản ẩn: chương -> độ khó -> màn. Bảng này ghi dữ liệu trong thuộc tính của thẻ, khác các bảng còn lại. */
function parseRaids(xml = '') {
  const attrs = (text) => Object.fromEntries([...text.matchAll(/([\w]+)="([^"]*)"/g)].map(([, key, value]) => [key, unescape(value)]));
  const parts = (text, tag) => [...text.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, 'g'))].map(([, head, body]) => ({ ...attrs(head), body }));
  return parts(xml, 'chapter').map((c) => ({
    id: num(c.id),
    name: c.name,
    difficulties: parts(c.body, 'difficulty').sort((a, b) => a.difficulty - b.difficulty).map((d) => parts(d.body, 'section').map((s) => ({
      id: num(s.id), name: s.name, openLevel: num(s.openlevel), background: num(s.background), foes: [...s.body.matchAll(/<monster id="(\d+)"/g)].map(([, id]) => num(id)),
    }))),
  }));
}

/** Boss thế giới. Trả về Map: mã boss -> Map: cấp -> chỉ số. */
function parseBosses(xml) {
  const bosses = new Map();
  for (const r of records(xml, '世界boss')) {
    const boss = { ...parseMonster(r), name: r.名字.replace(/<[^>]*>/g, '').replace(/ \((?:boss|SS)\)$/, '') };
    const family = num(r.bossid);
    if (!bosses.has(family)) bosses.set(family, new Map());
    bosses.get(family).set(boss.level, boss);
  }
  return bosses;
}

export function parseGameData(tables) {
  const table = (name) => {
    const xml = tables.get(name);
    if (!xml) throw new Error(`thiếu bảng ${name}`);
    return xml;
  };
  const [config, skill, recruit, item, npcsell] = ['config', 'skill', 'zhaomu', 'item', 'npcsell'].map(table);
  const bosses = parseBosses(config);
  return extendLadders({
    bosses,
    bossById: new Map([...bosses.values()].flatMap((family) => [...family.values()]).map((b) => [b.id, b])),
    ninjas: byId(config, '主角-忍术', parseNinja),
    monsters: byId(config, '怪物属性', parseMonster),
    elites: parseElites(config),
    skills: byId(skill, '主动技能', parseSkill),
    passives: byId(skill, '被动技能', parsePassive),
    arts: byId(skill, '禁术', parseArt),
    buffs: byId(skill, 'Buff', parseBuff),
    talents: byId(skill, 'talent', parseTalent),
    recruits: byId(recruit, 'zhaomu', parseRecruit),
    upgrades: parseUpgrades(recruit),
    fusions: parseFusions(tables.get('synthetic') ?? ''),
    vip: parseVip(table('vip')),
    activities: [...records(table('huoyuedu'), 'huoyuedu')].map(parseActivity),
    tower: [...records(table('losttower'), 'Sheet1')].map(parseFloor),
    pets: parsePets(table('netpet'), table('petskill')),
    bonds: byId(table('jiban'), 'Sheet1', parseBond),
    kekkei: parseKekkei(table('xuejijiexian')),
    announcements: new Map([...records(tables.get('notice') ?? '', 'announcement')].map((r) => [num(r.index), r.notice ?? ''])),
    road: [...records(table('hyzl'), 'hyzl')].map(parseRoadTask).filter((t) => t.steps.length),
    timetable: [...records(table('dingshihuodong'), 'Sheet1')].map(parseEvent),
    raids: parseRaids(table('mystical')),
    holidayRates: parseHolidayRates([...records(table('duobeijiangli'), 'Sheet1')].map((r) => ({ index: num(r.index), tips: r.tips ?? '', uiwords: r.uiwords ?? '' }))),
    transforms: parseTransforms(table('apprnew')),
    items: new Map([
      ...byId(item, '材料', parseItem(ITEM.MATERIAL)),
      ...byId(item, '脚本道具', parseItem(ITEM.SCRIPT)),
      ...byId(item, '碎片', parseShard),
      ...byId(item, '宝石', parseGem),
      ...byId(item, '装备表', parseEquip),
      ...byId(item, '合成配方', parseRecipe),
      ...byId(item, 'buff道具', parseBoostItem),
      ...byId(item, '藏宝图', parseItem(ITEM.TREASURE)),
      ...byId(item, '图鉴卡', parsePortrait),
      ...byId(item, '晶石', parseCrystal),
    ]),
    boosts: byId(skill, '非战斗buff', parseBoost),
    festivals: parseFestivals(npcsell),
    sales: Object.fromEntries(SALE_TABS.map((tab) => [tab, [...records(npcsell, tab)].map(parseSale)])),
  });
}

export async function loadGameData(resourceDir) {
  const file = path.join(resourceDir, TABLES_FILE);
  return parseGameData(splitTables(inflateSync(await readFile(file)).toString('utf8')));
}
