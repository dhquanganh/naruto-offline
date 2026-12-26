import { CAMP_ITEM, campDefaults } from '../data/camp.js';
import * as fun from '../data/fun.js';
import { GUILD, ZONES_PER_LEVEL, ZONE_AREAS, areaOf, lordsOf } from '../data/guilds.js';
import { zoneLords } from '../guild/zone-lords.js';
import { statLine } from './boss.js';
import { DAILY_CHARGE, FIRST_CHARGE, OPENING, PEAK_IDS, PEAK_NAMES, PEAK_PRIZES, RACES, RACE_RIVALS, SPENDING, WEEKLY_CHARGE } from '../data/incomes.js';
import { LEAF_WAR_PRIZES } from '../data/leaf-war.js';
import { BET_STAGES, FINISHES, TOURNAMENT } from '../data/tournament.js';
import { fighterOf } from '../fighters.js';
import { MAX_LEVEL } from '../formulas.js';
import { holidayAt } from '../holiday.js';
import { weekNo } from '../calendar.js';
import { strongestOf } from '../roster.js';
import { MOST_THINGS, SHOP_MONEY, choice, fighter, good, ninja, number, percent, prize, rows, things, toggle } from './fields.js';

/*
 * Các sự kiện sửa được ở trang quản lý, mỗi sự kiện một thẻ. icon: vật phẩm lấy hình; defaults: số ban đầu; sections: các ô để sửa;
 * check(value): kiểm tra thêm, trả về [đường dẫn tới ô, lời báo] nếu sai; status(game): một câu về tình trạng lúc này;
 * phrases(value): những câu có ghi số trong bảng chữ của client, [câu gốc, câu thay], xem dictionary.js.
 * Số ô quà tối đa là số ô mà bảng của client vẽ được, đọc trong mã của client.
 */
const { THING: T } = fun;

const level = (from = 1) => number('Mở từ cấp', { min: from, max: MAX_LEVEL });
const NB = 'nguyên bảo';
const lordAreas = Array.from({ length: ZONE_AREAS }, (_, i) => `Khu ${i + 1}`);
const goals = (label, unit, { max = 10, hint, fixed = false } = {}) => rows(label, { value: number('Mốc', { min: 1, unit }), prize: prize('Phần thưởng', { max }) }, { name: 'Mốc', max: fixed ? 1 : 15, rising: 'value', hint });
const goods = (label, more = {}, options = {}) => rows(label, { id: good('Món hàng'), price: number('Giá', { min: 1, unit: options.unit }), ...more }, { name: 'Món', min: 0, max: 60, loose: true, hint: options.hint });
/** Bảng hàng có sẵn trong game, chỉ lấy những món có thật. */
const sold = (data, tab) => (data.sales[tab] ?? []).filter((r) => data.items.has(r.id) && r.price > 0);
const sumOf = (list, key) => list.reduce((sum, row) => sum + row[key], 0);

const TRIBUTE = 16; // mã tiền cống hiến trong bảng hàng của game

/** Trang nào của Cửa hàng nhận thêm hàng: khung của client đã đủ mười trang nên không mở trang mới được. */
export const SHOP_TABS = { boost: 'Bùa, bình', goods: 'Đạo cụ' };
const twice = (list) => list.findIndex((row, i) => list.findIndex((other) => other.id === row.id) < i);

