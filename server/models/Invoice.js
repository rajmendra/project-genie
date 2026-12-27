import mongoose from 'mongoose';

const invoiceSchema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead' },
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', index: true },
  admission: { type: mongoose.Schema.Types.ObjectId, ref: 'Admission', required: true },
  invoiceNo: { type: String, required: true, unique: true },
  gymName: { type: String, required: true },
  memberName: { type: String, required: true },
  phoneNumber: { type: String, default: '' },
  membershipType: { type: String, required: true },
  amountPaid: { type: Number, required: true },
  platformCommissionPercent: { type: Number, min: 0, max: 100 },
  balanceAmount: { type: Number, default: 0 },
  totalAmount: { type: Number },
  discount: { type: Number, default: 0 },
  paidTotal: { type: Number },
  startDate: { type: Date },
  endDate: { type: Date },
  paymentEstimatedDate: { type: Date, default: null },
  kind: { type: String, enum: ['initial', 'renewal', 'payment'], default: 'initial' },
  requestKey: { type: String, unique: true, sparse: true },
  memberCode: { type: String },
  branchName: { type: String },
  paymentRemark: { type: String, default: '' },
  paymentMode: { type: String, required: true },
  invoiceDate: { type: Date, default: Date.now },
}, { timestamps: true });

export default mongoose.model('Invoice', invoiceSchema);
