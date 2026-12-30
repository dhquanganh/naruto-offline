import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { constants, deflateRaw, deflateRawSync, inflate } from 'node:zlib';
import { EVENT_RATE } from './data/escort.js';
import { LADDER_END, RANKS, TOP_RANK, colored, isNewStep } from './data/ladder.js';
import { TABLES_FILE, fieldsOf, recordsOf, splitTables } from './data/tables.js';
import { DRAIN_NOTE, traitDrains } from './battle/drains.js';
import { suitTrait, traitsOf } from './battle/traits.js';
import { talentsOf } from './equipment.js';
import { lordOf } from './guild/zone-lords.js';
import { SCROLLS } from './loot.js';

/*
 * Client lấy tên, chỉ số, điều kiện thăng cấp của từng bậc nhẫn giả trong CompressXML.swf chứ không hỏi server, nên các bậc dựng thêm
 * (data/ladder.js) phải nằm trong file đó. Nhưng client dò bảng này theo kiểu bình phương: nhồi đủ hơn chín nghìn bậc thì lúc vào game sẽ treo.
 * Vì vậy mỗi người chơi nhận một bản riêng, chỉ có những bậc mà họ sắp dùng tới. Đi hết số bậc đó thì game tải lại để nạp tiếp.
 */
const NINJA = '主角-忍术';
const ROWS = 1600; // số dòng điều kiện của bảng gốc: giữ nguyên thì vào game không chậm hơn trước
const NEXT_FOR_STRANGERS = 6; // người chưa chiêu mộ: chỉ cần vài bậc đầu
const LINEUP_SHARE = 3; // người trong đội hình được nạp sẵn nhiều bậc gấp mấy lần người khác
const KICK_NOTICE = 13; // câu hiện ra khi server cho thoát, xem GameServer.kick
const RELOAD_TEXT = 'Game cần tải lại, bấm nút bên dưới để vào ngay.<br>(Tài khoản vừa vào ở nơi khác, hoặc vừa thăng cấp nhẫn giả và cần nạp thêm bậc mới.)';

/** Client tách file thành từng bảng bằng dấu @, nên trong chữ không được có dấu đó. */
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('@', '&#64;');
const record = (tag, fields) => `<${tag}>${Object.entries(fields).map(([key, value]) => `<${key}>${escape(value)}</${key}>`).join('')}</${tag}>`;

const closing = (xml) => xml.lastIndexOf('</');
const append = (xml, rows) => xml.slice(0, closing(xml)) + rows + xml.slice(closing(xml));

// ---- Ghép file nén: phần chung nén một lần, phần riêng của từng người nén sau rồi nối vào ----

const ADLER = 65_521;
function adler32(buffer) {
  let [a, b] = [1, 0];
  for (let i = 0; i < buffer.length;) {
    for (const end = Math.min(i + 3800, buffer.length); i < end; i += 1) {
      a += buffer[i];
      b += a;
    }
    a %= ADLER;
    b %= ADLER;
  }
  return { a, b, size: buffer.length };
}
/** Mã kiểm của hai đoạn nối nhau. */
const joinSums = (one, two) => ({
  a: (one.a + two.a + ADLER - 1) % ADLER,
  b: (one.b + two.b + ((two.size % ADLER) * (one.a + ADLER - 1)) % ADLER) % ADLER,
  size: one.size + two.size,
});
const ZLIB_HEADER = Buffer.from([0x78, 0x9c]);

function pack(shared, own) {
  const { a, b } = joinSums(shared.sum, adler32(own));
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(b * 65_536 + a);
  return Buffer.concat([ZLIB_HEADER, shared.packed, deflateRawSync(own), sum]);
}

// ---- Từng dòng ----

/** Hai dòng đầu của lời giới thiệu ghi nâng được tới đâu, không còn đúng nữa. */
const LIMIT_LINE = /n[âa]ng cấp|th[ăâa]ng cấp|tăng cấp|upgrade|advance/i;
function aboutOf(text = '') {
  const lines = text.split('<br>');
  while (lines.length > 1 && LIMIT_LINE.test(lines[0]) && lines[0].includes('<font')) lines.shift();
  return [colored(`Có thể nâng cấp đến: ${LADDER_END}`, TOP_RANK), ...lines].join('<br>');
}

