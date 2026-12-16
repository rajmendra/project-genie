import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  planCode: { type: String, required: true },
  planName: { type: String, required: true },
  monthlyPrice: { type: Number, required: true },
  memberLimit: { type: Number, required: true },
  billingCycle: { type: String, enum: ['Monthly', 'Quarterly', 'Annual'], required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  status: { type: String, enum: ['review'], default: 'review' },
}, { timestamps: true });
schema.index({ partner: 1, branch: 1 }, { unique: true });
export default mongoose.model('CrmSubscription', schema);
