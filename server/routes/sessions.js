import { Router } from 'express';
import mongoose from 'mongoose';
import Session from '../models/Session.js';
import Member from '../models/Member.js';
import Branch from '../models/Branch.js';
import protect from '../middleware/auth.js';
import { dateOnly } from '../services/memberships.js';
import { verification } from '../services/outlets.js';

const router = Router();
router.use(protect);
const timeZone = () => process.env.SESSION_TIME_ZONE || process.env.BUSINESS_TIME_ZONE || 'Asia/Kolkata';
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const handle = (operation) => async (req, res) => {
  try { await operation(req, res); }
  catch (error) { res.status(error.status || 400).json({ message: error.message }); }
};
const activeStatuses = ['active', 'near-end', 'overtime'];
const scope = (req, branchId) => {
  const branches = req.partner.branches.map((branch) => branch._id);
  if (branchId === 'ALL') branchId = null;
  if (branchId && !branches.some((id) => String(id) === String(branchId))) fail('Branch access denied.', 403);
  return { branch: branchId || { $in: branches }, $or: [{ partner: req.partner._id }, { partner: { $exists: false } }] };
};
const branchFor = (req, id) => {
  const branch = req.partner.branches.find((branch) => String(branch._id) === id);
  if (!branch) fail('Select an assigned branch.', 403);
  return branch;
};
const expire = (filter, now = new Date()) => Session.updateMany({ ...filter, status: { $in: activeStatuses }, endTime: { $lte: now } }, [
  { $set: { status: 'completed', completedAt: '$endTime' } },
], { updatePipeline: true });
const today = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: timeZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
function scanReference(value) {
  if (typeof value !== 'string' || value.length > 2048) fail('Enter a valid QR value or member ID.');
  let id = value.trim();
  if (id.startsWith('{')) {
    try { const data = JSON.parse(id); id = data.memberId || data.memberCode || data.id; }
    catch { fail('The QR value is not valid JSON.'); }
  } else if (/^https?:\/\//i.test(id)) {
    const url = new URL(id);
    id = url.searchParams.get('memberId') || url.searchParams.get('memberCode') || url.pathname.split('/').filter(Boolean).at(-1);
  }
  if (typeof id !== 'string' || !id.trim() || id.length > 120) fail('Enter a valid member ID.');
  return id.trim();
}

