import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  defaultSlotMinutes: { type: Number, enum: [60, 90], default: 90 },
  location: { type: String, default: '' },
  whatsappNumber: { type: String, default: '' },
  latitude: Number,
  longitude: Number,
  altitude: Number,
  gstRegistered: { type: Boolean, default: false },
  gstNumber: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'inactive'], default: 'approved' },
  verificationRequired: { type: Boolean, default: false },
  contactName: { type: String, default: '', maxlength: 120 },
  contactPhone: { type: String, default: '', maxlength: 25 },
  email: { type: String, default: '', lowercase: true, trim: true, maxlength: 250 },
  commissionPercent: { type: Number, default: 0, min: 0, max: 100 },
  reviewNote: { type: String, default: '', maxlength: 1000 },
  qrToken: { type: String },
  qrIssuedAt: Date,
}, { timestamps: true });

export default mongoose.model('Branch', branchSchema);