/** source: các cột của bậc có sẵn mà bậc này dựa vào. */
const ninjaRow = (ninja, source) => record(NINJA, {
  ...source, 武将编号: ninja.id, 名字: ninja.name, 等级: ninja.rank, 生命: ninja.hp, 查克拉: ninja.chakra, 速度: ninja.speed,
  体术: ninja.rates.body, 忍术: ninja.rates.ninjutsu, 幻术: ninja.rates.genjutsu, 特技: ninja.rates.special,
  暴击: ninja.crit, 韧性: ninja.toughness, 命中: ninja.hit, 闪避: ninja.dodge, 格挡: ninja.block, 破击: ninja.pierce, 必杀: ninja.lethal,
  武将介绍: aboutOf(source.武将介绍),
});

const pair = (one, sign = '') => (one ? `${sign}${one[0]}|${one[1]}` : 0);
/** source: dòng có sẵn của chính bậc này; type: kiểu của bậc có sẵn gần nhất, để client xếp người đó vào cùng chỗ như trước. */
function recruitRow(row, name, source, type) {
  const base = { ...source, index: row.id, rolename: name, require1: row.requires[0] ?? 0, require2: row.requires[1] ?? 0 };
  if (source) return record('zhaomu', base);
  const waste = row.costs.map((c) => [c.type, c.amount]);
  const love = row.items.map((i) => [i.id, i.count]);
  return record('zhaomu', {
    ...base, type, C: row.owned[3], B: row.owned[4], A: row.owned[5], S: row.owned[6], dup1: 0, level: row.level,
    ...Object.fromEntries([0, 1, 2].map((i) => [`waste${i + 1}`, pair(waste[i], '-')])), ...Object.fromEntries([0, 1, 2, 3].map((i) => [`love${i + 1}`, pair(love[i])])),
  });
}

/** Lời hướng dẫn của bảng Tsunade không nói đoán lớn nhỏ là so với cái gì. */
const DICE_HELP = 2250;
const DICE_RULES = 'Nhìn ba viên xúc xắc của bạn rồi đoán: Lớn là điểm của bạn hơn Tsunade, Nhỏ là kém Tsunade. Bằng điểm vẫn tính là đoán đúng.<br>';
const withDiceRules = (notice) => notice.replace(new RegExp(`(<index>${DICE_HELP}</index>\\s*<notice>)`), (head) => head + escape(DICE_RULES));

/** Bảng nhân thưởng dịp lễ ghi tầm bảo 200%. */
const TREASURE_ROW = 6;
const withTreasureRate = (xml) => xml.replace(new RegExp(`<Sheet1>\\s*<index>${TREASURE_ROW}</index>[\\s\\S]*?</Sheet1>`), (row) => row.replaceAll('200%', `${EVENT_RATE * 100}%`));

/** Nút đồng ý của mọi hộp xác nhận bị dịch nhầm thành "Chakra". */
const OK_LABEL = 32_000;
const withOkLabel = (notice) => notice.replace(new RegExp(`(<index>${OK_LABEL}</index>\\s*<notice>)[^<]*(</notice>)`), '$1Đồng ý$2');

/** Hai nút trên bảng của người chơi khác (xem thông tin, nhắn tin riêng) bị dịch nhầm thành "Loại" và "Lực chiến". */
const PLAYER_BUTTONS = { 32_028: 'Thông tin', 32_029: 'Nhắn tin' };
const withPlayerButtons = (notice) => Object.entries(PLAYER_BUTTONS).reduce((text, [index, label]) => text.replace(new RegExp(`(<UiTips>\\s*<index>${index}</index>\\s*<notice>)[^<]*`), `$1${label}`), notice);

