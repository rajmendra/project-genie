import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const partnerSchema = new mongoose.Schema({
  vendorCode: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['partner', 'superadmin'], default: 'partner' },
  email: { type: String, lowercase: true, trim: true, maxlength: 250 },
  phone: { type: String, trim: true, maxlength: 25 },
  remark: { type: String, default: '', maxlength: 2000 },
  status: { type: String, enum: ['pending', 'active', 'denied', 'blocked', 'deleted'], default: 'active' },
  statusReason: { type: String, default: '', maxlength: 1000 },
  tokenVersion: { type: Number, default: 0 },
  branches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch' }],
}, { timestamps: true });
partnerSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $gt: '' } } });

partnerSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

partnerSchema.methods.matchPassword = async function (entered) {
  return bcrypt.compare(entered, this.password);
};

export default mongoose.model('Partner', partnerSchema);
