import { Router } from 'express';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import protect from '../middleware/auth.js';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Session from '../models/Session.js';
import TeamMember from '../models/TeamMember.js';
import Message from '../models/Message.js';
import PlatformExpense from '../models/PlatformExpense.js';
import PlatformDocument from '../models/PlatformDocument.js';
import PlatformPlan from '../models/PlatformPlan.js';
import GymPackage from '../models/GymPackage.js';
import Remittance from '../models/Remittance.js';
import ImportBatch from '../models/ImportBatch.js';
import { DESIGNATIONS } from '../config/portal.js';
import { adminOnly, handle, text, email, phone, amount, objectId, dateRange, csv } from '../services/platformValidation.js';
import { fail, dateOnly, memberDetails } from '../services/memberships.js';
import { outletFor, outletPayload, outletDetail, ownerForOutlet, verification } from '../services/outlets.js';
import { planPayload, attachExpenseDocument } from './outlets.js';
import { platformDashboard, buildReport } from '../services/platformReports.js';
import { importTemplate, previewImport, commitImport } from '../services/platformImport.js';

const router = Router(); router.use(protect, adminOnly);
router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
const ownerFilter = { role: { $ne: 'superadmin' } };
const withoutPasswords = '-password -tokenVersion';
function searchFilter(query, fields) {
  const filter = dateRange(query);
  const search = text(query.search, 'search', 250);
  if (search) { const expression = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); filter.$or = fields.map((field) => ({ [field]: expression })); }
  if (query.status) {
    if (['active', 'approved'].includes(query.status)) filter.$and = [{ $or: [{ status: query.status }, { status: { $exists: false } }] }];
    else filter.status = String(query.status);
  }
  return filter;
}
function sendCsv(res, filename, report) {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}.csv"` });
  res.send(csv(report.columns.map((c) => c.label), report.rows.map((row) => report.columns.map((c) => row[c.key]))));
}
async function listing(req, res, model, filter, populate = [], exportFields = null) {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1)); const pageSize = 25;
  const build = () => { let q = model.find(filter).select(model === Partner ? withoutPasswords : undefined).sort({ createdAt: -1 }); for (const [path, select] of populate) q = q.populate(path, select); return q; };
  if (req.query.format === 'csv' && exportFields) {
    const records = await build().lean();
    return sendCsv(res, model.modelName.toLowerCase(), { columns: exportFields.map(([key, label]) => ({ key, label })), rows: records.map((row) => ({ ...row, owner: row.partner?.name, outlet: row.branch?.name, phone: row.phone || row.phoneNumber, registered: row.createdAt?.toISOString().slice(0, 10), status: row.status || 'active' })) });
  }
  const [rows, total] = await Promise.all([build().skip((page - 1) * pageSize).limit(pageSize).lean(), model.countDocuments(filter)]);
  res.json({ rows, total, page, pageSize });
}
router.get('/options', handle(async (req, res) => {
  const [owners, outlets] = await Promise.all([Partner.find({ ...ownerFilter, status: { $nin: ['deleted', 'denied', 'blocked'] } }).select('name vendorCode email branches status').lean(), Branch.find({}).select('name code status').lean()]);
  res.json({ owners, outlets, designations: DESIGNATIONS });
}));
router.get('/dashboard', handle(async (req, res) => res.json(await platformDashboard(req.query))));

