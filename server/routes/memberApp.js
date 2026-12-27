import { Router } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import Member from '../models/Member.js';
import MemberAccess from '../models/MemberAccess.js';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Session from '../models/Session.js';
import Message from '../models/Message.js';
import GymPackage from '../models/GymPackage.js';
import { fail, today, memberDetails } from '../services/memberships.js';
import { handle, text, objectId } from '../services/platformValidation.js';
import { verification } from '../services/outlets.js';
import { scanSession } from './sessions.js';

const router = Router();
const audience = 'genie-member-app';
const activeStatuses = ['active', 'near-end', 'overtime'];
const tokenFor = (access) => jwt.sign({ id: String(access._id), version: access.tokenVersion }, process.env.JWT_SECRET, { audience, expiresIn: '1d' });
const profile = (member) => Object.fromEntries(['_id', 'memberCode', 'name', 'surname', 'email', 'phoneNumber', 'whatsappNumber', 'address', 'pinCode'].map((key) => [key, member[key]]));
const scope = (req) => ({ member: req.member._id, partner: req.owner._id, branch: req.outlet._id });
const publicTicket = (entry) => ({ _id: entry._id, subject: entry.subject, body: entry.body, ticketStatus: entry.ticketStatus, createdAt: entry.createdAt, remarks: (entry.remarks || []).filter((remark) => !remark.internal).map((remark) => ({ _id: remark._id, text: remark.text, author: remark.author, createdAt: remark.createdAt })) });
const passwordValue = (value) => {
  if (typeof value !== 'string' || value.length < 10 || value.length > 64 || Buffer.byteLength(value, 'utf8') > 72) fail('Use a password of 10 to 64 characters.');
  return value;
};

router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
router.post('/login', handle(async (req, res) => {
  const code = text(req.body.memberCode, 'member code', 40, true).toUpperCase();
  const password = req.body.password;
  if (typeof password !== 'string' || !password || password.length > 200) fail('Enter a valid password.', 401);
  const member = await Member.findOne({ memberCode: code });
  const access = member && await MemberAccess.findOne({ member: member._id }).select('+password');
  const invalid = () => fail('Invalid member code or password, or access is unavailable. Contact your gym for help.', 401);
  if (!access) { await bcrypt.compare(password, '$2a$12$WjF9p0RnbKSivQMzx7lLPeW6jWZyEdkVELELXOTx9wmqQyXuBfb9m'); invalid(); }
  if (access.lockedUntil > new Date()) fail('Too many attempts. Please try again in 15 minutes or contact your gym.', 429);
  if (!await bcrypt.compare(password, access.password)) {
    const updated = await MemberAccess.findByIdAndUpdate(access._id, { $inc: { failedAttempts: 1 } }, { new: true });
    if (updated.failedAttempts >= 8) await MemberAccess.updateOne({ _id: access._id }, { $set: { lockedUntil: new Date(Date.now() + 15 * 60000), failedAttempts: 0 } });
    invalid();
  }
  const owner = await Partner.findById(member.partner).select('status branches role');
  if (member.status === 'blocked' || !owner || owner.role === 'superadmin' || (owner.status && owner.status !== 'active') || !owner.branches.some((id) => String(id) === String(member.branch)) || !await Branch.exists({ _id: member.branch })) invalid();
  await MemberAccess.updateOne({ _id: access._id }, { $set: { failedAttempts: 0, lockedUntil: null } });
  res.json({ token: tokenFor(access), mustChangePassword: access.mustChangePassword });
}));

router.use(async (req, res, next) => {
  try {
    if (!req.headers.authorization?.startsWith('Bearer ')) return res.status(401).json({ message: 'Sign in to your member account.' });
    const decoded = jwt.verify(req.headers.authorization.slice(7), process.env.JWT_SECRET, { audience });
    const access = await MemberAccess.findById(decoded.id);
    if (!access || access.tokenVersion !== decoded.version) return res.status(401).json({ message: 'Access changed. Please sign in again.' });
    const member = await Member.findById(access.member);
    const owner = member && await Partner.findById(member.partner).select('name status branches role');
    const outlet = member && await Branch.findById(member.branch).select('name code location contactName contactPhone email status defaultSlotMinutes qrToken');
    if (!member || member.status === 'blocked' || !owner || owner.role === 'superadmin' || (owner.status && owner.status !== 'active') || !outlet || !owner.branches.some((id) => String(id) === String(outlet._id))) return res.status(401).json({ message: 'Member access is unavailable. Contact your gym.' });
    if (access.mustChangePassword && !['/password', '/me'].includes(req.path)) return res.status(403).json({ message: 'Change your temporary password first.', mustChangePassword: true });
    Object.assign(req, { member, owner, outlet, memberAccess: access }); next();
  } catch (error) {
    res.status(/Mongo|Mongoose/.test(error.name) ? 503 : 401).json({ message: 'Unable to verify member access. Please try again or sign in.' });
  }
});

