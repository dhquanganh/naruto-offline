import mongoose from 'mongoose';

const characterSchema = new mongoose.Schema(
  {
    // Mỗi tài khoản một nhân vật, giống client gốc.
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: { type: String, required: true, unique: true },
    heroId: { type: Number, required: true },
    sex: { type: Number, enum: [0, 1], required: true },
    level: { type: Number, default: 1, min: 1 },
    exp: { type: Number, default: 0, min: 0 },
    gold: { type: Number, default: 0, min: 0 },
    silver: { type: Number, default: 0, min: 0 },
    mapId: { type: Number, default: 1 },
    position: {
      type: new mongoose.Schema({ x: Number, y: Number }, { _id: false }),
      default: undefined,
    },
  },
  { timestamps: true },
);

characterSchema.methods.toPublic = function toPublic() {
  const { id, name, heroId, sex, level, exp, gold, silver, createdAt } = this;
  return { id, name, heroId, sex, level, exp, gold, silver, createdAt };
};

export const Character = mongoose.model('Character', characterSchema);