/** Tên vài chỉ số bị dịch lẫn: 45 và 47 là công, thủ của cả ba hệ mà ghi là "đặc biệt", 43 là kỹ năng mà ghi trùng với nhẫn thuật. */
const STAT_LABELS = { 43: 'Kỹ năng', 45: 'Công', 47: 'Thủ' };
const withStatLabels = (notice) => Object.entries(STAT_LABELS).reduce((text, [index, label]) => text.replace(new RegExp(`(<attribute>\\s*<index>${index}</index>(?:(?!</attribute>)[\\s\\S])*?<notice>)[^<]*(</notice>)`), `$1${escape(`<font face="Tahoma" color="#00FF00">${label}</font>+`)}$2`), notice);

/** Nút chọn hạng trong Sách nhẫn giả của Trại chiêu mộ: tiếng Việt viết chữ Hạng trước. */
const RANK_NOTICE = 32_120;
const withRankLabel = (notice) => notice.replace(new RegExp(`(<UiTips>\\s*<index>${RANK_NOTICE}</index>(?:(?!</UiTips>)[\\s\\S])*?<notice>)[^<]*`), '$1Hạng |param1|');

/** Lò ghép trang bị: bảng hướng dẫn thiếu nửa sau, câu báo lệch cấp dịch ngược nghĩa, còn câu báo đồ đời cũ thì không có. Luật ở fusion.js. */
const FUSION_HELP = [
  '<font face="Tahoma" color="#00FF00">Quy tắc hợp thành</font>', '1. Năm trang bị cùng phẩm chất, lệch nhau không quá 20 cấp, đã tháo hết ngọc.',
  '2. Món ở ô giữa được nâng lên một phẩm. Phẩm vàng là cao nhất.', '3. Số bạc đã cường hóa được hoàn lại đủ.',
  '4. Hụt thì mất bạc và bốn món xung quanh, món ở giữa còn nguyên.', '5. Từ VIP 4 không bao giờ hụt.',
].join('<br>');
const FUSION_WARNINGS = { 36_485: 'Trang bị lệch nhau quá 20 cấp<br>không hợp thành được' };
const OLD_GEAR = record('warning', { index: 6487, icon: 5, notice: '<font face="Tahoma" color="#FF3030">Trang bị này không hợp thành được</font>' });
const withFusionTexts = (notice) => append(Object.entries(FUSION_WARNINGS).reduce(
  (text, [index, words]) => text.replace(new RegExp(`(<warning>\\s*<index>${index}</index>(?:(?!</warning>)[\\s\\S])*?<notice>)[^<]*`), `$1${escape(`<font face="Tahoma" color="#FF3030">${words}</font>`)}`),
  notice.replace(/(<UiTips>\s*<index>32197<\/index>\s*<notice>)[^<]*/, `$1${escape(FUSION_HELP)}`),
), OLD_GEAR);

/**
 * Vài câu mô tả thiên phú bị dịch lẫn tên chỉ số hoặc tối nghĩa. Luật trong trận theo mã chức năng của game (battle/traits.js) nên chữ phải khớp với luật.
 * [mã thiên phú, các dòng buff hiện trong trận, chữ cũ (null là thay cả câu), chữ mới].
 */
