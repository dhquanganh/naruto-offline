import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { STAGES } from '../src/game/data/chapters.js';
import { BOSS_PLACES } from '../src/game/data/boss.js';
import { ELITES } from '../src/game/data/elites.js';
import { stepId } from '../src/game/data/ladder.js';
import { EXPEDITIONS, EXPEDITION_PLACES } from '../src/game/data/expeditions.js';
import { QUESTS } from '../src/game/data/quests.js';
import { PLACES } from '../src/game/data/world.js';

const xml = (tag, fields) => `<${tag}>\n${Object.entries(fields).map(([k, v]) => `<${k}>${v}</${k}> -- ghi chú`).join('\n')}\n</${tag}>`;

const FIGHTER = { 远近: 100, 攻击距离: 0, 打击特效: -10001, 查克拉: 50, 暴击: 0, 韧性: 0, 命中: 10000, 闪避: 0, 格挡: 0, 破击: 0, 必杀: 0 };
const HERO_SKILLS = { 技能1: 1000, 技能2: 1010, 技能3: 1020, 技能4: 1030 };
const ninja = (id, extra) =>
  xml('主角-忍术', {
    ...FIGHTER, 武将编号: id, 名字: `Hero ${id}`, 外形: id, 流派: 0, 等级: 0, 生命: 12500,
    体术: 265, 忍术: 265, 幻术: 265, 特技: 269, 速度: 6000, ...HERO_SKILLS, 天赋: '305|2010', ...extra,
  });
const monster = (id) =>
  xml('怪物属性', {
    ...FIGHTER, 武将编号: id, 名字: `Quái ${id}`, 外形: 1028, 流派: 0, 等级: 1, 生命: '3000.5', 速度: 4500,
    体术攻击: 700, 体术防御: 100, 忍术攻击: 700, 忍术防御: 100, 幻术攻击: 700, 幻术防御: 100, 特技攻击: 100, 特技防御: 100, 技能1: 1000, 技能4: 0,
  });
/** Mọi quái mà các ải và nhiệm vụ nhắc tới. */
const storyMonsters = () => {
  const questFoes = QUESTS.flatMap((q) => (q.objective.acts ?? []).flatMap((act) => act.foes ?? []));
  return [...new Set([...[...STAGES.values()].flatMap((s) => s.foes), ...questFoes].map((f) => f.id)), ...ELITES.flatMap((e) => e.foes), ...EXPEDITIONS.flatMap((e) => e.squads.flat(2))];
};
/** Hai phó bản tinh anh đầu có 6 cửa, còn lại 8, giống bảng gốc. */
const eliteRounds = ELITES.flatMap((e) =>
  Array.from({ length: e.id <= 2 ? 6 : 8 }, (_, i) =>
    xml('精英副本', { 副本编号: e.id, 出场轮次: i + 1, 生命: 2500 + 100 * i, 查克拉: 50, 速度: 4500, 暴击: 500, 韧性: 500, 命中: 10000, 闪避: 1000, 格挡: 500, 破击: 500, 必杀: 500 })));
/** Mỗi kỹ năng có 10 cấp, mã liền nhau. */
const skillFamily = (first, extra) =>
  Array.from({ length: 10 }, (_, i) =>
    xml('主动技能', {
      技能编号: first + i, 名称: `Chiêu ${first} cấp ${i}`, icon: first, tips: '&lt;b&gt;Mô tả&lt;/b&gt;', 动作编号: 51, 受击动作: 15, 受击特效: 0, 远近: 300, 施法距离: 0,
      伤害系数: 1.5 + i / 10, 冷却CD回合: 3, 怒气消耗: -15, ...extra,
    })).join('');
