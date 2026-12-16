import { Router } from 'express';
import Remittance from '../models/Remittance.js';
import protect from '../middleware/auth.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';
import { dateOnly } from '../services/memberships.js';

const router = Router();

router.get('/', protect, async (req, res) => {
  try {
    const { branch, status, startDate, endDate, search } = req.query;
    const filter = { partner: req.partner._id };
    filter.branch = branchScope(req, branch);
    if (status) filter.status = status;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(`${dateOnly(startDate, 'From date')}T00:00:00Z`);
      if (endDate) filter.date.$lte = new Date(`${dateOnly(endDate, 'To date')}T23:59:59.999Z`);
    }
    if (search) {
      const literal = typeof search === 'string' ? search.slice(0, 250).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
      filter.$or = [
        { invoiceNo: { $regex: literal, $options: 'i' } },
        { memberName: { $regex: literal, $options: 'i' } },
      ];
    }
    const remittances = await Remittance.find(filter).populate('branch').sort({ date: -1 });
    res.json(remittances);
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    assignedBranch(req);
    const remittance = await Remittance.create({ ...req.body, partner: req.partner._id });
    res.status(201).json(remittance);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

export default router;
