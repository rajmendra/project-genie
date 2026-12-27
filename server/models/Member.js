import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const memberSchema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  memberCode: { type: String, default: () => `GF-${randomUUID().slice(0, 8).toUpperCase()}`, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  surname: { type: String, trim: true, default: '', maxlength: 120 },
  phoneNumber: { type: String, default: '' },
  phoneDigits: { type: String, default: '' },
  whatsappNumber: { type: String, default: '' },
  email: { type: String, default: '' },
  documentRef: { type: String, default: '', maxlength: 120 },
  address: { type: String, default: '', maxlength: 1000 },
  status: { type: String, enum: ['active', 'blocked'], default: 'active' },
  blockReason: { type: String, default: '', maxlength: 1000 },
  pinCode: { type: String, default: '', maxlength: 20 },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead' },
  currentAdmission: { type: mongoose.Schema.Types.ObjectId, ref: 'Admission' },
}, { timestamps: true });

memberSchema.index({ partner: 1, branch: 1, phoneDigits: 1 }, {
  unique: true,
  partialFilterExpression: { phoneDigits: { $gt: '' } },
});
memberSchema.index({ partner: 1, branch: 1, createdAt: -1 });
memberSchema.index({ partner: 1, lead: 1 }, { unique: true, partialFilterExpression: { lead: { $type: 'objectId' } } });

export default mongoose.model('Member', memberSchema);
