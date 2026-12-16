import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import TeamMember from '../models/TeamMember.js';
import protect from '../middleware/auth.js';
import { PORTAL_MODULES, DESIGNATIONS } from '../config/portal.js';

const router = Router();
router.use(protect);
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const handle = (operation) => async (req, res) => {
  try { await operation(req, res); }
  catch (error) { res.status(error.code === 11000 ? 409 : error.status || 400).json({ message: error.code === 11000 ? 'An active team account already uses this email.' : error.message }); }
};
const plain = (record, req) => {
  const value = record.toObject(); delete value.password; delete value.tokenVersion;
  value.canManage = String(value._id) !== String(req.actor._id);
  const permission = req.actor.modulePermissions?.find((item) => item.module === 'My Team Master');
  value.canEdit = value.canManage && (!permission || permission.edit === true);
  value.canDelete = value.canManage && (!permission || permission.delete === true);
  return value;
};
function validate(req) {
  const body = req.body;
  const result = Object.fromEntries(['name', 'contact', 'whatsapp', 'email', 'designation'].map((key) => [key, typeof body[key] === 'string' ? body[key].trim() : '']));
  if (!result.name || result.name.length > 120) fail('Full name is required (up to 120 characters).');
  for (const key of ['contact', 'whatsapp']) if (!/^\+?[\d\s()-]{7,25}$/.test(result[key]) || !/^\d{7,15}$/.test(result[key].replace(/\D/g, ''))) fail('Enter valid contact and WhatsApp numbers.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email) || result.email.length > 250) fail('Enter a valid email address.');
  result.email = result.email.toLowerCase();
  if (!DESIGNATIONS.includes(result.designation)) fail('Select a valid designation.');
  const branches = Array.isArray(body.branches) ? [...new Set(body.branches)] : [];
  if (!branches.length || branches.some((id) => typeof id !== 'string' || !req.partner.branches.some((branch) => String(branch._id) === id))) fail('Select at least one branch you can manage.', 403);
  const modules = Array.isArray(body.modules) ? [...new Set(body.modules)] : [];
  if (!modules.length || modules.some((module) => !PORTAL_MODULES.includes(module) || !req.actor.modules.includes(module))) fail('Select portal modules within your assigned access.', 403);
  const salary = body.salary === '' || body.salary == null ? null : Number(body.salary);
  if (salary !== null && (!Number.isFinite(salary) || salary < 0 || salary > 100000000 || Math.abs(salary * 100 - Math.round(salary * 100)) > .00001)) fail('Enter a valid monthly salary.');
  const modulePermissions = modules.map((module) => {
    const supplied = Array.isArray(body.modulePermissions) ? body.modulePermissions.find((item) => item.module === module) : null;
    const permission = { module, create: supplied ? supplied.create === true : true, edit: supplied ? supplied.edit === true : true, delete: supplied ? supplied.delete === true : true };
    const own = req.actor.modulePermissions?.find((item) => item.module === module);
    if (req.actor.role === 'team' && own && ['create', 'edit', 'delete'].some((action) => permission[action] && !own[action])) fail('You cannot grant broader action permissions.', 403);
    return permission;
  });
  return { ...result, branches, modules, modulePermissions, salary };
}
async function target(req) {
  if (!mongoose.isValidObjectId(req.params.id)) fail('Team member not found.', 404);
  const member = await TeamMember.findOne({ _id: req.params.id, partner: req.partner._id, deletedAt: null });
  if (!member) fail('Team member not found.', 404);
  if (String(member._id) === String(req.actor._id)) fail('You cannot change your own access through Team Master.', 403);
  if (req.actor.role === 'team' && (member.branches.some((id) => !req.partner.branches.some((branch) => String(branch._id) === String(id))) || member.modules.some((module) => !req.actor.modules.includes(module)))) fail('You cannot manage an account with broader access.', 403);
  if (req.actor.role === 'team' && member.modulePermissions.some((permission) => { const own = req.actor.modulePermissions?.find((item) => item.module === permission.module); return own && ['create', 'edit', 'delete'].some((action) => permission[action] && !own[action]); })) fail('You cannot manage an account with broader action permissions.', 403);
  return member;
}
router.get('/', handle(async (req, res) => {
  const filter = { partner: req.partner._id, deletedAt: null };
  if (req.actor.role === 'team') {
    filter.branches = { $not: { $elemMatch: { $nin: req.partner.branches.map((branch) => branch._id) } } };
    filter.modules = { $not: { $elemMatch: { $nin: req.actor.modules } } };
  }
  if (req.query.branch && req.query.branch !== 'ALL') {
    if (!req.partner.branches.some((branch) => String(branch._id) === req.query.branch)) fail('Branch access denied.', 403);
    filter.$and = [{ branches: req.query.branch }];
  }
  const members = await TeamMember.find(filter).populate('branches').sort({ createdAt: -1 });
  const permission = req.actor.modulePermissions?.find((item) => item.module === 'My Team Master');
  res.json({ members: members.map((member) => plain(member, req)), branches: req.partner.branches, modules: req.actor.modules.filter((module) => module !== 'My Wallet Master'), actorName: req.actor.name, owner: req.actor.role === 'owner', capabilities: Object.fromEntries(['create', 'edit', 'delete'].map((action) => [action, !permission || permission[action] === true])) });
}));
router.post('/', handle(async (req, res) => {
  const details = validate(req);
  const initialPassword = randomBytes(15).toString('base64url');
  const member = await TeamMember.create({ ...details, partner: req.partner._id, password: initialPassword });
  await member.populate('branches');
  res.status(201).json({ member: plain(member, req), credentials: { staffCode: member.staffCode, initialPassword } });
}));
router.put('/:id', handle(async (req, res) => {
  const member = await target(req);
  Object.assign(member, validate(req));
  await member.save(); await member.populate('branches');
  res.json({ member: plain(member, req) });
}));
router.delete('/:id', handle(async (req, res) => {
  const member = await target(req); member.deletedAt = new Date(); member.tokenVersion += 1;
  await member.save(); res.json({ message: 'Team account removed. Its login has been disabled.' });
}));
router.post('/:id/reset-password', handle(async (req, res) => {
  const member = await target(req);
  const initialPassword = randomBytes(15).toString('base64url');
  member.password = initialPassword; member.tokenVersion += 1;
  await member.save(); res.json({ credentials: { staffCode: member.staffCode, initialPassword } });
}));
export default router;
