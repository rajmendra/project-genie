import { Router } from 'express';
import mongoose from 'mongoose';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import protect from '../middleware/auth.js';
import { issueMemberAccess } from '../services/memberAccess.js';
import MemberAccess from '../models/MemberAccess.js';
import { availablePackages } from '../services/packageCatalog.js';
import { branchScope } from '../services/branchScope.js';
import { fail, memberDetails, registerMember, renewMember, recordPayment, today } from '../services/memberships.js';

const router = Router();
router.use(protect);
router.use((req, res, next) => {
  const branchId = req.method === 'GET' ? req.query.branch : req.body.branch;
  if (req.method === 'GET' && branchId === 'ALL') { req.memberBranch = { _id: branchScope(req, 'ALL') }; return next(); }
  const branch = req.partner.branches.find((item) => String(item._id) === branchId);
  if (!branch) return res.status(403).json({ message: 'Select a branch belonging to your account.' });
  req.memberBranch = branch;
  next();
});

const scope = (req) => ({ partner: req.partner._id, branch: req.memberBranch._id });
const literalPattern = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const handle = (operation) => async (req, res) => {
  try {
    if (req.params.id && !mongoose.isValidObjectId(req.params.id)) fail('Member not found.', 404);
    await operation(req, res);
  } catch (error) {
    const duplicate = error.code === 11000;
    res.status(duplicate ? 409 : error.status || 400).json({
      message: duplicate ? 'A member with this phone number or transaction reference already exists.' : error.message,
    });
  }
};

router.get('/', handle(async (req, res) => {
  const filter = scope(req);
  const { memberId, memberName } = req.query;
  for (const value of [memberId, memberName]) {
    if (value !== undefined && (typeof value !== 'string' || value.length > 250)) fail('Enter a valid member ID or member name.');
  }
  if (memberId?.trim()) {
    filter.$or = [{ memberCode: new RegExp(`^${literalPattern(memberId.trim())}$`, 'i') }];
    if (mongoose.isValidObjectId(memberId.trim())) filter.$or.push({ _id: new mongoose.Types.ObjectId(memberId.trim()) });
  }
  if (memberName?.trim()) {
    filter.$expr = { $regexMatch: {
      input: { $concat: ['$name', ' ', '$surname'] }, regex: literalPattern(memberName.trim()), options: 'i',
    } };
  }
  const members = await Member.find(filter).populate('currentAdmission').sort({ createdAt: -1 }).lean();
  const day = new Date(`${today()}T00:00:00Z`);
  const activePeriod = { $and: [{ $lte: ['$startDate', day] }, { $gt: ['$endDate', day] }] };
  const balances = await Admission.aggregate([
    { $match: { ...scope(req), member: { $in: members.map((member) => member._id) } } },
    { $group: {
      _id: '$member', balance: { $sum: '$balanceAmount' },
      activeStart: { $max: { $cond: [activePeriod, '$startDate', null] } },
      activeEnd: { $max: { $cond: [activePeriod, '$endDate', null] } },
    } },
  ]);
  const totals = new Map(balances.map((item) => [String(item._id), item]));
  res.json(members.map((member) => {
    const summary = totals.get(String(member._id));
    return {
      ...member, balanceAmount: summary?.balance || 0,
      activeMembership: summary?.activeStart ? { startDate: summary.activeStart, endDate: summary.activeEnd } : null,
      membershipStatus: summary?.activeStart ? 'Active' : member.currentAdmission?.startDate > day ? 'Upcoming' : 'Expired',
    };
  }));
}));

router.get('/packages', availablePackages);
router.get('/:id/app-access', handle(async (req, res) => {
  if (!['owner', 'superadmin'].includes(req.actor.role)) fail('Only the gym owner can manage member access.', 403);
  const member = await Member.findOne({ _id: req.params.id, ...scope(req) });
  if (!member) fail('Member not found.', 404);
  const access = await MemberAccess.findOne({ member: member._id }).select('mustChangePassword updatedAt');
  res.set('Cache-Control', 'no-store'); res.json({ enabled: Boolean(access), mustChangePassword: access?.mustChangePassword || false });
}));
router.post('/:id/app-access', handle(async (req, res) => {
  if (!['owner', 'superadmin'].includes(req.actor.role)) fail('Only the gym owner can manage member access.', 403);
  const member = await Member.findOne({ _id: req.params.id, ...scope(req) });
  if (!member) fail('Member not found.', 404);
  res.set('Cache-Control', 'no-store'); res.status(201).json(await issueMemberAccess(member, req.actor));
}));
router.get('/:id', handle(async (req, res) => {
  const member = await Member.findOne({ _id: req.params.id, ...scope(req) }).populate('currentAdmission').lean();
  if (!member) fail('Member not found.', 404);
  const [memberships, invoices] = await Promise.all([
    Admission.find({ member: member._id, ...scope(req) }).sort({ startDate: -1 }).lean(),
    Invoice.find({ member: member._id, ...scope(req) }).sort({ invoiceDate: -1 }).lean(),
  ]);
  res.json({ member, memberships, invoices });
}));

router.post('/', handle(async (req, res) => {
  res.status(201).json(await registerMember({ payload: req.body, partner: req.partner, branch: req.memberBranch }));
}));

router.put('/:id', handle(async (req, res) => {
  const member = await Member.findOneAndUpdate({ _id: req.params.id, ...scope(req) }, {
    $set: memberDetails(req.body),
  }, { new: true, runValidators: true });
  if (!member) fail('Member not found.', 404);
  res.json(member);
}));

router.post('/:id/renew', handle(async (req, res) => {
  res.status(201).json(await renewMember({ id: req.params.id, payload: req.body, partner: req.partner, branch: req.memberBranch }));
}));

router.post('/:id/payments', handle(async (req, res) => {
  res.status(201).json(await recordPayment({ id: req.params.id, payload: req.body, partner: req.partner, branch: req.memberBranch }));
}));

export default router;