router.get('/owners', handle(async (req, res) => listing(req, res, Partner, { ...ownerFilter, status: { $ne: 'deleted' }, ...searchFilter(req.query, ['name', 'vendorCode', 'email', 'phone']) }, [['branches', 'name code status']], [['name', 'Owner'], ['vendorCode', 'Login code'], ['email', 'Email'], ['phone', 'Phone'], ['status', 'Status'], ['registered', 'Registered'], ['remark', 'Remark']])));
router.post('/owners', handle(async (req, res) => {
  const details = { name: text(req.body.name, 'owner name', 120, true), email: email(req.body.email), phone: phone(req.body.phone).replace(/\D/g, ''), remark: text(req.body.remark, 'remark', 2000) };
  if (await Partner.exists({ role: { $ne: 'superadmin' }, phone: details.phone })) fail('An owner with this phone already exists.', 409);
  const password = randomUUID();
  const owner = await Partner.create({ ...details, role: 'partner', vendorCode: `OWN-${randomUUID().slice(0, 8).toUpperCase()}`, password, branches: [], status: 'pending' });
  const result = owner.toObject(); delete result.password; delete result.tokenVersion;
  res.status(201).json({ owner: result, credentials: { email: owner.email, loginCode: owner.vendorCode, password } });
}));
router.put('/owners/:id', handle(async (req, res) => {
  const owner = await Partner.findOne({ _id: objectId(req.params.id), ...ownerFilter }); if (!owner) fail('Owner not found.', 404);
  const next = { name: text(req.body.name, 'owner name', 120, true), email: email(req.body.email), phone: phone(req.body.phone).replace(/\D/g, ''), remark: text(req.body.remark, 'remark', 2000) };
  if (await Partner.exists({ _id: { $ne: owner._id }, role: { $ne: 'superadmin' }, phone: next.phone })) fail('An owner with this phone already exists.', 409);
  Object.assign(owner, next); await owner.save(); res.json(await Partner.findById(owner._id).select(withoutPasswords));
}));
router.patch('/owners/:id/status', handle(async (req, res) => {
  if (!['active', 'denied', 'blocked', 'deleted'].includes(req.body.status)) fail('Choose an owner status.');
  const reason = text(req.body.reason, 'reason', 1000, req.body.status !== 'active');
  const owner = await Partner.findOneAndUpdate({ _id: objectId(req.params.id), ...ownerFilter }, { $set: { status: req.body.status, statusReason: reason }, $inc: { tokenVersion: 1 } }, { new: true }).select(withoutPasswords);
  if (!owner) fail('Owner not found.', 404); res.json(owner);
}));

const userFields = [['memberCode', 'User code'], ['name', 'Name'], ['surname', 'Surname'], ['email', 'Email'], ['phone', 'Phone'], ['owner', 'Owner'], ['outlet', 'Outlet'], ['status', 'Status'], ['registered', 'Registered']];
router.get('/users', handle(async (req, res) => {
  const filter = searchFilter(req.query, ['name', 'surname', 'email', 'phoneNumber', 'memberCode']);
  if (req.query.owner) filter.partner = objectId(req.query.owner, 'owner');
  if (req.query.outlet) filter.branch = objectId(req.query.outlet, 'outlet');
  return listing(req, res, Member, filter, [['partner', 'name vendorCode'], ['branch', 'name code']], userFields);
}));
router.post('/users', handle(async (req, res) => {
  const owner = await ownerForOutlet(objectId(req.body.branch, 'outlet'));
  const details = memberDetails(req.body); if (!details.email || !details.phoneNumber) fail('Email and phone are required for platform users.');
  if (await Member.exists({ $or: [{ email: details.email }, { phoneDigits: details.phoneDigits }] })) fail('A user with this email or phone already exists.', 409);
  res.status(201).json(await Member.create({ ...details, partner: owner._id, branch: req.body.branch, status: 'active' }));
}));
router.put('/users/:id', handle(async (req, res) => {
  const details = memberDetails(req.body);
  const user = await Member.findById(objectId(req.params.id)); if (!user) fail('User not found.', 404);
  if (details.email && await Member.exists({ _id: { $ne: user._id }, email: details.email })) fail('A user with this email already exists.', 409);
  Object.assign(user, details); await user.save(); res.json(user);
}));
router.patch('/users/:id/status', handle(async (req, res) => {
  if (!['active', 'blocked'].includes(req.body.status)) fail('Choose an active or blocked status.');
  const reason = text(req.body.reason, 'block reason', 1000, req.body.status === 'blocked');
  const user = await Member.findByIdAndUpdate(objectId(req.params.id), { $set: { status: req.body.status, blockReason: reason } }, { new: true });
  if (!user) fail('User not found.', 404);
  if (user.status === 'blocked') await Session.updateMany({ partner: user.partner, memberId: user.memberCode, status: { $in: ['active', 'near-end', 'overtime'] } }, { status: 'completed', completedAt: new Date() });
  res.json(user);
}));

