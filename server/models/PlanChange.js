import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
const schema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  reference: { type: String, unique: true, default: () => `REVIEW-${randomUUID().slice(0, 12).toUpperCase()}` },
  planCode: { type: String, required: true }, planName: { type: String, required: true },
  billingCycle: { type: String, required: true },
  action: { type: String, enum: ['switch', 'renew'], required: true },
  quotedAmount: { type: Number, required: true },
  amountPaid: { type: Number, default: 0, immutable: true },
  status: { type: String, enum: ['review'], default: 'review' },
  startDate: { type: Date, required: true }, endDate: { type: Date, required: true },
  requestKey: { type: String, unique: true, required: true },
  actorName: { type: String },
}, { timestamps: true });
export default mongoose.model('PlanChange', schema);
