/*
 * Bang hội. Số của điểm danh, yến tiệc, dấu ấn hiến tế, giá lập bang, giờ điểm danh, số phó bang và cửa hàng cống hiến lấy từ lời hướng dẫn và
 * bảng hàng của game; khu cấm địa lấy từ restricted.xml, quái của nó là nhóm 210001-210267 trong config.xml.
 * Kinh nghiệm lên cấp, số thành viên theo cấp và phần của bot là phần tự đặt.
 */
import { fighterKey, fighterOf } from '../fighters.js';
import { TOWN } from './world.js';

export const OPEN_LEVEL = 28;
export const TOP_LEVEL = 10;
export const VICES = 2;
export const MAX_APPLIES = 5; // một người xin vào nhiều nhất năm bang một lúc
export const NAME_LENGTH = [2, 14];
export const NOTICE_LENGTH = 200;
/** Kinh nghiệm để lên từ cấp này sang cấp sau. */
export const expNeed = (level) => (level >= TOP_LEVEL ? 0 : Math.round((1000 * level ** 1.5) / 100) * 100);
export const memberCap = (level) => 25 + level * 5;

export const SIGN_HOURS = [10, 15, 20]; // mỗi lần mở một tiếng
export const TOKEN = 259_060; // Dấu ấn hiến tế
export const BOT_DAILY_EXP = 4; // mỗi thành viên bot góp mỗi ngày

export const NOTICES = ['Mỗi ngày nhớ điểm danh và mở yến tiệc.', 'Vào khu cấm địa đều đặn để bang lên cấp.', 'Chào mừng thành viên mới!', 'Đoàn kết là sức mạnh.', 'Ai rảnh thì đi Đại hải trình cùng nhau.'];

// ---- Khu cấm địa ----

export const ZONE = { heal: 259_050, healPart: 3000 };
/** Bảy khu của một cấm địa: [thư mục hình, ô trên bản đồ nhỏ], theo thứ tự đi. Khu cuối có boss. */
export const ZONE_MAPS = [[4004, 3], [4001, 8], [4002, 13], [4003, 18], [4005, 17], [4006, 16], [4007, 10]];
const SEQS = [3, 8, 10, 13, 16, 17, 18]; // thứ tự ghi trong bảng, dùng để tính mã bản đồ
const FIRST_MAP = 742;
const FIRST_FOE = 210_000;
export const zoneMapNo = (zone, step) => FIRST_MAP + (zone - 1) * SEQS.length + SEQS.indexOf(ZONE_MAPS[step][1]);
/** Quái ở khu thứ step: bảng có đúng bảy con cho mỗi cấm địa, con cuối là boss. */
export const zoneFoe = (zone, step) => FIRST_FOE + (zone - 1) * 10 + step + 1;
export const ZONES_PER_LEVEL = 3; // dễ, khó, địa ngục
export const ZONE_AREAS = 9;
/** Khu của một bậc, tính từ 0: mỗi khu ba bậc. */
export const areaOf = (zone) => Math.floor((zone - 1) / ZONES_PER_LEVEL);
/**
 * Sức của trận cuối so với một boss thế giới cùng sức đội, và nhân thêm từ bậc thấp nhất tới bậc cao nhất. vanguard: phần máu của boss ra trước.
 * Đo bằng đánh thử hàng loạt: đội cấp 120 nâng hết mức thắng cả 27 bậc và mất chừng nửa máu ở bậc cuối, đội mới lên 120 thì dừng quanh bậc 20.
 */