router.get('/me', handle(async (req, res) => {
  const { qrToken: _qr, ...outlet } = req.outlet.toObject();
  res.json({ member: profile(req.member), outlet, gymName: req.owner.name, mustChangePassword: req.memberAccess.mustChangePassword });
}));
router.post('/password', handle(async (req, res) => {
  const current = req.body.currentPassword;
  if (typeof current !== 'string' || !current || current.length > 200) fail('Enter your current password.');
  const password = passwordValue(req.body.newPassword);
  const access = await MemberAccess.findById(req.memberAccess._id).select('+password');
  if (!await bcrypt.compare(current, access.password)) fail('Current password is incorrect.');
  if (current === password) fail('Choose a different new password.');
  access.password = password; access.mustChangePassword = false; access.tokenVersion += 1;
  await access.save(); res.json({ token: tokenFor(access), mustChangePassword: false });
}));
router.patch('/profile', handle(async (req, res) => {
  const values = memberDetails({ ...profile(req.member), ...Object.fromEntries(['email', 'whatsappNumber', 'address', 'pinCode'].map((key) => [key, req.body[key] ?? req.member[key]])) });
  if (values.address.length > 1000 || values.pinCode.length > 20 || values.email.length > 250) fail('Contact details are too long.');
  for (const key of ['email', 'whatsappNumber', 'address', 'pinCode']) req.member[key] = values[key];
  await req.member.save(); res.json(profile(req.member));
}));
router.get('/overview', handle(async (req, res) => {
  const filter = scope(req); const now = new Date(); const day = new Date(`${today()}T00:00:00Z`);
  await Session.updateMany({ ...filter, status: { $in: activeStatuses }, endTime: { $lte: now } }, [{ $set: { status: 'completed', completedAt: '$endTime' } }], { updatePipeline: true });
  const [memberships, invoices, sessions, packages] = await Promise.all([
    Admission.find(filter).select('packageName membershipType membershipDuration startDate endDate totalAmount discount paidAmount balanceAmount paymentEstimatedDate packageSnapshot kind').sort({ startDate: -1 }).lean(),
    Invoice.find(filter).select('-requestKey -platformCommissionPercent -partner -branch -lead -__v').sort({ invoiceDate: -1 }).lean(),
    Session.find(filter).select('memberId memberName startTime endTime completedAt status slotMinutes').sort({ startTime: -1 }).limit(100).lean(),
    req.outlet.status && req.outlet.status !== 'approved' ? [] : GymPackage.find({ partner: req.owner._id, branch: req.outlet._id, archivedAt: null }).select('name category price planMonths features imageUrl').sort({ price: 1 }).lean(),
  ]);
  res.json({ memberships, invoices, sessions, packages, currentMembership: memberships.find((item) => item.startDate <= day && item.endDate > day) || null, activeSession: sessions.find((item) => activeStatuses.includes(item.status) && item.endTime > now) || null, balance: memberships.reduce((sum, item) => sum + item.balanceAmount, 0), serverTime: now });
}));
router.post('/check-in', handle(async (req, res) => {
  if (req.outlet.status && req.outlet.status !== 'approved') fail('Your gym is not currently available for check-in.', 403);
  const day = new Date(`${today()}T00:00:00Z`);
  if (!await Admission.exists({ ...scope(req), startDate: { $lte: day }, endDate: { $gt: day } })) fail('An active membership is required. Contact your gym to renew.', 403);
  const token = text(req.body.token, 'outlet QR token', 200, true);
  if (String(req.body.outlet) !== String(req.outlet._id) || !req.outlet.qrToken || token !== req.outlet.qrToken || !(await verification(req.outlet._id)).verified) fail('Scan the current verified QR at your assigned gym.', 403);
  const requestKey = req.body.requestKey;
  req.partner = { _id: req.owner._id, branches: [req.outlet] }; req.actor = { _id: req.member._id };
  req.body = { branch: String(req.outlet._id), memberId: req.member.memberCode, memberType: 'Offline', slotMinutes: req.outlet.defaultSlotMinutes || 90, requestKey };
  return scanSession(req, res);
}));
router.post('/check-out', handle(async (req, res) => {
  const now = new Date();
  const session = await Session.findOneAndUpdate({ ...scope(req), status: { $in: activeStatuses }, endTime: { $gt: now } }, { $set: { status: 'completed', completedAt: now } }, { new: true });
  res.json({ session, message: session ? 'Checked out successfully.' : 'No active session.' });
}));
router.get('/support', handle(async (req, res) => res.json((await Message.find(scope(req)).sort({ createdAt: -1 }).lean()).map(publicTicket))));
router.post('/support', handle(async (req, res) => {
  const ticket = await Message.create({ ...scope(req), to: 'Team Genie', type: 'email', subject: text(req.body.subject, 'subject', 200, true), body: text(req.body.body, 'message', 4000, true), createdBy: `${req.member.name} ${req.member.surname}`.trim(), creatorRole: 'member' });
  res.status(201).json(publicTicket(ticket));
}));
router.post('/support/:id/replies', handle(async (req, res) => {
  const ticket = await Message.findOneAndUpdate({ _id: objectId(req.params.id), ...scope(req) }, { $set: { ticketStatus: 'open', actionByTeamGenie: 'Pending' }, $push: { remarks: { text: text(req.body.text, 'reply', 4000, true), internal: false, author: req.member.name } } }, { new: true });
  if (!ticket) fail('Support query not found.', 404); res.json(publicTicket(ticket));
}));
export default router;
