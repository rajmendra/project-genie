import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  name: { type: String, required: true, trim: true, maxlength: 150 },
  planMonths: { type: Number, enum: [1, 2, 3, 6, 12], required: true },
  price: { type: Number, required: true, min: 0, max: 100000000 },
  category: { type: String, enum: ['General Fitness', 'Personal Training', 'Transformation', 'Couple / Group'], required: true },
  features: [{ type: String, maxlength: 200 }],
  platformPlan: { type: mongoose.Schema.Types.ObjectId, ref: 'PlatformPlan' },
  listingAmount: Number,
  backgroundImage: String,
  archivedAt: { type: Date, default: null },
}, { timestamps: true });
schema.index({ partner: 1, branch: 1, archivedAt: 1 });
export default mongoose.model('GymPackage', schema);
