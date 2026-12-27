import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  title: { type: String, required: true, maxlength: 150 },
  durationMonths: { type: Number, enum: [1, 2, 3, 6, 12], required: true },
  services: [{ type: String, maxlength: 200 }],
  amount: { type: Number, required: true, min: 0, max: 100000000 },
  listingAmount: { type: Number, required: true, min: 0, max: 100000000 },
  backgroundImage: { type: String, default: '', maxlength: 2000 },
  outlets: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
  proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner' },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'archived'], default: 'pending' },
  reviewNote: { type: String, default: '', maxlength: 1000 },
  reviewedBy: String,
}, { timestamps: true });
export default mongoose.model('PlatformPlan', schema);
