import jwt from 'jsonwebtoken';
import Partner from '../models/Partner.js';
import TeamMember from '../models/TeamMember.js';
import mongoose from 'mongoose';
import { PORTAL_MODULES } from '../config/portal.js';

const moduleRules = {
  members: ['My Member Master', 'members'], sessions: ['My Session Master', 'sessions'], team: ['My Team Master', 'teammembers'],
  expenses: ['My Expense Master', 'expenses'], leads: ['My Lead Master', 'leads'], wallet: ['My Wallet Master', 'wallets'],
  notifications: ['Notification', 'notifications'], messages: ['Contact Genie', 'messages'],
  remittances: ['My Records & Remittance', 'remittances'], 'freeze-alerts': ['Notification', 'freezealerts'],
  account: ['My Account Master', 'wallets'], plans: ['My Plan / Package Master', 'gympackages'],
  dashboard: ['Dashboard', 'members'], 'gym-requests': ['My Branch Master', 'gymrequests'],
  outlets: ['My Branch Master', 'branches'], documents: ['My Branch Master', 'platformdocuments'],
};

export function accountView(req) {
  const actor = req.actor;
  return {
    _id: actor._id, partnerId: req.partner._id, vendorCode: actor.staffCode || req.partner.vendorCode,
    name: actor.name, gymName: req.partner.name, branches: req.partner.branches,
    role: actor.role, modules: actor.modules, designation: actor.designation,
    modulePermissions: actor.modulePermissions || [],
  };
}

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Not authorized' });
  }
  try {
    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (decoded.aud === 'genie-member-app') return res.status(401).json({ message: 'Use your partner or staff login for this workspace.' });
    req.partner = await Partner.findById(decoded.id).select('-password').populate('branches');
    if (!req.partner) return res.status(401).json({ message: 'Not authorized' });
    if (req.partner.status && req.partner.status !== 'active') return res.status(401).json({ message: 'This owner account is not active. Contact Genie support.' });
    if (!decoded.staffId && (decoded.partnerVersion || 0) !== (req.partner.tokenVersion || 0)) return res.status(401).json({ message: 'Password changed. Please sign in again.' });
    req.actor = { _id: req.partner._id, name: req.partner.name, role: req.partner.role === 'superadmin' ? 'superadmin' : 'owner', modules: PORTAL_MODULES };
    if (decoded.staffId) {
      const staff = await TeamMember.findOne({ _id: decoded.staffId, partner: req.partner._id, deletedAt: null });
      if (!staff || staff.tokenVersion !== decoded.version) return res.status(401).json({ message: 'Account access has changed. Please sign in again.' });
      req.actor = { _id: staff._id, name: staff.name, role: 'team', staffCode: staff.staffCode, modules: staff.modules, designation: staff.designation, modulePermissions: staff.modulePermissions };
      req.partner.branches = req.partner.branches.filter((branch) => staff.branches.some((id) => String(id) === String(branch._id)));
    }
  } catch (error) {
    if (/Mongo|PoolCleared|MongooseServerSelection/.test(error.name)) return res.status(503).json({ message: 'The database is temporarily unavailable. Please try again.' });
    return res.status(401).json({ message: 'Token invalid' });
  }
  if (req.actor.role === 'team') {
    const path = req.originalUrl.split('?')[0].replace(/^\/api(?=\/)/, '');
    const [, section, resource] = path.split('/');
    if (section !== 'auth') {
      const rule = moduleRules[section];
      const dashboardRead = req.method === 'GET' && req.actor.modules.includes('Dashboard')
        && (path === '/wallet/balance' || path === '/leads/stats' || section === 'sessions');
      const directoryRead = req.method === 'GET' && path === '/account/branches' && req.actor.modules.includes('My Branch Master');
      if (!rule || (!req.actor.modules.includes(rule[0]) && !dashboardRead && !directoryRead)) return res.status(403).json({ message: 'Portal module access denied.' });
      const branch = req.query.branch || req.body?.branch;
      if (branch && !(req.method === 'GET' && branch === 'ALL') && !req.partner.branches.some((item) => String(item._id) === String(branch))) return res.status(403).json({ message: 'Branch access denied.' });
      if (req.method !== 'GET' && !path.endsWith('/read')) {
        const action = req.method === 'DELETE' ? 'delete' : req.method === 'POST' && !path.endsWith('/reset-password') ? 'create' : 'edit';
        const permission = req.actor.modulePermissions?.find((item) => item.module === rule[0]);
        if (permission && !permission[action]) return res.status(403).json({ message: `Your account does not have ${action} permission for this module.` });
      }
      if (req.body?.partner && String(req.body.partner) !== String(req.partner._id)) return res.status(403).json({ message: 'Account access denied.' });
      if (!['team', 'account', 'dashboard', 'gym-requests', 'outlets', 'documents'].includes(section)) {
        if (mongoose.isValidObjectId(resource)) {
          const record = await mongoose.connection.collection(rule[1]).findOne({
            _id: new mongoose.Types.ObjectId(resource),
            ...(section === 'sessions' ? { $or: [{ partner: req.partner._id }, { partner: { $exists: false } }] } : { partner: req.partner._id }),
            branch: { $in: req.partner.branches.map((item) => item._id) },
          });
          if (!record) return res.status(404).json({ message: 'Record not found.' });
        } else if (!branch) return res.status(400).json({ message: 'Select an assigned branch.' });
      }
    }
  }
  const section = req.originalUrl.split('?')[0].replace(/^\/api\//, '').split('/')[0];
  const branch = req.body?.branch && req.partner.branches.find((item) => String(item._id) === String(req.body.branch));
  if (req.method !== 'GET' && ['members', 'sessions', 'expenses', 'leads', 'plans', 'wallet'].includes(section) && branch?.status && branch.status !== 'approved') return res.status(403).json({ message: 'This outlet is not approved for operations.' });
  next();
};

export default protect;
