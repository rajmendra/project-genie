import { Router } from 'express';
import Message from '../models/Message.js';
import protect from '../middleware/auth.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';
import { handle, objectId, text } from '../services/platformValidation.js';
import { fail } from '../services/memberships.js';

const router = Router();

router.get('/', protect, async (req, res) => {
  try {
    const { branch } = req.query;
    const filter = { partner: req.partner._id };
    filter.branch = req.partner.branches.length ? branchScope(req, branch) : null;
    const messages = await Message.find(filter)
      .populate('branch')
      .populate('partner', 'vendorCode name')
      .sort({ createdAt: -1 });
    res.json(messages.map((entry) => { const message = entry.toObject(); message.remarks = (message.remarks || []).filter((remark) => !remark.internal); return message; }));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    const branch = req.partner.branches.length ? assignedBranch(req) : null;
    const message = await Message.create({
      to: 'Team Genie',
      type: 'email',
      subject: text(req.body.subject, 'subject', 200, true), body: text(req.body.body, 'message', 4000, true), branch: branch?._id || null,
      partner: req.partner._id,
      createdBy: req.actor.name, creatorRole: req.actor.role,
    });
    res.status(201).json(message);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/:id/replies', protect, handle(async (req, res) => {
  const filter = { _id: objectId(req.params.id), partner: req.partner._id, branch: req.partner.branches.length ? branchScope(req) : null };
  const ticket = await Message.findOneAndUpdate(filter, { $set: { ticketStatus: 'open', actionByTeamGenie: 'Pending' }, $push: { remarks: { text: text(req.body.text, 'reply', 4000, true), internal: false, author: req.actor.name } } }, { new: true });
  if (!ticket) fail('Support query not found.', 404);
  const result = ticket.toObject(); result.remarks = result.remarks.filter((remark) => !remark.internal); res.json(result);
}));

export default router;