const effect = (i, 附加效果, fields) => Object.fromEntries(Object.entries({ 附加效果, 命中概率: 10000, ...fields }).map(([k, v]) => [`${k}${i}`, v]));
const buff = (编号, 功能, extra) => xml('Buff', { 编号, 功能, 名称: `Buff ${编号}`, icon: 7, Icon显示位置: 1, 特效编号: 0, 属性叠加: 0, ...extra });
const talent = (index, tips, needs = {}) => xml('talent', { index, name: `Thiên phú ${index}`, xueji: 0, fighter: 0, ...needs, tips: tips.replaceAll('<', '&lt;').replaceAll('>', '&gt;') });
const recruit = (index, extra) =>
  xml('zhaomu', { index, type: 0, C: 0, B: 0, A: 0, S: 0, require1: 0, require2: 0, dup1: 0, waste1: 0, waste2: 0, waste3: 0, level: 0, love1: 0, love2: 0, ...extra });
const boost = (编号, extra) => xml('非战斗buff', { 编号, 名称: `Bùa ${编号}`, Icon: 1, Icon显示位置: 0, 等级: 1, 持续类型: 1, 持续时间: 3600, 清除方式: 0, 加成对象: 0, ...extra });
const card = (编号, 武将) => xml('材料', { 编号, 道具名: `Thẻ ${编号}`, Icon编号: 编号, 名字颜色: 2, 出售类型: -22, 道具价格: 2, 可叠加上限: 999, 武将 });

const equip = (编号, slot, extra) =>
  xml('装备表', {
    编号, 道具名: `Trang bị ${编号}`, Icon编号: 编号, 颜色: 1, 装备品质: 1, 道具类型: slot, 使用等级: 1, 出售类型: -2, 道具价格: 100, 随机品质: '0|5|8|12|15|20', 强化品质等级: 3,
    属性类型1: slot ? 15 : 45, 属性值1: 100, 成长值1: 5, 属性类型2: 0, 属性值2: 0, 成长值2: 0, 属性类型3: 0, 套装编号: 0, 洗炼消耗: '-2|20000', 镶嵌位: 2, 可叠加上限: 1, 装备合成消耗: 250, ...extra,
  });
const gem = (编号, 类型, 级别, prop) =>
  xml('宝石', { 编号, 道具名: `Ngọc ${编号}`, 名字颜色: 2, 类型, Icon编号: 编号, 级别, 需求等级: 级别 === 1 ? 1 : 20, 消耗价格: 500, 属性1: prop, 数值1: 50 * 级别, 出售类型: -2, 道具价格: 1000, 可叠加上限: 999 });
const script = (编号, extra) => xml('脚本道具', { 编号, 道具名: `Hộp ${编号}`, Icon编号: 9, 名字颜色: 1, 使用等级: 1, 出售类型: -2, 道具价格: 10, 可叠加上限: 999, ...extra });
const sale = (tab, 道具id, 价格, 购买货币类型) => xml(tab, { 道具id, 道具数量: 0, 价格, 道具折扣: 100, 购买货币类型 });

const eventSale = (tab, 排序ID, 道具id, 道具数量, 价格, 购买货币类型) => xml(tab, { 排序ID, 道具id, 道具数量, 价格, 道具折扣: 100, 购买货币类型 });

/** Đặc quyền VIP; cấp không ghi thì lấy giá trị cuối. Mã 4 là xem nhanh kết quả trận đấu, để miễn phí cho tiện kiểm thử. */
const vipPerk = (类型, values) => xml('vipfunction', { 类型, ...Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`Vip${i}`, values[i] ?? values.at(-1)])) });

export const ELITE_MATE = 1012; // chỉ chiêu mộ được sau phó bản tinh anh đầu tiên
export const MATE = 5029; // đồng đội chiêu mộ được trong dữ liệu giả
export const MATE_NEXT = 25029; // hạng B, đứng sau C+50 của MATE
export const MATE_PLUS = stepId(MATE, 3, 1); // C+1, bậc dựng thêm
export const MATE_CARD = 90012;
export const SCROLL = 250501;
export const SWORD = 1;
export const COAT = 101;
export const GEM_ATTACK = 160000;
export const GEM_HP = 160400;
export const SHARD = 20020;
export const SHARD_PRODUCT = 2;
export const RECIPE = 150106;
export const FORGED = 9034;
export const BOOST_FLAT = 227016;
export const BOOST_RATE = 227017;
export const BOOST_OTHER = 227018; // tác dụng thuộc phần chưa có
export const FORM_CARD = 180033; // thẻ biến hình chỉ dùng được bằng thẻ
export const PET_CARD = 200000;
export const PET_SHARD = 21009;
export const GIFT = 259506;
export const TSU = 250200;
export const EVENT_COINS = [295203, 119766]; // tiền của sự kiện trước và của tuần mốc
export const VETERAN = 5040; // phải có MATE_NEXT trước, và không có trong bảng hàng nào
/** Bộ sáu món màu xanh dương, cấp 1. */
export const SET = [100103, 100113, 100123, 100133, 100143, 100153];

