import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { PORTAL_MODULES, DESIGNATIONS } from '../config/portal.js';

const schema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true, index: true },
  staffCode: { type: String, unique: true, default: () => `TM-${randomUUID().slice(0, 8).toUpperCase()}` },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  contact: { type: String, required: true, maxlength: 25 },
  whatsapp: { type: String, required: true, maxlength: 25 },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 250 },
  designation: { type: String, enum: DESIGNATIONS, required: true },
  salary: { type: Number, default: null, min: 0, max: 100000000 },
  branches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true }],
  modules: [{ type: String, enum: PORTAL_MODULES }],
  modulePermissions: [{ _id: false, module: { type: String, enum: PORTAL_MODULES }, create: Boolean, edit: Boolean, delete: Boolean }],
  password: { type: String, required: true, select: false },
  tokenVersion: { type: Number, default: 0 },
  deletedAt: { type: Date, default: null },
}, { timestamps: true });
schema.index({ partner: 1, email: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } });
schema.pre('save', async function () {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12);
});
schema.methods.matchPassword = function (password) { return bcrypt.compare(password, this.password); };
export default mongoose.model('TeamMember', schema);
