import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import protect from '../middleware/auth.js';
import GymRequest from '../models/GymRequest.js';
import Branch from '../models/Branch.js';
import Partner from '../models/Partner.js';
import PlatformDocument from '../models/PlatformDocument.js';
import { decodeDocument } from '../services/outlets.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';
import { fail } from '../services/memberships.js';
import { operationReference } from '../services/walletLedger.js';
const router = Router(); router.use(protect);
const handle = (fn) => async (req, res) => { try { await fn(req, res); } catch (error) { res.status(error.status || (error.code === 11000 ? 409 : 400)).json({ message: error.message }); } };
const admin = (req, res, next) => req.actor.role === 'superadmin' ? next() : res.status(403).json({ message: 'Super Admin access required.' });
const requiredDocuments = ['owner-identity', 'pan-card', 'owner-photo', 'business-registration'];
async function requestFor(req) {
  if (!mongoose.isValidObjectId(req.params.id)) fail('Request not found.', 404);
  const request = await GymRequest.findOne({ _id: req.params.id, ...(req.actor.role === 'superadmin' ? {} : { partner: req.partner._id }) });
  if (!request || !['owner', 'superadmin'].includes(req.actor.role)) fail('Request access denied.', 403);
  return request;
}
router.get('/:id/documents', handle(async (req, res) => {
  const request = await requestFor(req);
  res.set('Cache-Control', 'private, no-store');
  res.json(await PlatformDocument.find({ entityType: request.approvedBranch ? 'outlet' : 'gym-request', entityId: request.approvedBranch || request._id }).sort({ createdAt: -1 }).lean());
}));
router.post('/:id/documents', admin, handle(async (req, res) => {
  const request = await requestFor(req);
  if (request.status !== 'pending') fail('Only pending requests accept uploads.', 409);
  if (![...requiredDocuments, 'gst-certificate'].includes(req.body.category)) fail('Choose a valid document category.');
  const file = decodeDocument(req.body);
  if (req.body.category === 'owner-photo' && file.mime === 'application/pdf') fail('Owner photo must be JPG or PNG.');
  const document = await PlatformDocument.create({ ...file, entityType: 'gym-request', entityId: request._id, partner: request.partner, category: req.body.category, uploadedBy: req.actor.name });
  const result = document.toObject(); delete result.data; res.status(201).json(result);
}));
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
      if (request.onboardingVersion === 2) {
        const documents = await PlatformDocument.find({ entityType: 'gym-request', entityId: request._id }).sort({ createdAt: -1, _id: -1 }).session(session);
        const categories = [...requiredDocuments, ...(request.gstRegistered ? ['gst-certificate'] : [])];
        if (!categories.every((category) => documents.find((document) => document.category === category)?.status === 'verified')) fail('Verify all required onboarding documents before approval.', 409);
      }
      const [branch] = await Branch.create([{ whatsappNumber: request.whatsappNumber, latitude: request.latitude, longitude: request.longitude, altitude: request.altitude, gstRegistered: request.gstRegistered, gstNumber: request.gstNumber, name: request.gymName, location: request.location, contactName: request.contactName, contactPhone: request.contactPhone, email: request.email, code: `GYM-${randomUUID().slice(0, 8).toUpperCase()}`, status: 'pending', verificationRequired: true }], { session });
      await Partner.updateOne({ _id: request.partner }, { $addToSet: { branches: branch._id } }, { session });
      request.approvedBranch = branch._id;
      await PlatformDocument.updateMany({ entityType: 'gym-request', entityId: request._id }, { $set: { entityType: 'outlet', entityId: branch._id } }, { session });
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
  const isAdmin = req.actor.role === 'superadmin';
  let owner = req.partner;
  if (isAdmin) {
    if (!mongoose.isValidObjectId(req.body.owner)) fail('Select a valid gym owner.');
    owner = await Partner.findOne({ _id: req.body.owner, role: { $ne: 'superadmin' }, status: { $nin: ['deleted', 'denied', 'blocked'] } });
    if (!owner) fail('Select an available gym owner.', 404);
  }
  const branch = isAdmin ? null : req.partner.branches.length ? assignedBranch(req) : null; operationReference(req.body.requestKey);
  const details = {};
  if (req.body.onboardingVersion === 2) {
    if (!isAdmin) fail('Only Super Admin can submit gym onboarding.', 403);
    for (const [key, min, max] of [['latitude', -90, 90], ['longitude', -180, 180], ['altitude', -500, 10000]]) {
      if (key === 'altitude' && (req.body[key] === '' || req.body[key] == null)) continue;
      if (req.body[key] === '' || req.body[key] == null || typeof req.body[key] === 'boolean' || !Number.isFinite(Number(req.body[key])) || Number(req.body[key]) < min || Number(req.body[key]) > max) fail(`Enter a valid ${key}.`);
      details[key] = Number(req.body[key]);
    }
    details.whatsappNumber = typeof req.body.whatsappNumber === 'string' ? req.body.whatsappNumber.trim() : '';
    if (!/^\+?[\d\s()-]{7,25}$/.test(details.whatsappNumber)) fail('Enter a valid WhatsApp number.');
    details.gstRegistered = req.body.gstRegistered === true;
    details.gstNumber = typeof req.body.gstNumber === 'string' ? req.body.gstNumber.trim().toUpperCase() : '';
    if (details.gstRegistered && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(details.gstNumber)) fail('Enter a valid GSTIN.');
    details.onboardingVersion = 2;
  }
  for (const [field, limit] of [['gymName', 150], ['location', 500], ['contactName', 120], ['contactPhone', 25], ['email', 250], ['note', 2000]]) {
    details[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : '';
    if ((field !== 'note' && !details[field]) || details[field].length > limit) fail(`Enter a valid ${field}.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) || !/^\+?[\d\s()-]{7,25}$/.test(details.contactPhone)) fail('Enter valid contact details.');
  const previous = await GymRequest.findOne({ requestKey: req.body.requestKey });
  if (previous) {
    if (String(previous.partner) !== String(owner._id) || String(previous.branch || '') !== String(branch?._id || '') || Object.keys(details).some((key) => previous[key] !== details[key])) fail('Reference already used for another request.', 409);
    return res.json(previous);
  }
  res.status(201).json(await GymRequest.create({ ...details, partner: owner._id, branch: branch?._id || null, requestKey: req.body.requestKey, requestedBy: req.actor.name }));
}));
export default router;
