import mongoose from 'mongoose';
import { Character } from '../models/character.model.js';
import { Session } from '../models/session.model.js';
import { User } from '../models/user.model.js';

// Bọc mọi toán tử $ lạ trong bộ lọc thành $eq, chặn NoSQL injection.
// Truy vấn nào cố ý dùng toán tử phải gọi mongoose.trusted().
mongoose.set('sanitizeFilter', true);

export async function connectDb(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoIndex: false });
  // Chờ index xong, vì tính duy nhất của username và tên nhân vật dựa vào index.
  // syncIndexes còn sửa index do bản cũ để lại, init() thì sẽ báo lỗi.
  for (const model of [User, Session, Character]) await model.syncIndexes();
}

export const disconnectDb = () => mongoose.disconnect();

export async function pingDb() {
  if (mongoose.connection.readyState !== 1) return false;
  try {
    await mongoose.connection.db.admin().command({ ping: 1 }, { timeoutMS: 2000 });
    return true;
  } catch {
    return false;
  }
}
