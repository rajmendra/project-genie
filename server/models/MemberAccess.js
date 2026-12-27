import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const schema = new mongoose.Schema({
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member', required: true, unique: true },
  password: { type: String, required: true, select: false },
  tokenVersion: { type: Number, default: 0 },
  mustChangePassword: { type: Boolean, default: true },
  failedAttempts: { type: Number, default: 0 },
  lockedUntil: Date,
  issuedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
}, { timestamps: true });
schema.pre('save', async function () {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
export default mongoose.model('MemberAccess', schema);