router.get('/outlets', handle(async (req, res) => {
  const filter = searchFilter(req.query, ['name', 'code', 'location', 'contactName', 'email']);
  if (req.query.owner) { const owner = await Partner.findOne({ _id: objectId(req.query.owner), ...ownerFilter }); filter._id = { $in: owner?.branches || [] }; }
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1)); const pageSize = 25;
  const [outlets, total, owners] = await Promise.all([Branch.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(), Branch.countDocuments(filter), Partner.find(ownerFilter).select('name vendorCode branches').lean()]);
  res.json({ rows: outlets.map((outlet) => ({ ...outlet, owner: owners.find((owner) => owner.branches.some((id) => String(id) === String(outlet._id))) || null })), total, page, pageSize });
}));
router.post('/outlets', handle(async (req, res) => {
  const details = outletPayload(req.body); const ownerId = objectId(req.body.owner, 'owner');
  const outlet = await mongoose.connection.transaction(async (session) => {
    const owner = await Partner.findOne({ _id: ownerId, role: { $ne: 'superadmin' }, status: { $nin: ['denied', 'blocked', 'deleted'] } }).session(session);
    if (!owner) fail('Choose an available owner.');
    const [outlet] = await Branch.create([{ ...details, code: `GYM-${randomUUID().slice(0, 8).toUpperCase()}`, status: 'pending', verificationRequired: true }], { session });
    owner.branches.push(outlet._id); await owner.save({ session }); return outlet;
  });
  res.status(201).json(outlet);
}));
router.get('/outlets/:id', handle(async (req, res) => res.json(await outletDetail(req, req.params.id))));
router.put('/outlets/:id', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id); Object.assign(outlet, outletPayload(req.body));
  await outlet.save(); res.json(outlet);
}));
router.patch('/outlets/:id/status', handle(async (req, res) => {
  if (!['approved', 'rejected', 'inactive'].includes(req.body.status)) fail('Choose an outlet decision.');
  const outlet = await outletFor(req, req.params.id);
  const note = text(req.body.reason, 'review note', 1000, req.body.status !== 'approved');
  if (req.body.status === 'approved') {
    if (!(await verification(outlet._id)).verified) fail('Verify both required documents before approving this outlet.', 409);
    const owner = await ownerForOutlet(outlet._id); if (owner.status && owner.status !== 'active') fail('Approve the owner before approving the outlet.', 409);
  }
  outlet.status = req.body.status; outlet.reviewNote = note; await outlet.save(); res.json(outlet);
}));
router.post('/outlets/:id/trainers', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id); const owner = await ownerForOutlet(outlet._id);
  if (!req.body.trainer) {
    const contact = phone(req.body.contact); const password = randomUUID();
    const designation = req.body.designation || 'Gym Trainer'; if (!['Gym Trainer', 'Personal Trainer'].includes(designation)) fail('Choose a trainer designation.');
    const trainer = await TeamMember.create({ partner: owner._id, name: text(req.body.name, 'trainer name', 120, true), contact, whatsapp: contact, email: email(req.body.email), password, designation, branches: [outlet._id], modules: ['My Session Master', 'Notification'], modulePermissions: [{ module: 'My Session Master', create: true, edit: true, delete: false }, { module: 'Notification', create: false, edit: false, delete: false }] });
    const result = trainer.toObject(); delete result.password;
    return res.status(201).json({ trainer: result, credentials: { name: trainer.name, email: trainer.email, loginCode: trainer.staffCode, password } });
  }
  const trainer = await TeamMember.findOneAndUpdate({ _id: objectId(req.body.trainer, 'trainer'), partner: owner._id, designation: { $in: ['Gym Trainer', 'Personal Trainer'] }, deletedAt: null }, { $addToSet: { branches: outlet._id } }, { new: true });
  if (!trainer) fail('Choose an existing trainer belonging to this owner.', 404); res.json(trainer);
}));
router.delete('/outlets/:id/trainers/:trainer', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id); const owner = await ownerForOutlet(outlet._id);
  const trainer = await TeamMember.findOne({ _id: objectId(req.params.trainer), partner: owner._id, branches: outlet._id, deletedAt: null });
  if (!trainer) fail('Trainer not found.', 404);
  if (trainer.branches.length === 1) fail('Assign this trainer to another outlet before removing their last outlet.');
  trainer.branches = trainer.branches.filter((id) => String(id) !== String(outlet._id)); await trainer.save(); res.json({ message: 'Trainer unassigned.' });
}));
router.get('/owners/:id/trainers', handle(async (req, res) => res.json(await TeamMember.find({ partner: objectId(req.params.id), designation: { $in: ['Gym Trainer', 'Personal Trainer'] }, deletedAt: null }).select('name designation branches contact email'))));
router.patch('/documents/:id', handle(async (req, res) => {
  if (!['verified', 'rejected'].includes(req.body.status)) fail('Choose a document decision.');
  const document = await PlatformDocument.findById(objectId(req.params.id)); if (!document || !['outlet', 'gym-request'].includes(document.entityType)) fail('Verification document not found.', 404);
  document.status = req.body.status; document.reviewNote = text(req.body.reason, 'review note', 1000, document.status === 'rejected'); document.reviewedBy = req.actor.name; document.reviewedAt = new Date(); await document.save(); res.json(document);
}));