export const EVENTS = [
  {
    key: 'shop', name: 'Cửa hàng', icon: T.CHEST_GOLD, when: 'Luôn mở',
    note: 'Hàng bán thêm, đứng đầu trang. Món nào trong danh mục cũng bán được, kể cả món đồ của buff tự tạo. Món đã có sẵn ở trang đó thì giá ở đây thay giá cũ.',
    defaults: () => ({ goods: [], event: [] }),
    sections: [
      { title: 'Hàng thường', fields: { goods: goods('Hàng', { currency: choice('Trả bằng', SHOP_MONEY), tab: choice('Bày ở trang', SHOP_TABS) }) } },
      { title: 'Hàng sự kiện', hint: 'Bày ở trang Sự kiện của Cửa hàng, trả bằng tiền sự kiện của tuần. Sang tuần mới thì số đã mua tính lại từ đầu.', fields: {
        event: goods('Hàng', { stock: number('Mỗi tuần mua tối đa', { min: 1, max: 9999, unit: 'món' }) }, { unit: 'tiền sự kiện' }),
      } },
    ],
    check: (value) => {
      const field = ['goods', 'event'].find((key) => twice(value[key]) >= 0);
      return field ? [[field, twice(value[field]), 'id'], 'Món này đã có ở dòng trên'] : null;
    },
  },
  {
    key: 'opening', name: 'Khai mở server', icon: T.CARD_S, when: '7 ngày đầu của mỗi nhân vật',
    note: 'Mười hai cuộc đua trong bảy ngày đầu, thêm ba ngày để nhận thưởng.',
    defaults: () => OPENING,
    sections: [
      { title: 'Các cuộc đua', fields: {
        races: rows('Cuộc đua', {
          goals: rows('Mốc quà', { value: number('Đạt', { min: 1 }), items: things('Quà', { max: 1 }) }, { names: ['Mốc 1', 'Mốc 2', 'Mốc 3'], rising: 'value' }),
          peak: number('Đối thủ dẫn đầu đạt', { min: 1, hint: `${RACE_RIVALS} bot tiến dần tới số này trong bảy ngày. Đặt thấp thì dễ đứng đầu.` }),
        }, { names: RACES.map((r) => r.name), notes: RACES.map((r) => `Tính bằng ${r.unit} trong bảy ngày.`), paged: true, hint: 'Client chỉ vẽ một món cho mỗi mốc.' }),
      } },
      { title: 'Giải theo hạng', hint: 'Dùng chung cho cả mười hai cuộc đua, trao khi hết bảy ngày.', fields: {
        ranks: rows('Hạng', { upTo: number('Tới hạng', { min: 1, max: RACE_RIVALS + 1 }), items: things('Quà', { max: 2 }) }, { name: 'Nhóm', max: 10, rising: 'upTo' }),
      } },
    ],
  },
  {
    key: 'firstCharge', name: 'Nạp lần đầu', icon: 291_011, when: 'Mỗi nhân vật một lần',
    note: 'Quà cho lần nạp đầu tiên đủ mốc. Hình trên bảng của client vẫn ghi 100 nguyên bảo dù bạn đổi mốc.',
    defaults: () => FIRST_CHARGE,
    sections: [{ title: 'Phần thưởng', fields: { goals: goals('Quà', NB, { fixed: true, max: 7 }) } }],
  },
  {
    key: 'dailyCharge', name: 'Nạp mỗi ngày', icon: T.ORDER_BLUE, when: 'Hằng ngày', note: 'Nằm trong bảng Quà online.',
    defaults: () => DAILY_CHARGE,
    sections: [{ title: 'Phần thưởng', fields: { goals: goals('Quà', NB, { fixed: true }) } }],
  },
  {
    key: 'weeklyCharge', name: 'Nạp tích lũy tuần', icon: T.CHEST_GOLD, when: 'Hằng tuần', note: 'Tính theo tổng nguyên bảo đã nạp trong tuần, hai trang cùng chạy.',
    defaults: () => WEEKLY_CHARGE,
    sections: [
      { title: 'Trang Nạp tích lũy', fields: { goals: goals('Mốc nạp', NB, { max: 6 }) } },
      { title: 'Trang Tích lũy đặc biệt', fields: { special: goals('Mốc nạp', NB, { max: 6 }) } },
    ],
  },
  {
    key: 'spending', name: 'Quà tiêu phí', icon: T.CHEST_SILVER, when: 'Hằng tuần', note: 'Tính theo nguyên bảo đã tiêu trong tuần, không tính phiếu.',
    defaults: () => SPENDING,
    sections: [{ title: 'Các mốc', fields: { goals: goals('Mốc tiêu', NB) } }],
  },
  {
    key: 'peaks', name: 'Bảng đỉnh cao', icon: T.SCROLL_SSS, when: 'Hằng tuần, trao thứ Hai', note: 'Bảy bảng đua, chốt lúc hết Chủ nhật, nhận thưởng thứ Hai trước 20 giờ.',
    defaults: () => PEAK_PRIZES,
    sections: [{ title: 'Phần thưởng từng bảng', fields: {
      boards: rows('Bảng', {
        top: things('Quà riêng của hạng nhất', { slots: ['Hạng 1'] }),
        ranks: rows('Giải theo hạng', { upTo: number('Tới hạng', { min: 1 }), items: things('Quà', { slots: ['Món 1', 'Món 2', 'Món 3'] }) }, { name: 'Nhóm', max: 10, rising: 'upTo' }),
        free: things('Quà tham gia, ai cũng có', { slots: ['Món 1', 'Món 2', 'Món 3', 'Món 4'] }),
      }, { names: PEAK_IDS.map((id) => PEAK_NAMES[id]), paged: true, hint: 'Client cần đủ số món ở mỗi phần, nên chỉ đổi được món chứ không bỏ bớt.' }),
    } }],
  },
  {
    key: 'slot', name: 'Tìm mỹ vị', icon: T.FOOD_ORDER, when: 'Luôn mở', note: 'Máy quay thưởng, mở bằng cách bấm đúp Lệnh Mỹ thực trong túi.',
    defaults: (data) => ({ ...fun.SLOT, shop: sold(data, 'Integration').map(({ id, price }) => ({ id, price })) }),
    sections: [
      { title: 'Giá và điểm', fields: {
        orderPrice: number('Giá một Lệnh Mỹ thực ở cửa hàng', { min: 1, unit: NB }),
        pointsPerOrder: number('Điểm nền mỗi lệnh', { min: 1, max: 10_000, hint: 'Một lệnh trúng ô x2 được gấp đôi số này, ô x50 được gấp năm mươi.' }),
        guessChance: percent('Tỉ lệ đoán đúng lớn nhỏ', { hint: 'Đoán đúng thì điểm nhân đôi. Trên 50% thì người chơi luôn có lời.' }),
      } },
      { title: 'Tỉ lệ dừng ở từng ô', hint: 'Số càng lớn càng dễ trúng. Phần trăm bên cạnh là cơ hội ra loại ô đó, đã tính trên bàn có mấy ô như vậy.', fields: {
        weights: rows('Loại ô', { weight: number('Độ dễ trúng', { max: 100_000, share: true, times: fun.CELL_KINDS.map((kind) => fun.BOARD.filter((cell) => cell === kind).length) }) },
          { names: fun.CELL_KINDS.map((kind) => ({ 0: 'Ô cấm', [fun.BLINK]: 'Quay thêm 3 ô', [fun.TRAIN]: 'Sáng 5 ô liền nhau' }[kind] ?? `x${kind}`)) }),
      } },
      { title: 'Cửa hàng đổi điểm', fields: { shop: goods('Hàng', {}, { unit: 'điểm' }) } },
    ],
    check: ({ weights }) => (weights.some((w, i) => fun.CELL_KINDS[i] > 0 && w.weight > 0) ? null : [['weights', 0, 'weight'], 'Phải có ít nhất một ô số có độ dễ trúng lớn hơn 0']),
  },
  {
    key: 'dice', name: 'Tsunade cá cược', icon: T.CARD_A, when: 'Hằng tuần', note: 'Đoán xúc xắc, quà theo chuỗi thắng dài nhất trong tuần.',
    defaults: () => fun.DICE,
    sections: [
      { title: 'Lượt chơi và giá', fields: {
        level: level(), turns: number('Lượt chơi mỗi ngày', { min: 1, max: 99 }), freeKeeps: number('Lần giữ chuỗi miễn phí mỗi ngày', { max: 99 }),
        keepPrice: number('Giá giữ chuỗi lần đầu', { unit: NB, hint: 'Mỗi lần sau đắt thêm đúng chừng này.' }), keepPriceMax: number('Giá giữ chuỗi cao nhất', { unit: NB }),
      } },
      { title: 'Quà theo chuỗi thắng', fields: { boxes: rows('Hộp quà', { items: things('Quà', { max: 6 }) }, { names: fun.DICE.boxes.map((_, i) => `Thắng ${(i + 1) * fun.DICE_STEP} lần`) }) } },
    ],
    phrases: ({ turns }) => [['3 lượt khiêu chiến miễn phí', `${turns} lượt khiêu chiến miễn phí`]],
  },
  {
    key: 'realm', name: 'Lục Đạo Bí Cảnh', icon: T.BLACK_PEARL, when: 'Luôn mở', note: 'Vòng quay mười tám ô, quay bằng Ngọc trai đen hoặc nguyên bảo.',
    defaults: () => fun.REALM,
    sections: [
      { title: 'Giá và lượt', fields: {
        level: level(), soulPrice: number('Giá một lần quay', { min: 1, unit: NB }), goldTimes: number('Lượt quay bằng nguyên bảo mỗi ngày', { max: 9999 }),
        goldTimesPerVip: number('Thêm lượt cho mỗi cấp VIP', { max: 999 }), pearlPrice: number('Giá Ngọc trai đen ở cửa hàng', { min: 1, unit: NB }), pearlChance: percent('Tỉ lệ rơi Ngọc trai đen mỗi trận'),
        blessPrice: number('Giá một lần chúc phúc', { min: 1, unit: NB }), blessing: number('Điểm mỗi lần chúc phúc', { min: 1, max: fun.BLESS_MAX, hint: 'Đủ 100 điểm thì giải lớn dễ trúng gấp đôi.' }),
      } },
      { title: 'Mười tám ô trên vòng quay', hint: 'Phần trăm là cơ hội trúng khi chưa dùng điểm chúc phúc.', fields: {
        cells: rows('Ô', { items: things('Món', { max: 1 }), weight: number('Độ dễ trúng', { max: 100_000, share: true }), big: toggle('Giải lớn', { hint: 'Có tên trên bảng người trúng, và dễ trúng hơn khi có điểm chúc phúc.' }) },
          { names: fun.REALM.cells.map((_, i) => `Ô ${i + 1}`) }),
      } },
    ],
    check: ({ cells }) => (sumOf(cells, 'weight') > 0 ? null : [['cells', 0, 'weight'], 'Phải có ít nhất một ô có độ dễ trúng lớn hơn 0']),
  },
  {
    key: 'thanks', name: 'Tri ân VIP', icon: 250_042, when: 'Hằng tháng', note: 'Mỗi tháng mỗi cấp VIP mua được một gói, quà trao dần trong năm ngày. Gói đã mua mà chưa nhận hết thì nhận theo quà mới.',
    defaults: () => fun.THANKS,
    sections: [{ title: 'Gói của từng cấp', fields: {
      packs: rows('Gói', { price: number('Giá', { min: 1, unit: NB }), days: things('Quà', { slots: Array.from({ length: fun.THANKS_DAYS }, (_, i) => `Ngày ${i + 1}`) }) }, { names: fun.THANKS.packs.map((_, i) => `VIP ${i + 1}`) }),
    } }],
  },
  {
    key: 'holidayLogin', name: 'Đăng nhập dịp lễ', icon: T.LUCKY, when: 'Bảy ngày từ khi vào lễ', note: 'Quà đăng nhập bảy ngày kể từ hôm bắt đầu một dịp lễ.',
    defaults: () => fun.HOLIDAY_LOGIN,
    sections: [{ title: 'Quà từng ngày', fields: { days: rows('Ngày', { prize: prize('Phần thưởng') }, { names: Array.from({ length: fun.HOLIDAY_DAYS }, (_, i) => `Ngày ${i + 1}`) }) } }],
    status: (game) => { const holiday = holidayAt(game.clock()); return holiday ? `Đang trong dịp ${holiday.name}.` : 'Hôm nay không phải dịp lễ, nên biểu tượng có thể đang ẩn.'; },
  },
  {
    key: 'bookmark', name: 'Lưu trang game', icon: T.SCROLL_A, when: 'Mỗi nhân vật một lần', note: 'Quà cho người bấm lưu trang game.',
    defaults: () => fun.BOOKMARK,
    sections: [{ title: 'Phần thưởng', fields: { prize: prize('Quà') } }],
  },
  {
    key: 'flowers', name: 'Bảng hoa', icon: 295_148, when: 'Hằng tuần', note: 'Tặng hoa cho bạn bè, năm người gửi và năm người nhận nhiều nhất tuần có quà.',
    defaults: () => fun.FLOWERS,
    sections: [
      { title: 'Các bó hoa', hint: 'Biểu tượng mở từ cấp của bó 1 bông. Quà ở đây là cho người gửi.', fields: {
        perDay: number('Mỗi loại gửi được mỗi ngày', { min: 1, max: 999, unit: 'lần' }),
        bouquets: rows('Bó hoa', { level: number('Cần cấp', { min: 1, max: MAX_LEVEL }), price: number('Giá', { min: 1, unit: NB }), prize: prize('Quà cho người gửi') },
          { names: fun.BOUQUETS.map((b) => `${b.count} bông`), hint: 'Client xếp bốn giá theo kiểu chữ, nên giá phải theo thứ tự như 10, 80, 800, 8000.' }),
      } },
      { title: 'Giải cuối tuần', fields: { ranks: rows('Hạng', { least: number('Ít nhất', { min: 1, unit: 'bông' }), items: things('Quà', { max: 8 }) }, { names: fun.FLOWERS.ranks.map((_, i) => `Hạng ${i + 1}`) }) } },
    ],
    phrases: ({ perDay }) => [['không quá 3 lần mỗi ngày', `không quá ${perDay} lần mỗi ngày`]],
    check: ({ bouquets }) => (fun.isTextOrder(bouquets.map((b) => b.price)) ? null
      : [['bouquets', 0, 'price'], 'Client so giá như so chữ, nên bốn giá phải theo thứ tự như 10, 80, 800, 8000. Khác đi thì trong game hiện nhầm giá giữa các bó.']),
  },
  {
    key: 'groupBuy', name: 'Mua chung', icon: T.GEM_BOX, when: 'Hằng tuần', note: 'Đăng ký thứ Hai tới thứ Năm, mua từ thứ Sáu. Mỗi tuần một gói, lần lượt từ trên xuống.',
    defaults: () => fun.GROUP_BUY,
    sections: [
      { title: 'Cách giảm giá', fields: {
        level: level(), most: number('Đủ số người thì giảm hết mức', { min: 1, max: 10_000, unit: 'người' }), discount: percent('Giảm nhiều nhất', { max: 0.95 }),
      } },
      { title: 'Các gói', fields: { packs: rows('Gói', { price: number('Giá gốc', { min: 1, unit: NB }), items: things('Trong gói', { max: 4, hint: 'Nên để đủ bốn món, thiếu thì ô còn lại trong game bị trống.' }) }, { max: 20, name: 'Gói', loose: true }) } },
    ],
    status: (game) => `Tuần này đang bán Gói ${(weekNo(game.clock()) % game.settings.get('groupBuy').packs.length) + 1}.`,
  },
  {
    key: 'camp', name: 'Trại chiêu mộ', icon: CAMP_ITEM, when: 'Hai tuần một đợt', note: 'Đổi Cuộn S-Shinobi (cuộn đỏ) lấy nhẫn giả. Thiếu cuộn thì bù mỗi cuộn một phiếu hoặc nguyên bảo.',
    defaults: campDefaults,
    sections: [
      { title: 'Cách tính giá', fields: {
        level: level(), kinRate: percent('Giá khi đủ đồng đội cần có', { min: 0.01, hint: 'So với giá ghi trên thẻ. Ai không đòi đồng đội thì luôn đúng giá trên thẻ.' }),
        goldPerScroll: number('Hoàn một cuộn cho mỗi', { min: 1, unit: 'nguyên bảo đã bù' }),
      } },
      { title: 'Nơi kiếm cuộn', fields: {
        dropChance: percent('Tỉ lệ rơi mỗi trận', { hint: 'Ải, phó bản tinh anh, phó bản ẩn, cả đánh lẫn càn quét.' }), dropCount: number('Số cuộn mỗi lần rơi', { max: 999_999, unit: 'cuộn', hint: 'Hơn kém một nửa.' }),
        bossCount: number('Mỗi boss thế giới bị hạ', { max: 999_999, unit: 'cuộn' }),
      } },
      { title: 'Ba thẻ lớn', fields: { stars: rows('Thẻ', { ninja: ninja('Người được đổi', { hint: 'Để trống thì mỗi đợt tự đổi người.' }), cost: number('Giá trên thẻ', { min: 1, unit: 'cuộn' }) }, { names: ['Thẻ trái', 'Thẻ giữa', 'Thẻ phải'] }) } },
      { title: 'Sách nhẫn giả', fields: { book: rows('Nhẫn giả', { ninja: ninja('Người được đổi'), cost: number('Giá trên thẻ', { min: 1, unit: 'cuộn' }) }, { name: 'Người', max: 80, loose: true, hint: 'Client tự chia trang theo hạng của từng người.' }) } },
    ],
    check: ({ stars, book }) => {
      const repeats = (list) => list.findIndex(({ ninja: id }, i) => id && list.findIndex((o) => o.ninja === id) < i);
      if (repeats(stars) >= 0) return [['stars', repeats(stars), 'ninja'], 'Ba thẻ phải là ba người khác nhau'];
      const blank = book.findIndex((o) => !o.ninja);
      if (blank >= 0) return [['book', blank, 'ninja'], 'Hãy chọn một nhẫn giả'];
      return repeats(book) >= 0 ? [['book', repeats(book), 'ninja'], 'Người này đã có trong sách rồi'] : null;
    },
  },
  {
    key: 'tournament', name: 'Giải đấu liên server', icon: T.ORDER_GOLD, when: 'Hằng tuần, tối thứ Bảy', note: 'Giải gửi qua hộp thư khi giải kết thúc.',
    defaults: () => TOURNAMENT,
    check: ({ weakest, strongest }) => (weakest <= strongest ? null : [['strongest'], 'Bot mạnh nhất không được yếu hơn bot yếu nhất']),
    sections: [
      { title: 'Bot dự giải', hint: 'Bot lấp cho đủ 64 người, mạnh dần đều từ người yếu nhất tới người mạnh nhất. 100% là đã nâng hết mức mọi hệ thống, ngang ba người đầu đấu trường. Áp dụng từ kỳ sau.', fields: {
        weakest: percent('Bot yếu nhất', { min: 0.1 }), strongest: percent('Bot mạnh nhất', { min: 0.1 }),
      } },
      { title: 'Giải thưởng', hint: 'Bảng ghi danh trong game chỉ hiện giải của nhà vô địch.', fields: { prizes: rows('Thành tích', { prize: prize('Phần thưởng') }, { names: FINISHES }) } },
      { title: 'Đặt cược', fields: {
        betRate: number('Đoán đúng được trả gấp', { min: 1, max: 100, unit: 'lần tiền cược', hint: 'Trả bằng phiếu. Chữ trong game vẫn ghi gấp đôi.' }),
        bets: rows('Mức cược', { low: number('Thấp', { min: 1 }), middle: number('Vừa', { min: 1 }), high: number('Cao', { min: 1 }) }, { names: BET_STAGES }),
      } },
    ],
  },
  {
    key: 'leafWar', name: 'Đại chiến Làng Lá', icon: T.FEATHER, when: '10, 13 và 21 giờ', note: 'Vào bằng cách nói chuyện với Ibiki Morino trong làng.',
    defaults: () => LEAF_WAR_PRIZES,
    sections: [
      { title: 'Thưởng mỗi trận', fields: {
        level: number('Mở từ cấp', { min: 30, max: MAX_LEVEL, hint: 'Client không có nhãn cho cấp dưới 30.' }),
        silver: number('Bạc mỗi cấp', { hint: 'Nhân với cấp của người chơi.' }), fame: number('Uy danh mỗi cấp', { hint: 'Nhân với cấp của người chơi.' }),
        perStreak: percent('Thêm cho mỗi trận thắng liền', { max: 10, hint: 'Tính tới mười trận liền.' }), lost: percent('Phần được nhận khi thua'),
      } },
      { title: 'Cổ vũ', fields: { cheerArcana: number('Giá bằng bí kỹ', { min: 1 }), cheerChance: percent('Tỉ lệ thành công khi dùng bí kỹ'), cheerGold: number('Giá bằng nguyên bảo', { min: 1, hint: 'Luôn thành công, cần VIP 4. Hộp hỏi lại trong game vẫn ghi 10.' }) } },
      { title: 'Ba người có chuỗi thắng dài nhất', fields: { top: rows('Hạng', { items: things('Quà', { max: 10 }) }, { names: ['Hạng 1', 'Hạng 2', 'Hạng 3'] }) } },
    ],
    phrases: ({ cheerArcana }) => [['Tiêu tốn 25 điểm', `Tiêu tốn ${cheerArcana} điểm`]],
  },
  {
    key: 'guild', name: 'Bang hội', icon: 259_060, when: 'Luôn mở', note: 'Cống hiến kiếm được từ điểm danh, yến tiệc, dấu ấn và khu cấm địa, tiêu ở cửa hàng trong tổng đàn.',
    defaults: (data) => ({ ...GUILD, lords: lordsOf(data), shop: sold(data, 'faction').map(({ id, price, currency }) => ({ id, price, currency: Math.abs(currency) === TRIBUTE ? 'tribute' : 'gold' })) }),
    sections: [
      { title: 'Đóng góp hằng ngày', fields: {
        createPrice: number('Giá lập bang', { max: MOST_THINGS * 1000, unit: 'bạc' }), weekendRate: number('Cuối tuần nhân', { min: 1, max: 100, unit: 'lần' }),
        signExp: number('Điểm danh: kinh nghiệm bang'), signTribute: number('Điểm danh: cống hiến'),
        feastPrice: number('Yến tiệc: giá', { min: 1, unit: NB }), feastExp: number('Yến tiệc: kinh nghiệm bang'), feastTribute: number('Yến tiệc: cống hiến'),
        tokenExp: number('Dấu ấn: kinh nghiệm bang'), tokenTribute: number('Dấu ấn: cống hiến'),
      } },
      { title: 'Hạ boss khu cấm địa', fields: {
        zoneRate: percent('Bạc, uy danh, bí kỹ, kinh nghiệm', { max: 100, hint: 'So với mức gốc, vốn lớn dần theo bậc.' }), zoneTribute: number('Cống hiến'), zoneTributeStep: number('Cống hiến thêm mỗi bậc'),
      } },
      { title: 'Boss khu cấm địa', fields: { lords: rows('Khu', {
        who: fighter('Trùm'), hp: percent('Máu', { min: 0.01, max: 100, hint: 'So với mức tự tính theo sức đội đang đánh, tính cả boss ra trước.' }), attack: percent('Công', { min: 0.01, max: 100 }), defense: percent('Thủ', { min: 0.01, max: 100 }),
      }, { names: lordAreas, paged: true, titled: 'who', preview: true, hint: 'Mỗi khu có ba bậc: dễ, khó, địa ngục. Boss trong bảng của game ra trận trước, hạ xong thì tới trùm.' }) } },
      { title: 'Bảng danh dự hằng tuần', fields: { honors: rows('Hạng', { prize: prize('Quà cho mỗi thành viên') }, { names: GUILD.honors.map((_, i) => `Hạng ${i + 1}`) }) } },
      { title: 'Cửa hàng cống hiến', fields: { shop: goods('Hàng', { currency: choice('Trả bằng', { tribute: 'Cống hiến', gold: 'Nguyên bảo' }) }) } },
    ],
    check: ({ lords }, game) => {
      // Trùm mặc định mà thiếu hình thì trận cuối chỉ có boss của bảng, nên không tính là lỗi.
      const usual = lordsOf(game.data);
      const bad = lords.findIndex(({ who }, i) => who !== usual[i].who && !game.art.canFight(fighterOf(who, game.data).record.appr));
      return bad >= 0 ? [['lords', bad, 'who'], 'Bộ file game không có hình chiến đấu của người này nên không ra trận được'] : null;
    },
    preview: ({ lords }, game) => {
      const champion = strongestOf(game);
      if (!champion) return {};
      return Object.fromEntries(lords.flatMap((_, area) => {
        const zone = Math.min((area + 1) * ZONES_PER_LEVEL, game.data.zones);
        if (areaOf(zone) !== area) return []; // bảng của game không có khu này
        const { data } = zoneLords(game, zone, champion, lords).at(-1);
        return [[`lords.${area}`, `Khi ${champion.name}, người mạnh nhất server, đánh bậc khó nhất của khu: ${data.name} có ${statLine(data)}.`]];
      }));
    },
    phrases: (v) => [
      ['5 kinh nghiệm bang hội và 25 cống hiến', `${v.signExp} kinh nghiệm bang hội và ${v.signTribute} cống hiến`],
      ['Tiêu tốn 500 NB', `Tiêu tốn ${v.feastPrice} NB`],
      ['500 NB, LK (Phiếu giảm giá)', `${v.feastPrice} NB, LK (Phiếu giảm giá)`],
      ['200 kinh nghiệm bang hội và 250 điểm bang hội', `${v.feastExp} kinh nghiệm bang hội và ${v.feastTribute} điểm bang hội`],
      ['200 kinh nghiệm bang hội và 250 điểm cống hiến', `${v.feastExp} kinh nghiệm bang hội và ${v.feastTribute} điểm cống hiến`],
      ['1 kinh nghiệm gia tộc và 5 điểm cống hiến', `${v.tokenExp} kinh nghiệm gia tộc và ${v.tokenTribute} điểm cống hiến`],
    ],
  },
];
