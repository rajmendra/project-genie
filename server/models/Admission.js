import mongoose from 'mongoose';

const admissionSchema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead' },
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', index: true },
  package: { type: mongoose.Schema.Types.ObjectId, ref: 'GymPackage', index: true },
  packageSnapshot: { name: String, category: String, price: Number, planMonths: Number, features: [String] },
  memberName: { type: String, required: true },
  phoneNumber: { type: String, default: '' },
  membershipType: { type: String, required: true },
  packageName: { type: String, required: true },
  membershipDuration: { type: String, required: true },
  planMonths: { type: Number },
  planType: { type: String, enum: ['calendar', 'custom'], default: 'calendar' },
  kind: { type: String, enum: ['initial', 'renewal'], default: 'initial' },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  totalAmount: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  paidAmount: { type: Number, required: true },
  balanceAmount: { type: Number, default: 0 },
  paymentEstimatedDate: { type: Date, default: null },
  paymentMode: { type: String, enum: ['Cash', 'UPI', 'Card', 'Bank Transfer'], default: 'Cash' },
  paymentRemark: { type: String },
}, { timestamps: true });

export default mongoose.model('Admission', admissionSchema);
