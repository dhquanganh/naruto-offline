import { z } from 'zod';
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
export const setDisabledSchema = z.object({ disabled: z.boolean() });
export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Kiểm tra dữ liệu vào. Trường không khai báo trong schema bị bỏ, nên client không tự đặt được role, level... */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  throw new HttpError(400, 'VALIDATION_ERROR', details[0].message, details);
}
