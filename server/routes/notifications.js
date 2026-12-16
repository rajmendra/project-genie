import { Router } from 'express';
import Notification from '../models/Notification.js';
import protect from '../middleware/auth.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';
import { operationReference } from '../services/walletLedger.js';

const router = Router();

router.get('/', protect, async (req, res) => {
  try {
    const { branch, type } = req.query;
    const filter = { partner: req.partner._id, branch: branchScope(req, branch) };
    if (type) filter.type = type;
    const notifications = await Notification.find(filter).populate('branch').sort({ createdAt: -1 });
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/:id', protect, async (req, res) => {
  try {
    const notification = await Notification.findOne({
      _id: req.params.id,
      partner: req.partner._id,
      branch: branchScope(req),
    }).populate('branch');
    if (!notification) return res.status(404).json({ message: 'Not found' });
    res.json(notification);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.patch('/:id/read', protect, async (req, res) => {
  try {
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.id, partner: req.partner._id, branch: branchScope(req) },
      { isRead: true },
      { new: true }
    );
    if (!notification) return res.status(404).json({ message: 'Not found' });
    res.json(notification);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    const branch = assignedBranch(req); operationReference(req.body.requestKey);
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    if (!title || title.length > 150 || !message || message.length > 5000 || !['low', 'medium', 'high'].includes(req.body.priority)) return res.status(400).json({ message: 'Enter a title, message and valid priority.' });
    const previous = await Notification.findOne({ requestKey: req.body.requestKey });
    if (previous) {
      if (String(previous.partner) !== String(req.partner._id) || String(previous.branch) !== String(branch._id) || previous.title !== title || previous.message !== message || previous.priority !== req.body.priority) return res.status(409).json({ message: 'Reference already used for another notification.' });
      return res.json(previous);
    }
    res.status(201).json(await Notification.create({ partner: req.partner._id, branch: branch._id, title, message, priority: req.body.priority, type: 'team', createdBy: req.actor.name, requestKey: req.body.requestKey }));
  } catch (error) { res.status(error.status || 400).json({ message: error.message }); }
});

export default router;
