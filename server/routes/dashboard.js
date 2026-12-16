import { Router } from 'express';
import protect from '../middleware/auth.js';
import { branchScope } from '../services/branchScope.js';
import { today } from '../services/memberships.js';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Lead from '../models/Lead.js';
import Expense from '../models/Expense.js';
import Session from '../models/Session.js';
const router = Router();
router.get('/', protect, async (req, res) => {
  try {
    const scope = { partner: req.partner._id, branch: branchScope(req) }; const day = today();
    const canView = (module) => req.actor.role !== 'team' || req.actor.modules.includes(module);
    const start = new Date(`${day}T00:00:00Z`); const month = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
    const from = new Date(start); from.setUTCDate(from.getUTCDate() - 6);
    const [members, active, leads, invoices, expenses, sessions, upcoming] = await Promise.all([
      Member.countDocuments(scope), Admission.distinct('member', { ...scope, member: { $exists: true }, startDate: { $lte: start }, endDate: { $gt: start } }),
      Lead.find(scope).select('leadName phoneNumber status stage followUpDate followUpTime').lean(),
      Invoice.find({ ...scope, invoiceDate: { $gte: new Date(Math.min(month.getTime(), from.getTime())) } }).sort({ invoiceDate: -1 }).lean(),
      Expense.find({ ...scope, status: { $ne: 'deleted' }, date: { $gte: month } }).select('amount').lean(),
      Session.find({ ...scope, status: { $in: ['active', 'near-end', 'overtime'] }, endTime: { $gt: new Date() } }).sort({ endTime: 1 }).lean(),
      Admission.find({ ...scope, endDate: { $gt: start, $lte: new Date(start.getTime() + 7 * 86400000) } }).select('member memberName endDate balanceAmount').sort({ endDate: 1 }).lean(),
    ]);
    const daily = Array.from({ length: 7 }, (_, index) => { const date = new Date(from); date.setUTCDate(date.getUTCDate() + index); const key = date.toISOString().slice(0, 10); return { day: key, amount: invoices.filter((entry) => entry.invoiceDate.toISOString().slice(0, 10) === key).reduce((sum, entry) => sum + entry.amountPaid, 0) }; });
    const activeLeads = leads.filter((lead) => lead.status === 'active'); const enrolled = leads.filter((lead) => lead.status === 'enrolled').length;
    const followUps = activeLeads.filter((lead) => lead.followUpDate.toISOString().slice(0, 10) <= day).sort((a, b) => a.followUpDate - b.followUpDate || a.followUpTime.localeCompare(b.followUpTime));
    res.set('Cache-Control', 'no-store'); res.json({ members, activeMembers: active.length, totalLeads: leads.length,
      monthlyCollection: invoices.filter((entry) => entry.invoiceDate >= month).reduce((sum, entry) => sum + entry.amountPaid, 0),
      monthlyExpenses: expenses.reduce((sum, entry) => sum + entry.amount, 0), conversionRate: leads.length ? Math.round(enrolled / leads.length * 100) : 0,
      daily, sessions, followUps: canView('My Lead Master') ? followUps.slice(0, 8) : [], followUpCount: canView('My Lead Master') ? followUps.length : 0,
      expiring: canView('My Member Master') ? upcoming.slice(0, 8) : [], expiringCount: canView('My Member Master') ? upcoming.length : 0,
      leadPipeline: ['active', 'enrolled', 'closed'].map((status) => ({ status, count: leads.filter((lead) => lead.status === status).length })),
    });
  } catch (error) { res.status(error.status || 500).json({ message: error.message }); }
});
export default router;
