import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    // Chỉ lưu SHA-256 của token: lộ database cũng không dùng lại được phiên.
    tokenHash: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: '' },
    // MongoDB tự xóa khi quá hạn.
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const Session = mongoose.model('Session', sessionSchema);
