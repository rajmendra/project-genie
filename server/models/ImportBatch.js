import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  entity: { type: String, enum: ['owners', 'users'], required: true },
  rows: [{ row: Number, values: mongoose.Schema.Types.Mixed, errors: [String] }],
  status: { type: String, enum: ['preview', 'committed'], default: 'preview' },
  result: mongoose.Schema.Types.Mixed,
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });
export default mongoose.model('ImportBatch', schema);
