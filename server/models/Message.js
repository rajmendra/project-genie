import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  partner: { type: mongoose.Schema.Types.ObjectId, ref: 'Partner', required: true },
  member: { type: mongoose.Schema.Types.ObjectId, ref: 'Member' },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
  to: { type: String, required: true },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  type: { type: String, enum: ['sms', 'email', 'whatsapp'], default: 'sms' },
  status: { type: String, enum: ['sent', 'delivered', 'failed'], default: 'sent' },
  actionByTeamGenie: { type: String, default: 'Pending' },
  ticketStatus: { type: String, enum: ['open', 'in-progress', 'resolved'], default: 'open' },
  createdBy: String,
  creatorRole: String,
  remarks: [{ text: { type: String, maxlength: 4000 }, internal: { type: Boolean, default: false }, author: String, createdAt: { type: Date, default: Date.now } }],
}, { timestamps: true });

export default mongoose.model('Message', messageSchema);
