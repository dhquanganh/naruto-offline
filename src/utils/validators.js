import { z } from 'zod';
import { MAX_LEVEL } from '../game/formulas.js';
import { BUFF_STATS, COLORS, LONGEST, MOST_EFFECTS } from '../game/custom-buffs.js';
import { GATE_COUNT, MAX_RANK } from '../game/gates.js';
import { ALL_POINTS, SKILL_COUNT } from '../game/kekkei.js';
import { GOALS, SYSTEMS } from '../game/power-desk.js';
import { SHOP_MONEY } from '../game/settings/fields.js';
import { ROLES } from '../models/user.model.js';
import { HttpError } from './http-error.js';

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, 'Tên đăng nhập gồm 3-20 ký tự: chữ không dấu, số hoặc _');
const newPassword = z
  .string()
  .min(8, 'Mật khẩu cần ít nhất 8 ký tự')
  .max(128, 'Mật khẩu tối đa 128 ký tự');
const id = z.string().toLowerCase().regex(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, 'ID không hợp lệ');

export const registerSchema = z.object({ username, password: newPassword });
export const loginSchema = z.object({ username, password: z.string().min(1, 'Chưa nhập mật khẩu').max(128) });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword });
export const idParamSchema = z.object({ id });
export const createCharacterSchema = z.object({
  name: z.string().trim().normalize('NFC').regex(/^[\p{L}\p{N}_ -]{2,16}$/u, 'Tên nhân vật gồm 2-16 chữ cái, số, dấu cách, _ hoặc -'),
  school: z.number().int().min(0).max(2),
});
export const pageQuerySchema = z.object({
  search: z.string().trim().max(32).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ---- Trang quản lý ----

export const updateUserSchema = z.object({ disabled: z.boolean(), role: z.enum(ROLES) }).partial();
export const resetPasswordSchema = z.object({ password: newPassword });
const heroSex = z.number().int().min(0).max(1);
export const newHeroSchema = createCharacterSchema.extend({ sex: heroSex });

const amount = (max) => z.number().int('Phải là số nguyên').min(0, 'Không được âm').max(max, `Tối đa ${max.toLocaleString('vi')}`);
const COIN_MAX = 2_000_000_000; // client đọc các loại này bằng số nguyên 32 bit
export const heroProgressSchema = z.object({
  level: z.number().int('Phải là số nguyên').min(1, 'Cấp thấp nhất là 1').max(MAX_LEVEL, `Cấp cao nhất là ${MAX_LEVEL}`),
  exp: amount(Number.MAX_SAFE_INTEGER),
  silver: amount(999_999_999_999),
  gold: amount(COIN_MAX),
  arcana: amount(COIN_MAX),
  fame: amount(COIN_MAX),
  cards: amount(COIN_MAX),
  gift: amount(COIN_MAX),
  vipExp: amount(COIN_MAX),
  vigour: amount(9999),
}).partial();
const itemLevel = z.number().int().min(0).max(MAX_LEVEL, `Cường hóa tối đa ${MAX_LEVEL}`);
const quality = z.number().int().min(0).max(100);
const code = z.number().int().min(1).max(100_000_000); // mã bậc nhẫn giả dựng thêm bắt đầu từ 40 triệu, xem data/ladder.js
const gems = z.array(code).max(10);
export const addItemSchema = z.object({
  itemId: code, count: z.number().int().min(1, 'Số lượng ít nhất là 1').max(999_999, 'Mỗi lần thêm tối đa 999.999'), level: itemLevel.optional(), quality: quality.optional(), gems: gems.optional(), wearer: code.optional(),
});
export const updateItemSchema = z.object({ count: z.number().int().min(1).max(999_999), level: itemLevel, quality, gems, wearer: code.or(z.literal(0)) }).partial();
export const addNinjasSchema = z.object({ ids: z.array(code).min(1).max(500).optional() });
export const changeNinjaSchema = z.object({ to: code });
export const formationSchema = z.object({ slots: z.array(z.number().int().min(0)).length(3) });
const levels = (length) => z.array(z.number().int().min(0).max(20)).length(length).optional();
export const skillsSchema = z.object({ skills: levels(4), arts: levels(6) });
export const questSchema = z.object({ quest: code });
export const elitesSchema = z.object({ last: z.number().int().min(0).max(11) });

// ---- Các hệ thống sức mạnh ----

const upTo = (max) => z.number().int('Phải là số nguyên').min(0, 'Không được âm').max(max, `Tối đa ${max.toLocaleString('vi')}`);
export const fighterPowerSchema = z.object({
  kekkei: z.object({ level: upTo(200), skills: z.literal(ALL_POINTS).or(z.array(upTo(200)).length(SKILL_COUNT)) }).partial(),
  gates: z.array(upTo(MAX_RANK + 1)).length(GATE_COUNT),
  foster: z.array(upTo(10_000)).length(4),
  pet: upTo(COIN_MAX),
  bonds: z.array(z.number().int().min(-1).max(100_000)).length(3),
}).partial();
export const sharedPowerSchema = z.object({
  chakra: amount(COIN_MAX), shards: amount(COIN_MAX), form: upTo(1_000_000), arena: upTo(100_000),
  transform: z.object({ level: z.number().int().min(1, 'Cấp thấp nhất là 1').max(1000), points: amount(COIN_MAX), evolved: z.array(code).max(500) }).partial(),
}).partial();
export const allPowerSchema = z.object({ goal: z.enum(GOALS), systems: z.array(z.enum(SYSTEMS)).min(1).optional(), who: code.optional() });
const petLevel = z.number().int().min(1).max(100);
export const addPetSchema = z.object({ kind: code, level: petLevel, wearer: code.optional() });
export const updatePetSchema = z.object({ kind: code, level: petLevel }).partial();
export const boostSchema = z.object({ id: code });

// ---- Buff tự tạo ----

const statOf = (type) => BUFF_STATS.find((s) => s.type === type);
const buffEffect = z.object({ type: z.number().refine(statOf, 'Không có chỉ số này'), percent: z.boolean(), value: z.number({ error: 'Chưa nhập giá trị' }).int('Phải là số nguyên') })
  .refine((e) => !statOf(e.type) || statOf(e.type)[e.percent ? 'percent' : 'flat'], { message: 'Chỉ số này không cộng kiểu đó được', path: ['percent'] })
  .refine((e) => e.percent ? e.value >= 1 && e.value <= 100 : e.value >= 2 && e.value <= COIN_MAX, {
    // Client hiểu số từ 1 trở xuống là phần trăm.
    error: ({ input }) => (input.percent ? 'Phần trăm phải từ 1 tới 100. Muốn hơn thì thêm một dòng nữa cùng chỉ số.' : `Số cộng thẳng phải từ 2 tới ${COIN_MAX.toLocaleString('vi')}`), path: ['value'],
  });
const text = (max, name) => z.string().trim().normalize('NFC').max(max, `${name} tối đa ${max} ký tự`).refine((s) => !/[\u0000-\u0009\u000b-\u001f]/.test(s), `${name} có ký tự lạ`);
/** Hình cho buff hoặc vật phẩm, xem game/pictures.js. */
export const pictureSchema = z.union([z.object({ icon: z.number().int().min(1).max(9_999_999) }), z.object({ drawing: z.string().regex(/^[\w-]{1,40}$/) }), z.object({ png: z.base64().max(60_000, 'Ảnh quá nặng') })], { error: 'Hình không hợp lệ' });
/** group: nhóm cài đặt cần xem, bỏ trống là các sự kiện. */
export const eventsQuerySchema = z.object({ group: z.enum(['war', 'dummy', 'bots']).optional() });
export const itemParamSchema = z.object({ item: z.coerce.number().int().min(1) });
export const buffSchema = z.object({
  name: text(40, 'Tên').min(1, 'Chưa đặt tên cho buff').refine((s) => !s.includes('\n'), 'Tên chỉ có một dòng'),
  note: text(300, 'Mô tả').default(''),
  itemName: text(40, 'Tên món đồ').default('').refine((s) => !s.includes('\n'), 'Tên món đồ chỉ có một dòng'),
  itemLevel: z.number({ error: 'Chưa nhập cấp dùng' }).int().min(1, 'Cấp dùng thấp nhất là 1').max(MAX_LEVEL, `Cấp dùng cao nhất là ${MAX_LEVEL}`).default(1),
  color: z.number().refine((c) => c in COLORS, 'Không có màu này'),
  forever: z.boolean(),
  seconds: z.number({ error: 'Chưa nhập thời hạn' }).int().min(60, 'Thời hạn ít nhất một phút').max(LONGEST, 'Thời hạn dài nhất là mười năm, lâu hơn thì chọn vĩnh viễn'),
  effects: z.array(buffEffect).min(1, 'Hãy thêm ít nhất một chỉ số').max(MOST_EFFECTS, `Tối đa ${MOST_EFFECTS} dòng chỉ số`),
  look: z.number({ error: 'Hiệu ứng không hợp lệ' }).int().min(0).max(999_999).default(0), // hiệu ứng có sẵn của game, 0 là không chọn
  shop: z.object({ price: z.number({ error: 'Chưa nhập giá bán' }).int().min(1, 'Giá bán ít nhất là 1').max(COIN_MAX), currency: z.enum(Object.keys(SHOP_MONEY), 'Không trả bằng loại tiền này được') }).nullable().optional(),
  picture: pictureSchema.optional(),
});
export const giveBuffSchema = z.object({ to: z.array(id).min(1, 'Chưa chọn ai').max(1000).optional(), asItem: z.boolean(), count: z.number().int().min(1, 'Số lượng ít nhất là 1').max(9999).default(1) });
export const buffParamSchema = z.object({ buff: z.coerce.number().int().min(1) });

/** Mã vật phẩm hoặc nhẫn giả nằm trong địa chỉ. */
export const entryParamSchema = z.object({ id, entry: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER) });
export const effectParamSchema = z.object({ file: z.string().regex(/^\d{1,6}\.svg$/) });
export const portraitParamSchema = z.object({ size: z.enum(['head', 'bust']), file: z.string().regex(/^\d{1,6}\.svg$/) });
export const topUpSchema = z.object({ amount: z.coerce.number().int('Phải là số nguyên').min(10, 'Nạp ít nhất 10').max(1_000_000, 'Mỗi lần tối đa 1.000.000') });
export const enterKeySchema = z.object({ key: z.string().regex(/^[\w-]{20,100}$/) });

/** Kiểm tra dữ liệu vào. Trường không khai báo trong schema bị bỏ, nên client không tự đặt được role, level... */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  throw new HttpError(400, 'VALIDATION_ERROR', details[0].message, details);
}