const TALENT_TEXTS = [
  [1111, [], null, 'Cuối mỗi lượt của mình, một kỹ năng ngẫu nhiên đang hồi chiêu được dùng lại ngay. Có tác dụng suốt thời gian còn đứng trên sân.'],
  [1201, [], 'Kháng tính', 'Dẻo dai'], [2060, [1004, 1010, 1011, 22], 'Chống đỡ', 'Dẻo dai'], [null, [100_022], 'kháng tính', 'dẻo dai'],
  [2018, [3018], 'kháng của', 'dẻo dai của'], [2027, [3027], 'Kháng của', 'Dẻo dai của'], [2020, [3020], 'Kháng > Tấn công của', 'Chống đỡ > Phá kích của'],
  [2005, [3005], null, 'Khi sắp trúng một đòn chí mạng, tiêu hết chakra để đỡ đòn đó và không mất HP. Cần ít nhất 50 chakra, tối đa hai lần mỗi trận.'],
  [2029, [3029], null, 'Khi đối thủ dùng kỹ năng, cứ 30 chakra tiêu hao thì mất 1% HP.'],
  [9034, [9034], 'máu -2%', 'máu -3% (có tác dụng ở mọi trận)'],
  [2073, [3069], 'Không ảnh hưởng đến tốc độ.', escape('Không ảnh hưởng đến tốc độ.<br><font color="#FFFF00">Mỗi hiệp trôi qua, toàn bộ công của toàn đội +1%, cộng dồn không giới hạn.</font><br>Gục thì mất hết cộng dồn, người vào thay tính lại từ đầu.')],
  [null, [100_048], null, '<font color="#00FF00">Đã trụ trên sân: toàn bộ công +|attribute|%</font><br>Mỗi hiệp trôi qua tăng thêm. Gục thì mất hết.'],
];
/** Dòng cộng dồn công của cả ba hệ cũng bị ghi là "Tấn Công Kỹ Năng". */
const withStackName = (xml) => xml.replace(/(<编号>100048<\/编号>\s*<名称>)[^<]*/, '$1Cộng dồn tăng Công');
function withTalentTexts(xml) {
  // Tìm bằng indexOf: bảng này dài hơn năm triệu chữ, biểu thức chính quy phải thử lại ở từng dòng.
  const change = (text, tag, key, id, from, to) => {
    const mark = `<${key}>${id}</${key}>`;
    let at = text.indexOf(mark);
    while (at >= 0 && !text.slice(Math.max(0, at - 40), at).trimEnd().endsWith(`<${tag}>`)) at = text.indexOf(mark, at + 1);
    const start = at < 0 ? -1 : text.indexOf('<tips>', at) + '<tips>'.length;
    if (start < '<tips>'.length || start > text.indexOf(`</${tag}>`, at)) return text;
    const end = text.indexOf('<', start);
    return text.slice(0, start) + (from ? text.slice(start, end).replace(from, to) : escape(to)) + text.slice(end);
  };
  return TALENT_TEXTS.reduce((text, [talent, rows, from, to]) => rows.reduce((t, row) => change(t, 'Buff', '编号', row, from, to), talent ? change(text, 'talent', 'index', talent, from, to) : text), xml);
}

/** Mô tả của cuộn thăng cấp: thêm chỗ gộp nhiều và tách, xem smith.js. */
const SMITH_NOTE = '<br><font face="Tahoma" color="#666666">Gặp Thợ rèn ở Làng Lá để gộp nhiều cuộn một lúc, hoặc tách thành cuộn hạng dưới.</font>';
const withSmithNotes = (xml) => SCROLLS.reduce((text, { id }) => text.replace(new RegExp(`(<编号>${id}</编号>(?:(?!<编号>)[\\s\\S])*?<Tips>[^<]*)`), (head) => head + escape(SMITH_NOTE)), xml);

/** Thêm câu "chỉ có tác dụng trong PvP" vào mô tả của mọi thứ rút phần trăm máu: chiêu, thiên phú, đồ đỏ. Xem battle/drains.js. */
const withDrainNote = (xml, key, tips, drains) => xml.replace(new RegExp(`(<${key}>(\\d+)</${key}>(?:(?!<${key}>)[\\s\\S])*?<${tips}>)([^<]*)`, 'g'), (row, head, id, text) => (drains(Number(id)) ? head + text + escape(DRAIN_NOTE) : row));
const withSkillDrainNotes = (xml, { skills, talents }) =>
  withDrainNote(withDrainNote(xml, '技能编号', 'tips', (id) => skills.get(id)?.drains), 'index', 'tips', (id) => talents.has(id) && traitDrains(traitsOf([id], talents)));
const withGearDrainNotes = (xml, { items, talents }) =>
  withDrainNote(xml, '编号', 'Tips', (id) => talentsOf(items.get(id)?.suit).some((suit) => talents.has(suit) && traitDrains({ self: suitTrait(talents.get(suit)).traits })));

/** Bảng khu cấm địa của bang hội hiện hình của trùm, xem guild/zone-lords.js. */
const withLords = (xml, game) => xml.replace(/(<restricted id="(\d+)" appr=")\d+/g, (row, head, id) => {
  const lord = Number(id) <= game.data.zones && lordOf(game, Number(id));
  return lord ? head + lord.record.appr : row;
});