router.get('/support', handle(async (req, res) => {
  const filter = searchFilter({ ...req.query, status: undefined }, ['subject', 'body', 'createdBy']);
  if (req.query.status) filter.ticketStatus = req.query.status;
  return listing(req, res, Message, filter, [['partner', 'name vendorCode'], ['branch', 'name']]);
}));
router.patch('/support/:id', handle(async (req, res) => {
  if (!['open', 'in-progress', 'resolved'].includes(req.body.status)) fail('Choose a ticket status.');
  const note = text(req.body.remark, 'remark', 4000, true);
  const ticket = await Message.findByIdAndUpdate(objectId(req.params.id), { $set: { ticketStatus: req.body.status, actionByTeamGenie: req.body.status === 'resolved' ? 'Resolved' : req.body.status === 'in-progress' ? 'In progress' : 'Pending' }, $push: { remarks: { text: note, internal: req.body.internal === true, author: req.actor.name } } }, { new: true });
  if (!ticket) fail('Ticket not found.', 404); res.json(ticket);
}));

function expensePayload(body) {
  if (!['Cash', 'UPI', 'Card', 'Bank Transfer'].includes(body.paymentMode)) fail('Choose a payment mode.');
  return { category: text(body.category, 'category', 100, true), amount: amount(body.amount, 'amount', .01), date: dateOnly(body.date, 'Expense date'), description: text(body.description, 'description', 2000), paymentMode: body.paymentMode, branch: body.branch ? objectId(body.branch, 'outlet') : null };
}
router.get('/expenses', handle(async (req, res) => {
  const filter = { deletedAt: null, ...dateRange(req.query, 'date') };
  if (req.query.search) filter.$or = ['category', 'description'].map((field) => ({ [field]: new RegExp(text(req.query.search, 'search', 250).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }));
  if (req.query.outlet) filter.branch = objectId(req.query.outlet, 'outlet');
  const rows = await PlatformExpense.find(filter).populate('branch', 'name code').sort({ date: -1 }).lean();
  const documents = await PlatformDocument.find({ entityType: 'expense', entityId: { $in: rows.map((row) => row._id) } }).lean();
  res.json(rows.map((row) => ({ ...row, documents: documents.filter((document) => String(document.entityId) === String(row._id)) })));
}));
router.post('/expenses', handle(async (req, res) => { const payload = expensePayload(req.body); if (payload.branch && !await Branch.exists({ _id: payload.branch })) fail('Outlet not found.', 404); res.status(201).json(await PlatformExpense.create({ ...payload, createdBy: req.actor.name })); }));
router.put('/expenses/:id', handle(async (req, res) => {
  const expense = await PlatformExpense.findOne({ _id: objectId(req.params.id), deletedAt: null }); if (!expense) fail('Expense not found.', 404);
  const next = expensePayload(req.body); if (next.branch && !await Branch.exists({ _id: next.branch })) fail('Outlet not found.', 404);
  expense.history.push({ amount: expense.amount, category: expense.category, description: expense.description, date: expense.date, paymentMode: expense.paymentMode, editedBy: req.actor.name }); Object.assign(expense, next); await expense.save(); res.json(expense);
}));
router.delete('/expenses/:id', handle(async (req, res) => { const expense = await PlatformExpense.findOneAndUpdate({ _id: objectId(req.params.id), deletedAt: null }, { deletedAt: new Date() }, { new: true }); if (!expense) fail('Expense not found.', 404); res.json({ message: 'Expense removed from totals. Audit history and receipts retained.' }); }));
router.post('/expenses/:id/documents', handle(async (req, res) => res.status(201).json(await attachExpenseDocument(req, req.params.id))));

async function mappedOutlets(value) {
  if (!Array.isArray(value) || !value.length || value.length > 100) fail('Map the plan to between 1 and 100 outlets.');
  const ids = [...new Set(value.map((id) => objectId(id, 'outlet')))];
  if (await Branch.countDocuments({ _id: { $in: ids } }) !== ids.length) fail('One or more outlets were not found.');
  return ids;
}
router.get('/plans', handle(async (req, res) => listing(req, res, PlatformPlan, searchFilter(req.query, ['title', 'services']), [['outlets', 'name code'], ['proposedBy', 'name vendorCode']])));
router.post('/plans', handle(async (req, res) => res.status(201).json(await PlatformPlan.create({ ...planPayload(req.body), outlets: await mappedOutlets(req.body.outlets), proposedBy: req.actor._id, status: 'pending' }))));
router.put('/plans/:id', handle(async (req, res) => {
  const payload = planPayload(req.body); const outlets = await mappedOutlets(req.body.outlets);
  const plan = await mongoose.connection.transaction(async (session) => {
    const plan = await PlatformPlan.findById(objectId(req.params.id)).session(session); if (!plan) fail('Plan not found.', 404);
    Object.assign(plan, payload, { outlets, status: 'pending', reviewNote: '' }); await plan.save({ session });
    await GymPackage.updateMany({ platformPlan: plan._id }, { archivedAt: new Date() }, { session }); return plan;
  }); res.json(plan);
}));
router.patch('/plans/:id/status', handle(async (req, res) => {
  if (!['approved', 'rejected', 'archived'].includes(req.body.status)) fail('Choose a plan decision.');
  const reviewNote = text(req.body.reason, 'review note', 1000, req.body.status === 'rejected');
  const plan = await mongoose.connection.transaction(async (session) => {
    const plan = await PlatformPlan.findById(objectId(req.params.id)).session(session); if (!plan) fail('Plan not found.', 404);
    plan.status = req.body.status; plan.reviewNote = reviewNote; plan.reviewedBy = req.actor.name;
    await GymPackage.updateMany({ platformPlan: plan._id }, { archivedAt: new Date() }, { session });
    if (plan.status === 'approved') for (const id of plan.outlets) {
      const outlet = await Branch.findById(id).session(session); const owner = await ownerForOutlet(id, session);
      if (!outlet || outlet.status !== 'approved' || (owner.status && owner.status !== 'active')) fail('Plans can only be published to approved outlets with active owners.', 409);
      await GymPackage.findOneAndUpdate({ platformPlan: plan._id, branch: id }, { $set: { partner: owner._id, branch: id, platformPlan: plan._id, name: plan.title, planMonths: plan.durationMonths, price: plan.amount, listingAmount: plan.listingAmount, features: plan.services, backgroundImage: plan.backgroundImage, category: 'General Fitness', archivedAt: null } }, { upsert: true, new: true, runValidators: true, session });
    }
    await plan.save({ session }); return plan;
  }); res.json(plan);
}));

router.get('/reports/:type', handle(async (req, res) => {
  const report = await buildReport(req.params.type, req.query);
  if (req.query.format === 'csv') return sendCsv(res, `${req.params.type}-report`, report);
  res.json(report);
}));
router.patch('/remittances/:id', handle(async (req, res) => {
  if (!['processing', 'cleared', 'uncleared'].includes(req.body.status)) fail('Choose a remittance status.');
  const record = await Remittance.findById(objectId(req.params.id)); if (!record) fail('Remittance not found.', 404);
  if (record.status === 'cleared') fail('A cleared settlement is locked to preserve its audit history.', 409);
  const remark = text(req.body.remark, 'settlement remark', 2000, true);
  const updated = await Remittance.findOneAndUpdate({ _id: record._id, status: record.status }, { $set: { status: req.body.status, remarks: remark }, $push: { history: { previousStatus: record.status, status: req.body.status, remark, updatedBy: req.actor.name } } }, { new: true });
  if (!updated) fail('The settlement changed. Refresh and review it again.', 409); res.json(updated);
}));
router.get('/imports/template/:entity', handle(async (req, res) => {
  const buffer = await importTemplate(req.params.entity);
  res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="genie-${req.params.entity}-template.xlsx"` }); res.send(Buffer.from(buffer));
}));
router.post('/imports/preview', handle(async (req, res) => res.status(201).json(await previewImport(req))));
router.post('/imports/:id/commit', handle(async (req, res) => res.json(await commitImport(req, objectId(req.params.id, 'import')))));
router.get('/imports/:id/errors', handle(async (req, res) => {
  const batch = await ImportBatch.findOne({ _id: objectId(req.params.id), createdBy: req.actor._id }); if (!batch) fail('Import not found.', 404);
  sendCsv(res, 'import-errors', { columns: [{ key: 'row', label: 'Excel row' }, { key: 'error', label: 'Errors' }], rows: batch.rows.filter((row) => row.errors.length).map((row) => ({ row: row.row, error: row.errors.join(' ') })) });
}));
export default router;
