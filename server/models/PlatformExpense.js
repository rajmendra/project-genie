import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  category: { type: String, required: true, maxlength: 100 },
  amount: { type: Number, required: true, min: 0.01, max: 100000000 },
  date: { type: Date, required: true },
  description: { type: String, default: '', maxlength: 2000 },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
  paymentMode: { type: String, enum: ['Cash', 'UPI', 'Card', 'Bank Transfer'], required: true },
  createdBy: String,
  deletedAt: { type: Date, default: null },
  history: [{ amount: Number, category: String, description: String, date: Date, paymentMode: String, editedBy: String, editedAt: { type: Date, default: Date.now } }],
}, { timestamps: true });
export default mongoose.model('PlatformExpense', schema);
