import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import protect from '../middleware/auth.js';
import { recordLedgerEntry, reject } from '../services/walletLedger.js';
const router = Router();
const filterFor = (req, branch) => {
  if (branch && !req.partner.branches.some((item) => String(item._id) === branch)) reject('Branch access denied.', 403);
  return { partner: req.partner._id, branch: branch || { $in: req.partner.branches.map((item) => item._id) } };
};
router.get('/balance', protect, async (req, res) => {
  try { res.json(await Wallet.find(filterFor(req, req.query.branch)).populate('branch')); }
  catch (error) { res.status(error.status || 500).json({ message: error.message }); }
});
router.get('/history', protect, async (req, res) => {
  try { res.json(await WalletTransaction.find(filterFor(req, req.query.branch)).populate('branch').sort({ createdAt: -1 })); }
  catch (error) { res.status(error.status || 500).json({ message: error.message }); }
});
router.post('/add-money', protect, async (req, res) => {
  try {
    const { branch, amount, description } = req.body;
    filterFor(req, branch); if (!branch) reject('Select an assigned branch.');
    const result = await recordLedgerEntry({ partner: req.partner._id, branch, type: 'credit', amount,
      description: typeof description === 'string' ? description.trim().slice(0, 500) || 'Manual wallet recharge' : 'Manual wallet recharge',
      category: 'Prepaid Recharge', actorName: req.actor.name, operationKey: req.body.requestKey || randomUUID(), recordedManually: true,
    });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 400).json({ message: error.message }); }
});
export default router;
