import { Router } from 'express';
import Message from '../models/Message.js';
import protect from '../middleware/auth.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';

const router = Router();

router.get('/', protect, async (req, res) => {
  try {
    const { branch } = req.query;
    const filter = { partner: req.partner._id };
    filter.branch = branchScope(req, branch);
    const messages = await Message.find(filter)
      .populate('branch')
      .populate('partner', 'vendorCode name')
      .sort({ createdAt: -1 });
    res.json(messages);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    const branch = assignedBranch(req);
    const message = await Message.create({
      to: 'Team Genie',
      type: 'email',
      subject: req.body.subject, body: req.body.body, branch: branch._id,
      partner: req.partner._id,
    });
    res.status(201).json(message);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

export default router;
