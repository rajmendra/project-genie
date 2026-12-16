import { Router } from 'express';
import protect from '../middleware/auth.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import TeamMember from '../models/TeamMember.js';
import Member from '../models/Member.js';
import { recordLedgerEntry, operationReference, reject } from '../services/walletLedger.js';
const router = Router(); router.use(protect);
const handle = (operation) => async (req, res) => { try { await operation(req, res); } catch (error) { res.status(error.status || 400).json({ message: error.message }); } };
const selected = (req) => {
  const id = req.query.branch || req.body?.branch || 'ALL';
  if (id === 'ALL') return req.partner.branches;
  const branch = req.partner.branches.find((branch) => String(branch._id) === id);
  if (!branch) reject('Branch access denied.', 403); return [branch];
};
async function directory(req, withFinance) {
  const branches = selected(req); const ids = branches.map((branch) => branch._id); const scope = { partner: req.partner._id, branch: { $in: ids } };
  const [wallets, managers, memberCount, teamCount] = await Promise.all([
    withFinance ? Wallet.find(scope).lean() : [], TeamMember.find({ partner: req.partner._id, deletedAt: null, designation: 'Branch Manager', branches: { $in: ids } }).select('name branches').lean(),
    Member.countDocuments(scope), TeamMember.countDocuments({ partner: req.partner._id, deletedAt: null, branches: { $in: ids } }),
  ]);
  return { branches: branches.map((branch) => ({
    _id: branch._id, name: branch.name, code: branch.code, location: branch.location || '', createdAt: branch.createdAt,
    manager: managers.filter((manager) => manager.branches.some((id) => String(id) === String(branch._id))).map((manager) => manager.name).join(', '),
    balance: withFinance ? wallets.filter((wallet) => String(wallet.branch) === String(branch._id)).reduce((sum, wallet) => sum + wallet.balance, 0) : null,
  })), memberCount, teamCount };
}
router.get('/panel', handle(async (req, res) => {
  const data = await directory(req, true); const ids = data.branches.map((branch) => branch._id);
  const transactions = await WalletTransaction.find({ partner: req.partner._id, branch: { $in: ids } }).sort({ createdAt: -1, _id: -1 }).lean();
  const timeZone = process.env.BUSINESS_TIME_ZONE || 'Asia/Kolkata';
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  res.set('Cache-Control', 'no-store');
  res.json({ ...data, gymName: req.partner.name, actorName: req.actor.name, role: req.actor.role, timeZone,
    canOperate: true, transactions: transactions.map((entry) => ({ ...entry, day: formatter.format(entry.createdAt), category: entry.category || (entry.type === 'debit' ? 'Paid Activity Deduction' : 'Prepaid Recharge'), signedAmount: entry.type === 'debit' ? -entry.amount : entry.amount })),
  });
}));
router.get('/branches', handle(async (req, res) => {
  res.json({ ...(await directory(req, false)), gymName: req.partner.name, actorName: req.actor.name, role: req.actor.role, transactions: [], canOperate: false });
}));
router.post('/transactions', handle(async (req, res) => {
  const branch = selected(req); if (branch.length !== 1 || !req.body.branch || req.body.branch === 'ALL') reject('Select one assigned branch.');
  const category = req.body.category;
  if (!['Prepaid Recharge', 'Paid Activity Deduction'].includes(category)) reject('Only recharge and paid-activity records are available in the partner console.', 403);
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  if (!description || description.length > 500) reject('Enter an activity or confirmed-payment reference of up to 500 characters.');
  operationReference(req.body.requestKey);
  const result = await recordLedgerEntry({ partner: req.partner._id, branch: branch[0]._id, type: category === 'Prepaid Recharge' ? 'credit' : 'debit',
    amount: req.body.amount, category, description, actorName: req.actor.name, operationKey: req.body.requestKey, recordedManually: true,
  });
  res.status(201).json({ ...result, message: 'Manual ledger entry recorded. No external payment was processed.' });
}));
export default router;
