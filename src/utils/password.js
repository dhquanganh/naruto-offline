import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);

// Mức OWASP khuyến nghị cho scrypt. Có sẵn trong Node nên không cần biên dịch gì trên Windows.
const PARAMS = { N: 2 ** 17, r: 8, p: 1 };
const KEY_LEN = 32;
const derive = (password, salt, { N, r, p }) =>
  scrypt(password.normalize('NFKC'), salt, KEY_LEN, { N, r, p, maxmem: 256 * N * r });

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, PARAMS);
  const { N, r, p } = PARAMS;
  return ['scrypt', N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [, N, r, p, salt, key] = stored.split('$');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p });
  return timingSafeEqual(actual, Buffer.from(key, 'base64'));
}

// Tài khoản không tồn tại vẫn tốn thời gian như thật, để không dò được tên đăng nhập.
const dummyHash = hashPassword(randomBytes(16).toString('hex'));
export const wasteTime = async (password) => void (await verifyPassword(password, await dummyHash));
