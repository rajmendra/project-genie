import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', index: true },
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member' },
  memberId: { type: String, required: true },
  memberName: { type: String, required: true },
  memberType: { type: String, enum: ['Online', 'Offline'], default: 'Offline' },
  source: { type: String, enum: ['manual-qr', 'legacy'], default: 'legacy' },
  slotMinutes: { type: Number, enum: [60, 90] },
  requestKey: { type: String, unique: true, sparse: true },
  checkedInBy: { type: mongoose.Schema.Types.ObjectId },
  completedAt: { type: Date },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  sessionType: { type: String, enum: ['PT', 'Group', 'Open'], default: 'PT' },
  startTime: { type: Date, required: true },
  endTime: { type: Date, required: true },
  trainer: { type: String },
  status: { type: String, enum: ['active', 'completed', 'overtime', 'near-end'], default: 'active' },
  overtimeMinutes: { type: Number, default: 0 },
}, { timestamps: true });

sessionSchema.index({ partner: 1, branch: 1, memberId: 1, memberType: 1 }, {
  unique: true, partialFilterExpression: { status: 'active', source: 'manual-qr' },
});
sessionSchema.index({ partner: 1, branch: 1, endTime: 1 });

export default mongoose.model('Session', sessionSchema);
