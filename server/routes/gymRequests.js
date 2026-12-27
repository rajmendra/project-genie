import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import protect from '../middleware/auth.js';
import GymRequest from '../models/GymRequest.js';
import Branch from '../models/Branch.js';
import Partner from '../models/Partner.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';
import { fail } from '../services/memberships.js';
import { operationReference } from '../services/walletLedger.js';
const router = Router(); router.use(protect);
const handle = (fn) => async (req, res) => { try { await fn(req, res); } catch (error) { res.status(error.status || (error.code === 11000 ? 409 : 400)).json({ message: error.message }); } };
const admin = (req, res, next) => req.actor.role === 'superadmin' ? next() : res.status(403).json({ message: 'Super Admin access required.' });
router.get('/admin', admin, handle(async (req, res) => {
  res.json(await GymRequest.find({}).populate('partner', 'name vendorCode').populate('approvedBranch', 'name code').sort({ createdAt: -1 }).lean());
}));
router.patch('/admin/:id', admin, handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail('Request not found.', 404);
  if (!['approved', 'rejected'].includes(req.body.status)) fail('Choose approve or reject.');
  const reviewNote = typeof req.body.reviewNote === 'string' ? req.body.reviewNote.trim() : '';
  if (reviewNote.length > 1000 || (req.body.status === 'rejected' && !reviewNote)) fail('Enter a review note (required for rejection).');
  const result = await mongoose.connection.transaction(async (session) => {
    const request = await GymRequest.findById(req.params.id).session(session);
    if (!request) fail('Request not found.', 404);
    if (request.status !== 'pending') fail('This request has already been reviewed.', 409);
    if (req.body.status === 'approved') {
      const [branch] = await Branch.create([{ name: request.gymName, location: request.location, contactName: request.contactName, contactPhone: request.contactPhone, email: request.email, code: `GYM-${randomUUID().slice(0, 8).toUpperCase()}`, status: 'pending', verificationRequired: true }], { session });
      await Partner.updateOne({ _id: request.partner }, { $addToSet: { branches: branch._id } }, { session });
      request.approvedBranch = branch._id;
    }
    request.status = req.body.status; request.reviewNote = reviewNote; request.reviewedBy = req.actor.name; request.reviewedAt = new Date();
    await request.save({ session }); return request;
  });
  res.json(result);
}));
router.get('/', handle(async (req, res) => {
  const branch = branchScope(req); const scope = req.actor.role === 'owner' ? { $or: [{ branch }, { branch: null }] } : { branch };
  res.json(await GymRequest.find({ partner: req.partner._id, ...scope }).populate('approvedBranch', 'name code').sort({ createdAt: -1 }).lean());
}));
router.post('/', handle(async (req, res) => {
  const branch = req.partner.branches.length ? assignedBranch(req) : null; operationReference(req.body.requestKey);
  const details = {};
  for (const [field, limit] of [['gymName', 150], ['location', 500], ['contactName', 120], ['contactPhone', 25], ['email', 250], ['note', 2000]]) {
    details[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : '';
    if ((field !== 'note' && !details[field]) || details[field].length > limit) fail(`Enter a valid ${field}.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) || !/^\+?[\d\s()-]{7,25}$/.test(details.contactPhone)) fail('Enter valid contact details.');
  const previous = await GymRequest.findOne({ requestKey: req.body.requestKey });
  if (previous) {
    if (String(previous.partner) !== String(req.partner._id) || String(previous.branch || '') !== String(branch?._id || '') || Object.keys(details).some((key) => previous[key] !== details[key])) fail('Reference already used for another request.', 409);
    return res.json(previous);
  }
  res.status(201).json(await GymRequest.create({ ...details, partner: req.partner._id, branch: branch?._id || null, requestKey: req.body.requestKey, requestedBy: req.actor.name }));
}));
export default router;