const TABLES = {
  config: [
    ...[1, 2, 3, 4, 5, 6].map((id) => ninja(id, { 流派: Math.floor((id - 1) / 2) })),
    ninja(MATE, { 名字: '&lt;b&gt;Đồng đội&lt;/b&gt;', 等级: 3, 外形: 500, 技能3: -900, 技能4: 0, 天赋: '4001' }),
    ninja(MATE_NEXT, { 名字: 'Đồng đội +1', 等级: 4, 外形: 500, 生命: 20000, 技能3: -900, 技能4: 0, 天赋: '4001' }),
    ninja(5030, { 外形: 999 }), // không có hình
    ninja(VETERAN, { 名字: 'Lão tướng', 等级: 7, 外形: 500, 技能3: -900, 技能4: 0, 天赋: '4001' }),
    ninja(ELITE_MATE, { 名字: 'Kabuto', 等级: 4, 外形: 500, 技能3: 0, 技能4: 0, 天赋: '4002' }),
    ...storyMonsters().map(monster),
    ...eliteRounds,
    ...[35, 45, 55, 65, 75].map((level, i) => monster(8000 + i).replace(/<等级>\d+/, `<等级>${level}`)), // quái ở hoang mạc
    ...[1, 2, 3, 4].map((i) => monster(200_000 + i)),
    ...[0, 10].flatMap((zone) => [1, 2, 3, 4, 5, 6, 7].map((i) => monster(210_000 + zone + i).replace(/<等级>\d+/, '<等级>50'))), // hai bậc khu cấm địa
    ...Array.from({ length: 7 }, (_, i) => monster(600_000 + i).replace(/<等级>\d+/, '<等级>30.5')),
    ...[[1, 'Shukaku'], [9011, 'Deidara'], [9012, 'Sasori']].flatMap(([bossid, name], k) => [30, 60, 90, 120].map((等级) => monster(60_000 + k * 1000 + 等级).replaceAll('怪物属性', '世界boss').replace(/<名字>[^<]*/, `<名字>${name} (boss)`).replace(/<等级>\d+/, `<bossid>${bossid}</bossid><等级>${等级}`))),
  ],
  skill: [
    skillFamily(1000),
    skillFamily(1010, { ...effect(1, 4, { buff伤害值: 2 }), ...effect(2, 5, { 持续回合: 3, buff伤害值: 0.5 }) }),
    skillFamily(1020, effect(1, 3, { buff编号: 10001, buff目标: 1, 持续回合: 1 })),
    skillFamily(1030, { 伤害系数: 0, ...effect(1, 1, { buff伤害值: 0.5 }) }),
    ...Array.from({ length: 10 }, (_, i) => xml('被动技能', { 技能编号: 900 + i, 名称: 'Bị động', icon: 1, tips: '', 触发概率: 10000, 动作编号: 51, 冷却CD回合: 2, 特殊功能: 2 })),
    ...[200_001, 200_101, 200_201, 200_301, 200_401, 200_501].flatMap((first) =>
      Array.from({ length: 9 }, (_, i) => xml('禁术', { 技能编号: first + i, 名称: `Cấm thuật ${first + i}`, icon: 1, tips: '', 冷却CD回合: 6, 特效编号: 10, ...(first < 200_200 ? { 附加效果1: 2, 命中概率1: 10000, buff伤害值1: 30 } : effect(1, 3, { buff编号: 10055, buff目标: 1, 持续回合: 1, buff伤害值: 0.1 })) }))),
    buff(10001, 10001), buff(10002, 10003), buff(10053, 10102), buff(10055, 1003), buff(10051, 10100), buff(20, 23), buff(80, 10101),
    buff(101, 1103), buff(30001, 10103), buff(34, 10002), buff(100028, 31, { 属性叠加: 1 }),
    boost(5065, { 类型: 7, 功能1: 45, 数值1: 1000, 功能2: 20010, 数值2: 0.5 }),
    boost(5066, { 类型: 8, 功能1: 3, 数值1: 0.5 }),
    boost(5067, { 类型: 9, 功能1: 29999, 数值1: 1015 }),
    ...Array.from({ length: 13 }, (_, i) => boost(3001 + i, { 名称: `Đấu trường: Bậc ${i + 1}`, 类型: 3000, 持续类型: 100, 功能1: 3, 数值1: 100 * (i + 1) })),
    boost(5074, { 类型: 10000, 名称: 'Akamaru', 功能1: 20002, 数值1: 10002 }),
    ...[[5070, MATE, 1], [5071, MATE, 100], [5072, VETERAN, 1], [5073, VETERAN, 100]].map(([id, look, 持续类型]) => boost(id, { 类型: 1, 持续类型, 功能1: 20001, 数值1: look, 功能2: 37, 数值2: 200 })),
    talent(305, 'Chống đỡ +300 mỗi khi kỹ năng kích hoạt, tối đa 500<br>Thuộc tính có hiệu lực cho tất cả đồng đội chiến đấu'),
    talent(2010, 'Phong ấn kỹ năng bị động của kẻ địch.'),
    talent(100102, '3 món: Máu +1,600'), talent(100103, '4 món: Chakra +20'), talent(100104, '5 món: Sát thương kỹ năng +160'), talent(100105, '6 món: Tấn công thiên phú +160'),
    talent(4002, 'Máu +50%', { fighter: `${MATE_NEXT}`, xueji: 2 }),
    talent(4001, '<br>Máu +10%<br>Chakra +25<br>Cho toàn đội: Chính xác +2000'),
  ],
  zhaomu: [
    recruit(MATE, { type: 1, level: 3, waste2: '-2|1000', love1: `${MATE_CARD}|2` }),
    recruit(MATE_NEXT, { require1: MATE, C: 1, waste1: '-22|10', waste2: '-6|100', love1: `${SCROLL}|1` }),
    recruit(5030, { type: 1 }),
    recruit(ELITE_MATE, { dup1: '2|1', level: 5, waste1: '-6|1000', waste2: '-2|10000' }),
    recruit(VETERAN, { type: 1, level: 5, C: 1, require1: MATE, love1: `90099|3` }),
    xml('levelup', { fighterid: MATE, level1: MATE_NEXT }),
  ],
  item: [
    card(MATE_CARD, MATE),
    card(90099, VETERAN),
    ...ELITES.map((e) => script(e.bonusItem)),
    ...[110001, ...EXPEDITIONS.flatMap((e) => [e.costItem, ...e.bonusItems, ...e.gifts])].filter((id, i, all) => all.indexOf(id) === i).map((id) => script(id)),
    card(TSU, 0),
    ...[[0, 0, 0], [1, 30, 0], [2, 60, 0], [3, 120, 0], [4, 960, 0], [5, 0, 1]].map(([i, 查克拉, 碎片]) => xml('晶石', { 编号: 120000 + i, 道具名: `Tinh thể ${i}`, Icon编号: i + 1, 出售类型: -2, 道具价格: 4250, 查克拉, 碎片, 可叠加上限: 1 })),
    script(GIFT, { 脚本名: 'libao', Tips: 'Gói gồm:&lt;br&gt;Bạc*28 888&lt;br&gt;Cuộn thăng cấp nhẫn giả hạng B x3&lt;br&gt;Vé đua thú*9&lt;br&gt;Thẻ 90099*2' }),
    script(290000 + MATE),
    xml('合成配方', { 编号: RECIPE, 道具名: 'Công thức', Icon编号: 1, 名字颜色: 6, 使用等级: 1, 出售类型: -2, 道具价格: 100, 可叠加上限: 999, 合成前道具: SWORD, 合成道具ID: FORGED, 材料1: TSU, 数量1: 20, 材料2: 0, 数量2: 0, 保留强化: 200, 保留品质: 300, 元宝合成: 5000 }),
    equip(FORGED, 0, { 装备品质: 6, 颜色: 6, 随机品质: '20' }),
    ...[[BOOST_FLAT, 5065], [BOOST_RATE, 5066], [BOOST_OTHER, 5067]].map(([编号, buff编号]) => xml('buff道具', { 编号, 道具名: `Bùa ${编号}`, Icon编号: 1, 名字颜色: 1, 使用等级: 1, 出售类型: -2, 道具价格: 10, buff编号, 可叠加上限: 999 })),
    xml('buff道具', { 编号: FORM_CARD, 道具名: 'Thẻ biến hình', Icon编号: 1, 名字颜色: 1, 使用等级: 1, 出售类型: -2, 道具价格: 10, buff编号: 5072, 可叠加上限: 999 }),
    xml('buff道具', { 编号: PET_CARD, 道具名: 'Thẻ triệu hồi', Icon编号: 1, 名字颜色: 1, 使用等级: 1, 出售类型: -2, 道具价格: 10, buff编号: 5074, 可叠加上限: 999 }),
    ...[295113, 259201, 259202, 259203, 119080, 119081, 119747, 119748, 119749, 119750, 119751, 295105, 295112, 119002, 119003, 269950, 250095, 119738, 250018, 295034, 295040, 250013, 250016, 250017, 260031, 260034, 269951, 250120, 1998, 259504, 250117].map((id) => script(id)),
    xml('藏宝图', { 编号: 230001, 道具名: 'Sách', Icon编号: 1, 出售类型: -2, 道具价格: 10, 可叠加上限: 1 }),
    xml('晶石', { 编号: 120001, 道具名: 'Tinh thể', Icon编号: 1, 出售类型: -2, 道具价格: 10, 可叠加上限: 1, 查克拉: 30, 碎片: 0 }),
    xml('图鉴卡', { 编号: 300000, 道具名: 'Thẻ hình', Icon编号: 1, 出售类型: -9, 道具价格: 5, 可叠加上限: 3, 怪物Appr: 1028, 属性1: 37, 数值1: 2 }),
    ...[295115, 295116, 295117, 295184, 295137, 295138, 295139, 295209, 301231].map((id) => script(id)),
    ...[...EVENT_COINS, 250055, 119789, 250019, 250090, 295147, 295128, 259050, 259060, 119737, 119736, 295146, 295148, 295149, 250013, 250120, 250121, 250122, 250200, 250701, 250702, SCROLL, 250502, 250503, 250504, 250506, 291011, 250040, 250041, 250042, 250101, 259002, 250095].map((id) => script(id)),
    script(259001),
    script(119004),
    script(250801, { 使用等级: 40 }),
    ...[0, 1, 2, 3, 4, 5].map((slot) => equip(slot * 100 + 1, slot, slot ? {} : { 产出副本ID: '132|149' })),
    ...[0, 1, 2, 3, 4, 5].map((slot) => equip(slot * 100 + 2, slot, { 使用等级: 20 })),
    ...SET.map((id, slot) => equip(id, slot, { 颜色: 3, 装备品质: 3, 套装编号: 100103 })),
    ...[2, 4, 5].map((tier) => equip(100100 + tier, 0, { 颜色: tier, 装备品质: tier })),
    gem(GEM_ATTACK, 1, 1, 45), gem(GEM_ATTACK + 1, 1, 2, 45), gem(GEM_HP, 5, 1, 3), gem(161700, 15, 1, 1111),
    xml('碎片', { 编号: PET_SHARD, 名字颜色: 1, 道具名: 'Tinh linh', Icon编号: 30002, 出售类型: -2, 道具价格: 10, 合成装备ID: 295034, 可叠加上限: 5 }),
    xml('碎片', { 编号: SHARD, 名字颜色: 1, 道具名: 'Mảnh', Icon编号: 30002, 出售类型: -2, 道具价格: 10, 合成装备ID: SHARD_PRODUCT, 可叠加上限: 4 }),
  ],
  synthetic: [xml('装备合成', { base: SWORD, level1: SWORD, level2: 100102, level3: SET[0], level4: 100104, level5: 100105, end: 100105 })],
  vip: [vipPerk(0, [10, 500, 1000, 2000]), vipPerk(45, [80, 80, 80, 80, 100]), vipPerk(25, [4, 5]), vipPerk(2, [0, 500]), vipPerk(4, [1, 1]), vipPerk(5, [1, 2, 4]), vipPerk(6, [2, 4]), vipPerk(31, [0, 0, 0, 0, 1]), vipPerk(18, [1, 3]), vipPerk(7, [5]), vipPerk(40, [1]), vipPerk(41, [1]), vipPerk(42, [0, 0, 0, 1]), vipPerk(43, [0, 0, 0, 1]), vipPerk(20, [1]), vipPerk(19, [0, 1]), vipPerk(36, [0, 1]), vipPerk(32, [3])],
  apprnew: [
    ...[['levelB', 1], ['levelSS', 5]].map(([name, needlevel], i) => xml('catalog', { index: i + 1, name, needlevel })),
    ...[10, 41, 100].map((exp, i) => xml('exp', { level: i + 1, exp, att1: 3, num1: i * 1000, att2: 7, num2: i * 100, att3: 9, num3: 0, att4: 11, num4: 0, att5: 13, num5: 0 })),
    xml('levelB', { index: 1, needlevel: 2, appr: 5002, name: 'Konohamaru', cost: 1000, itemid: 180006, buffid: 5070, upgrade: 5071, upprize: 50, freetimes: -1 }),
    xml('levelSS', { index: 1, needlevel: 1, appr: 5033, name: 'Itachi', cost: -1, itemid: FORM_CARD, buffid: 5072, upgrade: 5073, upprize: 60, freetimes: 100 }),
  ],
  huoyuedu: [[1, 1, 1, 10, 10], [2, 3, 200, 20, 20], [3, 2, 1, 1, 10], [4, 5, 1, 1, 100], [5, 12, 1, 5, 10], [6, 13, 2, 10, 30], [7, 17, 1, 5, 20], [8, 10, 1, 10, 60], [9, 11, 1, 3, 24]]
    .map(([type, evt, param, tscore, maxscore]) => xml('huoyuedu', { index: type, type, evt, param, name: 'Việc', levelmin: 0, levelmax: 999, tscore, maxscore })),
  losttower: [1, 2, 3].map((layer) => xml('Sheet1', { layer, scene: 1001, monsterid1: 200_000 + layer, monsterid2: layer === 1 ? 200_004 : 0, prize1: GEM_ATTACK, number1: 2, rate1: 100, prize2: -4, number2: 50, rate2: 100, prize3: -1, number3: 10000, rate3: 100 })),
  netpet: [1001, 1002, 1003, 1004, 1005, 20001, 20002, 20003, 20004, 20005].flatMap((index) => [1, 2, 3].map((level) => xml('pet', {
    index, appr: index > 20000 ? 50000 : 10002, name: 'Thú', tex: 1, level, quality: index > 20000 ? 5 : 2, exp: level === 3 ? 0 : 15 * level, skill: 0, trainnum: 1, giftskill: 0,
    att1: 3, num1: 1000 * level, att2: 1101, num2: 5, selltype: -2, sellnum: 700, needlevel: 50, Tips: '', petskill1: 1001,
  }))),
  petskill: [xml('Sheet1', { skillID: 1001, pet: 'x', icon: 1, skillname: 'Phản kích', tips: '', att: 3, num: 18 })],
  // Huyết kế: mỗi cấp 1000 bí kỹ và một triệu kinh nghiệm trong bảng, từ cấp nhân vật 70.
  xuejijiexian: [
    ...Array.from({ length: 13 }, (_, level) => xml('升级表', { level, 角色等级: level > 10 ? 120 : 70, 经验: 1_000_000 * level, 奥义: 1000 * level })),
    ...[1, 3, 5].map((need, i) => xml('主技能', { 等级: i + 1, 名字: 'Kiên cường', 技能描述: 'Máu', 附加生命值: 1000 * (i + 1), 血继限界等级: need })),
    ...['0.1', '0.1', '0.1', '7', '100|0|0', '500', '500', '0.04'].flatMap((value, i) => [1, 2].map((level) =>
      xml('副技能', { 技能类型: i + 1, 技能名字: 'Phụ', 技能等级: level, 主技能等级: level, 数值参数: value, 技能描述: 'tối đa 3 lần mỗi trận' }))),
  ],
  jiban: [[1, [MATE]], [2, [MATE, ELITE_MATE]]].map(([ID, ids]) => xml('Sheet1', { ID, 羁绊名称: `Nhóm ${ID}`, ...Object.fromEntries(ids.map((id, i) => [`id${i + 1}`, id])), att1: 3, num1: 5000, att2: 1101, num2: 9 })),
  hyzl: [[3, 1, 5, 250017, [1, 2], [2, 3]], [12, 1, 3, -1, [1, 500]], [57, 1, 4, -2, [1, 10]], [11, 1, 5, -18, [400, 7]]].map(([ID, param, recommend, itemID, ...steps]) => xml('hyzl', {
    index: ID, ID, param, name: 'Việc', Directions: '', recommend, Icon: 1, Uiindex: 1, levelmin: 0, levelmax: 999, itemID, ...Object.fromEntries(steps.flatMap(([no, amount], i) => [[`No${i + 1}`, no], [`Num${i + 1}`, amount]])), family: 1,
  })),
  dingshihuodong: [['Hoang mạc Lục Đạo', '09:00', '09:30', 18], ['Hoang mạc Lục Đạo', '18:00', '18:30', 18], ['Akatsuki: Deidara, Sasori', '14:00', '14:30', 730], ['Đại chiến Làng Lá', '21:00', '21:30', 0]]
    .map(([name, stime, etime, mapid], i) => xml('Sheet1', { index: i + 1, name, icon: 1, stime, etime, uiwords: '', tips: '', Uiindex: 0, levelmin: 1, levelmax: 999, mapid })),
  notice: [[104, 'Hoang mạc mở sau 10 phút'], [105, 'Hoang mạc mở sau 5 phút'], [106, 'Hoang mạc mở'], [112, 'Hoang mạc đóng'], [103, 'Boss bị "|param1|" hạ'], [120, '[param1] đạt cấp |. param2 |!'], [300, 'Thành tựu [| param2 | - | param3 |]'], [601, '|param1| nhận được đồng đội S [|param2|]'], [700, 'Trận Konoha bắt đầu'], [702, '|param1| đạt | param2 | chuỗi']]
    .map(([index, notice]) => xml('announcement', { index, type: 5, notice })),
  duobeijiangli: [[1, 250], [2, 125], [3, 200], [4, 200], [5, 200], [6, 200], [7, 200], [9, 300], [10, 300]]
    .map(([index, rate]) => xml('Sheet1', { index, name: 'Việc', icon: 1, uiwords: `Tỷ lệ thưởng: ${rate}%`, tips: 'Thưởng thêm', Uiindex: 0 })),
  mystical: [
    { id: 1, difficulties: [[[1, 600_000], [2, 600_001]]] },
    { id: 2, difficulties: [[[12, 600_002], [13, 600_003]], [[24, 600_004, 600_005]]] },
    { id: 3, openlevel: 50, difficulties: [[[36, 600_006]]] },
  ].map(({ id, openlevel = 0, difficulties }) => `<chapter id="${id}" name="Chương ${id}" desc="Lời dẫn">${difficulties.map((sections, d) => `<difficulty difficulty="${d}">${sections
    .map(([no, ...foes], i) => `<section id="${no}" name="Màn ${no}" count="0" openlevel="${i ? 0 : openlevel}" opentask="0" appr="1091" background="7" fightMode="0">${foes.map((f) => `<monster id="${f}" />`).join('')}</section>`).join('')}</difficulty>`).join('')}</chapter>`),
  npcsell: [
    // Hai sự kiện, tiền của cái trước đổi được sang cái sau. EVENT_COINS[1] là sự kiện của tuần mốc.
    ...[['121', EVENT_COINS[1], EVENT_COINS[0]], ['122', EVENT_COINS[0], EVENT_COINS[1]]].flatMap(([code, before, coin]) => [
      ...[[coin, 15_000, 1, before], [BOOST_FLAT, 10, 10_000, coin], [SCROLL, 5, 20, coin], [250_502, 100, 2000, -12], [295_147, 30, 36, coin]].map((r, i) => eventSale(`guoqing${code}`, i + 1, ...r)),
      ...[4, 6, 9].flatMap((tier) => [[coin, tier * 1000, 1, before], [1998, 1_000_000, 10_000, -2], [SCROLL, tier, 20, coin]].map((r, i) => eventSale(`VIP${tier}shop${code}`, i + 1, ...r))),
    ]),
    sale('Gemstone', GEM_ATTACK, 15, -3), sale('Gemstone', 161700, 15, -3), sale('fcard', MATE_CARD, 40, -22), sale('Equiplevel60', 9999, 5, -6), sale('SSScard', MATE_NEXT, 1, -6), sale('faction', 259_050, 100, -16), sale('faction', GEM_ATTACK, 20, -16), sale('changeshop', FORM_CARD, 10, 269_950), sale('EquipVIP50', RECIPE, 30, TSU)],
};
export const COMPRESS_XML = Object.entries(TABLES).map(([name, rows]) => `<config>${rows.join('')}</config>${name}\r\n`).join('@');

