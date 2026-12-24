import mongoose from 'mongoose';

// TẠM THỜI: cấu trúc nhân vật thật chỉ biết được sau khi đọc file SWF.
const characterSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true },
    level: { type: Number, default: 1, min: 1 },
    exp: { type: Number, default: 0, min: 0 },
    gold: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

characterSchema.methods.toPublic = function toPublic() {
  const { id, name, level, exp, gold, createdAt } = this;
  return { id, name, level, exp, gold, createdAt };
};

export const Character = mongoose.model('Character', characterSchema);