export const ZONE_LORD = { hp: 0.12, attack: 0.75, defense: 0.75, easiest: 0.8, hardest: 1.35, vanguard: 0.35 };
export const LORD_SCENE = 53; // phông nền trận cuối: hang dung nham
/** Trùm của chín khu, xem fighters.js: bóng ma Đệ Nhất, Yugito Nhị Vĩ, Madara, Madara Lục Đạo. */
const LORDS = [...Array(2).fill('quai:601921'), ...Array(2).fill('ninja:43'), ...Array(3).fill('ninja:52'), ...Array(2).fill('ninja:53')];
/** Bảng của game không có người đó thì dùng luôn boss của bảng. */
export const lordsOf = (data) => LORDS.map((who, i) => {
  const own = data.monsters.has(zoneFoe(i * ZONES_PER_LEVEL + 1, 6)) ? zoneFoe(i * ZONES_PER_LEVEL + 1, 6) : data.monsters.keys().next().value;
  return { who: fighterOf(who, data) ? who : fighterKey('quai', own), hp: 1, attack: 1, defense: 1 };
});
/** Loại bản đồ theo client. */
const [GUILD_UI, ZONE_UI] = [7, 10];
export const GUILD_HALL = 'guildHall';
export const zoneKey = (step) => `guildZone_${step}`;
export const GUILD_PLACES = {
  [GUILD_HALL]: {
    no: 10_002, name: 'Tổng đàn bang hội', res: 2002, ui: GUILD_UI, spawn: [15, 9], // hình của tổng đàn gốc (10002) không có trong cache của launcher, nên dùng sân Đại sảnh ninja
    npcs: [{ id: 9101, name: 'Thủ kho Shizune', appr: 1102, at: [18, 7], idle: 'Cống hiến cho bang rồi thì tới đây đổi quà.', options: [{ label: 'Cửa hàng cống hiến', call: 'guildShop' }, { label: 'Về làng', go: TOWN }] }],
  },
  ...Object.fromEntries(ZONE_MAPS.map(([res], step) => [zoneKey(step), { no: FIRST_MAP + step, name: `Khu cấm địa (${step + 1}/${ZONE_MAPS.length})`, res, ui: ZONE_UI, spawn: [8, 10], zone: { step } }])),
};

// ---- Bảng danh dự hằng tuần ----

/** Mỗi ngày các bang so tài một lần: hạng nhất 10 điểm danh dự, mỗi hạng kém một điểm. Quà trao vào thứ Hai cho thành viên vào bang đủ 48 giờ. */
export const HONOR_TOP = 10;
export const HONOR_WAIT_MS = 48 * 3_600_000;

/**
 * Số mặc định, trang quản lý sửa được. Giá bằng bạc hoặc nguyên bảo; exp là kinh nghiệm bang, tribute là cống hiến; zone...: quà hạ boss khu cấm địa,
 * zoneRate nhân bạc, uy danh, bí kỹ và kinh nghiệm; honors: quà của bảng danh dự theo hạng của bang.
 */
export const GUILD = {
  createPrice: 1_000_000, signExp: 5, signTribute: 25, feastPrice: 500, feastExp: 200, feastTribute: 250, tokenExp: 1, tokenTribute: 5, weekendRate: 2,
  zoneRate: 1, zoneTribute: 50, zoneTributeStep: 10,
  honors: [
    { reward: { tribute: 3000, gift: 200 }, items: [[250_122, 3], [119_751, 2]] }, { reward: { tribute: 2500, gift: 150 }, items: [[250_122, 2], [119_751, 1]] }, { reward: { tribute: 2000, gift: 120 }, items: [[250_122, 1], [119_750, 2]] },
    { reward: { tribute: 1600, gift: 100 }, items: [[250_121, 3], [119_750, 1]] }, { reward: { tribute: 1300, gift: 80 }, items: [[250_121, 2], [250_040, 2]] }, { reward: { tribute: 1000, gift: 60 }, items: [[250_121, 2], [250_040, 1]] },
    { reward: { tribute: 800, gift: 50 }, items: [[250_121, 1], [250_040, 1]] }, { reward: { tribute: 650, gift: 40 }, items: [[250_120, 3], [250_041, 2]] }, { reward: { tribute: 550, gift: 30 }, items: [[250_120, 2], [250_041, 2]] },
    { reward: { tribute: 500, gift: 30 }, items: [[250_120, 2], [250_041, 1]] },
  ].map((prize) => ({ prize })),
};