router.get('/panel', handle(async (req, res) => {
  const branch = req.query.branch === 'ALL' ? null : branchFor(req, req.query.branch);
  const filter = scope(req, branch ? String(branch._id) : undefined);
  const now = new Date();
  await expire(filter, now);
  const range = req.query.from || req.query.to;
  const dateExpression = { $dateToString: { date: { $ifNull: ['$completedAt', '$endTime'] }, format: '%Y-%m-%d', timezone: timeZone() } };
  const comparisons = [];
  if (req.query.from) comparisons.push({ $gte: [dateExpression, dateOnly(req.query.from, 'From date')] });
  if (req.query.to) comparisons.push({ $lte: [dateExpression, dateOnly(req.query.to, 'To date')] });
  if (req.query.from && req.query.to && req.query.from > req.query.to) fail('From date must be on or before To date.');
  const [active, history] = await Promise.all([
    Session.find({ ...filter, status: { $in: activeStatuses }, endTime: { $gt: now } }).populate('branch', 'name').sort({ endTime: 1, startTime: 1 }).lean(),
    Session.find({ ...filter, status: 'completed', $expr: range ? { $and: comparisons } : { $eq: [dateExpression, today(now)] } }).populate('branch', 'name').sort({ completedAt: -1, endTime: -1 }).lean(),
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({ active, history, serverTime: now, timeZone: timeZone(), slotMinutes: branch?.defaultSlotMinutes || 90, allBranches: !branch });
}));

router.patch('/settings', handle(async (req, res) => {
  const branch = branchFor(req, req.body.branch);
  const slotMinutes = Number(req.body.slotMinutes);
  if (![60, 90].includes(slotMinutes)) fail('Choose a 60 or 90 minute slot.');
  await Branch.updateOne({ _id: branch._id }, { $set: { defaultSlotMinutes: slotMinutes } });
  res.json({ slotMinutes });
}));

export async function scanSession(req, res) {
  const branch = branchFor(req, req.body.branch);
  const filter = scope(req, String(branch._id));
  const body = req.body;
  const slotMinutes = Number(body.slotMinutes ?? branch.defaultSlotMinutes ?? 90);
  if (![60, 90].includes(slotMinutes)) fail('Choose a 60 or 90 minute slot.');
  const reference = scanReference(body.memberId);
  const memberType = body.memberType || 'Offline';
  if (!['Online', 'Offline'].includes(memberType)) fail('Select Online or Offline membership.');
  const requestKey = body.requestKey;
  if (typeof requestKey !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(requestKey)) fail('A valid scan reference is required.');
  let memberId = reference.toUpperCase();
  let memberName = typeof body.memberName === 'string' ? body.memberName.trim() : '';
  let member;
  if (memberType === 'Offline') {
    const identity = mongoose.isValidObjectId(reference) ? { _id: reference } : { memberCode: memberId };
    member = await Member.findOne({ ...identity, partner: req.partner._id, branch: branch._id });
    if (!member) fail('Offline member not found in Member Master for this branch.', 404);
    memberId = member.memberCode;
    memberName = `${member.name} ${member.surname}`.trim();
  }
  if (member?.status === 'blocked' || await Member.exists({ partner: req.partner._id, memberCode: memberId, status: 'blocked' })) fail('This user is blocked from check-in.', 403);
  if (!memberName || memberName.length > 240) fail('Enter a valid member name.');
  const previous = await Session.findOne({ requestKey, partner: req.partner._id, branch: branch._id });
  if (previous) {
    if (previous.memberId !== memberId || previous.memberType !== memberType) fail('This scan reference was used for another member.', 409);
    return res.json({ session: previous, repeated: true });
  }
  const now = new Date();
  await expire(filter, now);
  const duplicateFilter = { ...filter, memberId, memberType, status: { $in: activeStatuses }, endTime: { $gt: now } };
  const duplicate = await Session.findOne(duplicateFilter);
  if (duplicate) return res.json({ session: duplicate, alreadyActive: true });
  try {
    const session = await Session.create({
      partner: req.partner._id, branch: branch._id, member: member?._id,
      memberId, memberName, memberType, source: 'manual-qr', slotMinutes, requestKey,
      startTime: now, endTime: new Date(now.getTime() + slotMinutes * 60000),
      status: 'active', sessionType: 'Open', checkedInBy: req.actor._id,
    });
    res.status(201).json({ session });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await Session.findOne(duplicateFilter);
    if (!existing) throw error;
    res.json({ session: existing, alreadyActive: true });
  }
}
router.post('/scan', handle(scanSession));
router.post('/check-in', handle(async (req, res) => {
  const branch = branchFor(req, req.body.branch);
  if (!branch.qrToken || req.body.token !== branch.qrToken || branch.status !== 'approved' || !(await verification(branch._id)).verified) fail('This outlet QR is not valid or verification is incomplete.', 403);
  return scanSession(req, res);
}));
router.post('/', handle(scanSession));

router.get('/', handle(async (req, res) => {
  const filter = scope(req, req.query.branch);
  const now = new Date();
  await expire(filter, now);
  const status = req.query.status;
  if (status === 'active') Object.assign(filter, { status: { $in: activeStatuses }, endTime: { $gt: now } });
  else if (status === 'near-end') Object.assign(filter, { status: { $in: activeStatuses }, endTime: { $gt: now, $lte: new Date(now.getTime() + 15 * 60000) } });
  else if (status === 'overtime') return res.json([]);
  else if (status === 'completed') filter.status = 'completed';
  else if (status) fail('Invalid session status.');
  res.json(await Session.find(filter).populate('branch').sort({ endTime: 1 }));
}));

router.patch('/:id/action', handle(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) fail('Session not found.', 404);
  const filter = scope(req);
  const now = new Date();
  await expire(filter, now);
  const session = await Session.findOne({ _id: req.params.id, ...filter });
  if (!session) fail('Session not found.', 404);
  if (session.status === 'completed') fail('This session is already completed.');
  if (req.body.action === 'end') { session.status = 'completed'; session.completedAt = now; }
  else if (req.body.action === 'extend') { session.endTime = new Date(session.endTime.getTime() + 30 * 60000); session.status = 'active'; }
  else fail('Invalid session action.');
  await session.save(); res.json(session);
}));
export default router;
