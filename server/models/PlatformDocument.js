import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  entityType: { type: String, enum: ['outlet', 'expense', 'gym-request'], required: true },
  entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner' },
  category: { type: String, enum: ['business-registration', 'owner-identity', 'receipt', 'pan-card', 'gst-certificate', 'owner-photo'], required: true },
  name: { type: String, required: true, maxlength: 150 },
  mime: { type: String, enum: ['application/pdf', 'image/png', 'image/jpeg'], required: true },
  size: { type: Number, required: true },
  data: { type: Buffer, required: true, select: false },
  status: { type: String, enum: ['submitted', 'verified', 'rejected'], default: 'submitted' },
  reviewNote: { type: String, default: '', maxlength: 1000 },
  uploadedBy: String,
  reviewedBy: String,
  reviewedAt: Date,
}, { timestamps: true });
export default mongoose.model('PlatformDocument', schema);
