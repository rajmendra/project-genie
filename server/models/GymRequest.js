import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true, index: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  gymName: { type: String, required: true, maxlength: 150 },
  location: { type: String, required: true, maxlength: 500 },
  contactName: { type: String, required: true, maxlength: 120 },
  contactPhone: { type: String, required: true, maxlength: 25 },
  email: { type: String, required: true, maxlength: 250 },
  note: { type: String, maxlength: 2000 },
  requestedBy: { type: String, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  reviewNote: { type: String, default: '' },
  reviewedBy: { type: String }, reviewedAt: Date,
  approvedBranch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch' },
  requestKey: { type: String, required: true, unique: true },
}, { timestamps: true });
export default mongoose.model('GymRequest', schema);
