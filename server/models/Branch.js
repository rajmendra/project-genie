import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  defaultSlotMinutes: { type: Number, enum: [60, 90], default: 90 },
  location: { type: String, default: '' },
}, { timestamps: true });

export default mongoose.model('Branch', branchSchema);