/** Ghi mã icon mới cho những món được đổi hình, xem item-pictures.js. icons: Map mã món -> mã icon. */
const withIcons = (xml, icons) => (icons.size ? xml.replace(/(<编号>(\d+)<\/编号>(?:(?!<编号>)[\s\S])*?<Icon编号>)[^<]*/g, (row, head, id) => (icons.has(Number(id)) ? `${head}${icons.get(Number(id))}` : row)) : xml);

// ---- Buff tự tạo ở trang quản lý, xem custom-buffs.js ----

const buffRow = (boost, note) => record('非战斗buff', {
  编号: boost.id, 名称: boost.name, Tips: note, Icon: boost.icon, Icon显示位置: boost.location, 特效编号: 0, 类型: boost.kind, 等级: boost.level,
  ...Object.fromEntries(boost.effects.flatMap((e, i) => [[`功能${i + 1}`, e.type], [`数值${i + 1}`, e.value]])),
  持续类型: boost.timing, 持续时间: boost.seconds, 清除方式: boost.clearing, 是否可以双击取消: 1, 是否下线计时: 0, 生效场景: 0, 加成对象: boost.scope,
});
const itemRow = (item) => record('buff道具', {
  编号: item.id, 道具名: item.name, Icon编号: item.icon, 名字颜色: item.color, Tips: item.tips, 使用等级: item.useLevel, 出售类型: item.sellType, 道具价格: item.price,
  特效编号: 10, buff编号: item.boost, 产出副本ID: 0, 可叠加上限: item.maxStack,
});

export class Dictionary {
  #base = null;

  /** game: GameServer. File chỉ được đọc khi có người vào game lần đầu. */
  constructor(game, resourceDir) {
    this.game = game;
    this.file = path.join(resourceDir, TABLES_FILE);
  }

  /** Những bậc mà một người chơi cần. owned: mã các đồng đội; lineup: đội hình. */
  stepsFor(owned, lineup = []) {
    const { recruitable } = this.game;
    const { familyOf, stepsFrom } = recruitable;
    const mine = new Set([...owned].map(familyOf));
    const strangers = recruitable.list.filter((id) => !mine.has(id)).flatMap((id) => stepsFrom(id).slice(0, NEXT_FOR_STRANGERS + 1));
    const shares = [...owned].map((id) => [id, lineup.includes(id) ? LINEUP_SHARE : 1]);
    const each = Math.floor((ROWS - strangers.length) / Math.max(1, shares.reduce((sum, [, share]) => sum + share, 0)));
    return new Set([...strangers, ...shares.flatMap(([id, share]) => stepsFrom(id).slice(0, Math.max(2, each * share)))]);
  }

