import { z } from 'zod';
import { MAX_LEVEL } from '../game/formulas.js';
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
export const addItemSchema = z.object({
  itemId: code, count: z.number().int().min(1, 'Số lượng ít nhất là 1').max(999_999, 'Mỗi lần thêm tối đa 999.999'), level: itemLevel.optional(), quality: quality.optional(),
});
export const updateItemSchema = z.object({ count: z.number().int().min(1).max(999_999), level: itemLevel, quality }).partial();
export const addNinjasSchema = z.object({ ids: z.array(code).min(1).max(500).optional() });
export const changeNinjaSchema = z.object({ to: code });
export const kekkeiSchema = z.object({ level: z.number().int().min(0).max(200) });
export const formationSchema = z.object({ slots: z.array(z.number().int().min(0)).length(3) });
const levels = (length) => z.array(z.number().int().min(0).max(20)).length(length).optional();
export const skillsSchema = z.object({ skills: levels(4), arts: levels(6) });
export const questSchema = z.object({ quest: code });
export const elitesSchema = z.object({ last: z.number().int().min(0).max(11) });
/** Mã vật phẩm hoặc nhẫn giả nằm trong địa chỉ. */
export const entryParamSchema = z.object({ id, entry: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER) });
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
