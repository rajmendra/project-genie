import { Router } from 'express';
import Expense from '../models/Expense.js';
import protect from '../middleware/auth.js';
import { assignedBranch, branchScope } from '../services/branchScope.js';
import { fail, dateOnly, PAYMENT_MODES } from '../services/memberships.js';
const router = Router(); router.use(protect);
const handle = (operation) => async (req, res) => { try { await operation(req, res); } catch (error) { res.status(error.status || 400).json({ message: error.message }); } };
function details(body, previous = {}) {
  const value = { ...previous, ...body }; const amount = Number(value.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > .00001) fail('Enter a positive amount with up to two decimal places.');
  if (!['Rent', 'Salary', 'Utilities', 'Equipment', 'Marketing', 'Maintenance', 'Other'].includes(value.category) || !PAYMENT_MODES.includes(value.paymentMode)) fail('Choose a valid category and payment mode.');
  const result = { category: value.category, paymentMode: value.paymentMode, amount, date: dateOnly(String(value.date || new Date().toISOString()).slice(0, 10), 'Expense date') };
  for (const key of ['subCategory', 'description']) {
    result[key] = typeof value[key] === 'string' ? value[key].trim() : '';
    if (result[key].length > 2000) fail('Description is too long.');
  }
  return result;
}
router.get('/', handle(async (req, res) => {
  const filter = { partner: req.partner._id, branch: branchScope(req), status: { $ne: 'deleted' } };
  if (['pending', 'approved', 'rejected'].includes(req.query.status)) filter.status = req.query.status;
  res.json(await Expense.find(filter).populate('branch').sort({ date: -1 }));
}));
router.post('/', handle(async (req, res) => {
  const branch = assignedBranch(req);
  res.status(201).json(await Expense.create({ ...details(req.body), partner: req.partner._id, branch: branch._id }));
}));
router.put('/:id', handle(async (req, res) => {
  const expense = await Expense.findOne({ _id: req.params.id, partner: req.partner._id, branch: branchScope(req), status: { $ne: 'deleted' } });
  if (!expense) fail('Expense not found.', 404);
  if (req.body.branch && String(expense.branch) !== req.body.branch) fail('An expense cannot be moved to another gym.');
  const next = details(req.body, { ...expense.toObject(), date: expense.date?.toISOString().slice(0, 10) });
  expense.editHistory.push({ previousAmount: expense.amount, newAmount: next.amount, previousCategory: expense.category, newCategory: next.category, editedBy: req.actor.name });
  Object.assign(expense, next); await expense.save(); res.json(expense);
}));
router.delete('/:id', handle(async (req, res) => {
  const expense = await Expense.findOneAndUpdate({ _id: req.params.id, partner: req.partner._id, branch: branchScope(req), status: { $ne: 'deleted' } }, { $set: { status: 'deleted' } }, { new: true });
  if (!expense) fail('Expense not found.', 404); res.json({ message: 'Expense deleted. Audit history is retained.' });
}));
export default router;