  /** Phần giống nhau của mọi người: các bảng khác, và nhẫn giả có sẵn trong bảng gốc. */
  async #load() {
    const { ninjas } = this.game.data;
    const tables = splitTables((await promisify(inflate)(await readFile(this.file))).toString('utf8'));
    const config = tables.get('config');
    const zhaomu = tables.get('zhaomu');
    const sources = new Map(recordsOf(config, NINJA).map((body) => fieldsOf(body)).map((f) => [Number(f.武将编号), f]));
    const conditions = new Map(recordsOf(zhaomu, 'zhaomu').map((body) => fieldsOf(body)).map((f) => [Number(f.index), f]));
    const known = [...sources].map(([id, source]) => (RANKS[ninjas.get(id)?.rank] ? ninjaRow(ninjas.get(id), source) : record(NINJA, source)));
    const others = config.replace(new RegExp(`<${NINJA}>[\\s\\S]*?</${NINJA}>\\s*`, 'g'), '');
    tables.delete('config');
    tables.delete('zhaomu');
    // Bài dạy xếp Ebisu vào đội gắn với một nhiệm vụ của server gốc, bỏ đi thì client mới chịu diễn.
    if (tables.has('xinshou')) tables.set('xinshou', tables.get('xinshou').replace('task="4022"', ''));
    if (tables.has('notice')) tables.set('notice', [this.#withReloadText, withDiceRules, withStatLabels, withRankLabel, withPlayerButtons, withOkLabel, withFusionTexts, this.#withEventNumbers].reduce((text, patch) => patch(text), tables.get('notice')));
    if (tables.has('duobeijiangli')) tables.set('duobeijiangli', withTreasureRate(tables.get('duobeijiangli')));
    if (tables.has('restricted')) tables.set('restricted', withLords(tables.get('restricted'), this.game));
    const { buffs } = this.game;
    if (tables.has('skill')) tables.set('skill', append(withSkillDrainNotes(withStackName(withTalentTexts(tables.get('skill'))), this.game.data), buffs.all.map((b) => buffRow(buffs.boostOf(b), buffs.noteOf(b))).join('')));
    if (tables.has('item')) tables.set('item', append(withIcons(withGearDrainNotes(withSmithNotes(tables.get('item')), this.game.data), this.game.pictures.icons), buffs.all.map((b) => itemRow(buffs.itemOf(b))).join('')));
    const text = [...tables].map(([name, xml]) => `${xml}${name}@`).join('') + others.slice(0, closing(others)) + known.join('');
    const buffer = Buffer.from(text);
    return {
      packed: await promisify(deflateRaw)(buffer, { finishFlush: constants.Z_FULL_FLUSH }), sum: adler32(buffer), sources, conditions,
      configEnd: others.slice(closing(others)),
      extras: recordsOf(zhaomu, 'toui').map((body) => `<toui>${body}</toui>`).join(''),
    };
  }

  /** Giá và số lượt của sự kiện được ghi thẳng trong lời hướng dẫn, sửa ở trang quản lý thì lời cũng phải đổi theo. */
  #withEventNumbers = (notice) => this.game.settings.phrases().reduce((text, [from, to]) => text.replace(from, to), notice);
  /** Dựng sẵn phần chung, để người đầu tiên vào game không phải đợi. Hỏng thì lần cần tới sẽ thử lại và báo lỗi ở đó. */
  warmUp() { (this.#base ??= this.#load()).catch(() => { this.#base = null; }); }
  /** Người vào game sau lúc này nhận bảng chữ mới. */
  refresh() { this.#base = null; }

  #withReloadText = (notice) => notice.replace(
    new RegExp(`(<information>\\s*<index>${KICK_NOTICE}</index>[\\s\\S]*?<notice>)[^<]*(</notice>)`),
    (_, before, after) => `${before}${escape(`<font size="12" face="Tahoma">${RELOAD_TEXT}</font>`)}${after}`,
  );

  /** File CompressXML.swf cho người chỉ cần những bậc này. */
  async fileFor(steps) {
    this.#base ??= this.#load();
    const base = await this.#base;
    const { data, recruitable } = this.game;
    const extra = [...steps].filter(isNewStep).map((id) => ninjaRow(data.ninjas.get(id), base.sources.get(data.ninjas.get(id).like)));
    // Bậc đang có ghi "cần bậc liền dưới", mà bậc dưới thì không nạp: để nguyên thì client lỗi khi mở bảng.
    const known = (id) => steps.has(id) || !isNewStep(id);
    const rows = [...steps].map((id) => data.recruits.get(id)).map((row) => ({ ...row, requires: row.requires.filter(known) })).map((row) => recruitRow(row, data.ninjas.get(row.id).name, base.conditions.get(row.id), base.conditions.get(data.ninjas.get(row.id).like)?.type ?? 1));
    // Client tra "đã có người này ở bậc đủ cao chưa" theo thứ tự trong bảng này, nên cần mọi bậc mà nó biết.
    const ladders = recruitable.list.map((root) => {
      const later = recruitable.stepsFrom(root).slice(1).filter(known);
      return record('levelup', { fighterid: root, ...Object.fromEntries(later.map((id, i) => [`level${i + 1}`, id])) });
    });
    return pack(base, Buffer.from(`${extra.join('')}${base.configEnd}config@<config>${ladders.join('')}${base.extras}${rows.join('')}</config>zhaomu@`));
  }
}
