import mongoose from 'mongoose';

export const ROLES = ['user', 'admin'];

const userSchema = new mongoose.Schema(
  {
    // Luôn lưu chữ thường (chuẩn hóa ở validators.js).
    username: { type: String, required: true, unique: true },
    // select: false để không vô tình trả hash ra ngoài.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'user' },
    disabled: { type: Boolean, default: false },
  },
  { timestamps: true },
);

userSchema.methods.toPublic = function toPublic() {
  return {
    id: this.id,
    username: this.username,
    role: this.role,
    disabled: this.disabled,
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
