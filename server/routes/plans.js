import { Router } from 'express';
import mongoose from 'mongoose';
import protect from '../middleware/auth.js';
import GymPackage from '../models/GymPackage.js';
import Admission from '../models/Admission.js';
import CrmSubscription from '../models/CrmSubscription.js';
import PlanChange from '../models/PlanChange.js';
import { CRM_PLANS, CYCLES } from '../config/crmPlans.js';
import { addMonths, today, fail } from '../services/memberships.js';
import { operationReference } from '../services/walletLedger.js';

const router = Router(); router.use(protect);
const handle = (operation) => async (req, res) => {
  try { await operation(req, res); }
  catch (error) { res.status(error.code === 11000 ? 409 : error.status || 400).json({ message: error.code === 11000 ? 'This operation has already been recorded. Refresh the page.' : error.message }); }
};
const branchFor = (req) => {
  const id = req.query.branch || req.body?.branch;
  const branch = req.partner.branches.find((branch) => String(branch._id) === id);
  if (!branch) fail('Select an assigned branch.', 403); return branch;
};
const activeFilter = (partner, branch) => ({ partner, branch, startDate: { $lte: new Date(`${today()}T00:00:00Z`) }, endDate: { $gt: new Date(`${today()}T00:00:00Z`) }, member: { $exists: true } });
const packagePayload = (body) => {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 150) fail('Enter a package title of up to 150 characters.');
  const planMonths = Number(body.planMonths); if (![1, 2, 3, 6, 12].includes(planMonths)) fail('Select a supported package duration.');
  const price = Number(body.price);
  if (body.price === '' || body.price == null || !Number.isFinite(price) || price < 0 || price > 100000000 || Math.abs(price * 100 - Math.round(price * 100)) > .00001) fail('Enter a valid package fee.');
  if (!['General Fitness', 'Personal Training', 'Transformation', 'Couple / Group'].includes(body.category)) fail('Select a valid package category.');
  const features = Array.isArray(body.features) ? body.features.map((value) => typeof value === 'string' ? value.trim() : '').filter(Boolean) : [];
  if (features.length > 30 || features.some((value) => value.length > 200)) fail('Use up to 30 benefits of 200 characters each.');
  return { name, planMonths, price, category: body.category, features };
};
router.get('/panel', handle(async (req, res) => {
  const branch = branchFor(req); const scope = { partner: req.partner._id, branch: branch._id };
  const [packages, subscription, history, activeIds, enrollmentCounts] = await Promise.all([
    GymPackage.find({ ...scope, archivedAt: null }).sort({ createdAt: -1 }).lean(),
    CrmSubscription.findOne(scope).lean(), PlanChange.find(scope).sort({ createdAt: -1 }).lean(),
    Admission.distinct('member', activeFilter(req.partner._id, branch._id)),
    Admission.aggregate([{ $match: activeFilter(req.partner._id, branch._id) }, { $group: { _id: { package: '$package', member: '$member' } } }, { $group: { _id: '$_id.package', count: { $sum: 1 } } }]),
  ]);
  const counts = new Map(enrollmentCounts.map((item) => [String(item._id), item.count]));
  res.set('Cache-Control', 'no-store');
  res.json({ branch, gymName: req.partner.name, reviewMode: true, catalogue: CRM_PLANS, subscription, history,
    activeMembers: activeIds.length, packages: packages.map((plan) => ({ ...plan, activeEnrolled: counts.get(String(plan._id)) || 0 })),
  });
}));
router.post('/packages', handle(async (req, res) => {
  const branch = branchFor(req);
  res.status(201).json(await GymPackage.create({ ...packagePayload(req.body), partner: req.partner._id, branch: branch._id }));
}));
router.put('/packages/:id', handle(async (req, res) => {
  const branch = branchFor(req); if (!mongoose.isValidObjectId(req.params.id)) fail('Package not found.', 404);
  if (await GymPackage.exists({ _id: req.params.id, partner: req.partner._id, platformPlan: { $exists: true, $ne: null } })) fail('This plan is managed by Super Admin. Submit a new proposal from the outlet.', 403);
  const plan = await GymPackage.findOneAndUpdate({ _id: req.params.id, partner: req.partner._id, branch: branch._id, archivedAt: null }, { $set: packagePayload(req.body) }, { new: true, runValidators: true });
  if (!plan) fail('Package not found.', 404); res.json(plan);
}));
router.delete('/packages/:id', handle(async (req, res) => {
  const branch = branchFor(req); if (!mongoose.isValidObjectId(req.params.id)) fail('Package not found.', 404);
  if (await GymPackage.exists({ _id: req.params.id, partner: req.partner._id, platformPlan: { $exists: true, $ne: null } })) fail('This plan is managed by Super Admin.', 403);
  const plan = await GymPackage.findOneAndUpdate({ _id: req.params.id, partner: req.partner._id, branch: branch._id, archivedAt: null }, { $set: { archivedAt: new Date() } }, { new: true });
  if (!plan) fail('Package not found.', 404); res.json({ message: 'Package archived. Existing memberships and invoices are retained.' });
}));
router.post('/subscription', handle(async (req, res) => {
  const branch = branchFor(req); operationReference(req.body.requestKey);
  const plan = CRM_PLANS.find((plan) => plan.code === req.body.planCode); const cycle = CYCLES[req.body.billingCycle];
  if (!plan || !cycle || !['switch', 'renew'].includes(req.body.action)) fail('Select a valid review plan and billing cycle.');
  const scope = { partner: req.partner._id, branch: branch._id };
  const result = await mongoose.connection.transaction(async (session) => {
    const previous = await PlanChange.findOne({ requestKey: req.body.requestKey }).session(session);
    if (previous) {
      if (String(previous.partner) !== String(req.partner._id) || String(previous.branch) !== String(branch._id) || previous.planCode !== plan.code || previous.billingCycle !== req.body.billingCycle || previous.action !== req.body.action) fail('This reference was already used for another plan change.', 409);
      return previous;
    }
    const active = await Admission.distinct('member', activeFilter(req.partner._id, branch._id)).session(session);
    if (active.length > plan.memberLimit) fail('This review plan has insufficient capacity for the active members.');
    const current = await CrmSubscription.findOne(scope).session(session);
    if (req.body.action === 'renew' && (!current || current.planCode !== plan.code)) fail('Choose the current review plan to renew it.');
    const startDate = req.body.action === 'renew' && current.endDate.toISOString().slice(0, 10) > today() ? current.endDate.toISOString().slice(0, 10) : today();
    const endDate = addMonths(startDate, cycle.months);
    await CrmSubscription.findOneAndUpdate(scope, { $set: { planCode: plan.code, planName: plan.name, monthlyPrice: plan.price, memberLimit: plan.memberLimit, billingCycle: req.body.billingCycle, startDate, endDate, status: 'review' } }, { upsert: true, new: true, session, runValidators: true });
    const [change] = await PlanChange.create([{ ...scope, requestKey: req.body.requestKey, planCode: plan.code, planName: plan.name, billingCycle: req.body.billingCycle, action: req.body.action,
      startDate, endDate, quotedAmount: Math.round(plan.price * cycle.months * cycle.multiplier), amountPaid: 0, status: 'review', actorName: req.actor.name,
    }], { session });
    return change;
  });
  res.status(201).json({ change: result, reviewMode: true, message: 'Review plan saved. No payment was taken.' });
}));
export default router;