/** Bộ file game giả, đúng định dạng nhưng không chứa nội dung của game thật. */
export async function writeGameFiles(gameFilesDir) {
  const resourceDir = path.join(gameFilesDir, 'cdn_rus/Resource');
  await mkdir(path.join(resourceDir, 'ui/newshare'), { recursive: true });
  await writeFile(path.join(resourceDir, 'ui/newshare/CompressXML.swf'), deflateSync(COMPRESS_XML));

  for (const appr of [1, 2, 3, 4, 5, 6, 500, 1028, 50_000]) { // 50000 là linh thú loài 20; loài 1 thì không có hình
    const dir = path.join(resourceDir, 'creature', String(appr));
    await mkdir(dir, { recursive: true });
    for (const file of ['fight.swf', 'd04.swf', 'd51.swf']) await writeFile(path.join(dir, file), '');
  }

  // Mọi bản đồ giả đều 24x10 ảnh = 96x40 ô, đi được hết trừ cột 0.
  const cells = Buffer.alloc(4 + 95 * 40 * 5);
  cells.writeInt32LE(95 * 40, 0);
  let o = 4;
  for (let x = 1; x < 96; x += 1) {
    for (let y = 0; y < 40; y += 1, o += 5) {
      cells.writeUInt16LE(x, o);
      cells.writeUInt16LE(y, o + 2);
    }
  }
  for (const res of new Set([...Object.values(PLACES), ...Object.values(BOSS_PLACES), ...Object.values(EXPEDITION_PLACES), ...STAGES.values()].map((p) => p.res))) {
    const dir = path.join(resourceDir, 'map', String(res));
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${res}.swf`), cells);
    await writeFile(path.join(dir, '0_0.jpg'), '');
    await writeFile(path.join(dir, '9_23.jpg'), '');
  }
  return resourceDir;
}
