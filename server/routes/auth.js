import { Router } from 'express';
import jwt from 'jsonwebtoken';
import Partner from '../models/Partner.js';
import '../models/Branch.js';
import protect, { accountView } from '../middleware/auth.js';
import TeamMember from '../models/TeamMember.js';
import { PORTAL_MODULES } from '../config/portal.js';

const router = Router();

const generateToken = (id, version = 0) => jwt.sign({ id, partnerVersion: version }, process.env.JWT_SECRET, { expiresIn: '7d' });

router.post('/login', async (req, res) => {
  try {
    const { vendorCode, password } = req.body;
    if (typeof vendorCode !== 'string' || typeof password !== 'string' || password.length > 200) return res.status(400).json({ message: 'Enter a valid login code and password.' });
    const identifier = vendorCode.trim();
    const partner = await Partner.findOne({ $or: [{ vendorCode: identifier }, { email: identifier.toLowerCase() }] }).populate('branches');
    if (!partner) {
      const staff = await TeamMember.findOne({ staffCode: vendorCode.trim().toUpperCase(), deletedAt: null }).select('+password');
      if (!staff || !(await staff.matchPassword(password))) return res.status(401).json({ message: 'Invalid login code or password' });
      const owner = await Partner.findById(staff.partner).populate('branches');
      if (!owner) return res.status(401).json({ message: 'Account unavailable' });
      if (owner.status && owner.status !== 'active') return res.status(403).json({ message: 'This owner account is not active.' });
      res.set('Cache-Control', 'no-store');
      return res.json({
        _id: staff._id, partnerId: owner._id, vendorCode: staff.staffCode, name: staff.name, gymName: owner.name,
        branches: owner.branches.filter((branch) => staff.branches.some((id) => String(id) === String(branch._id))),
        role: 'team', modules: staff.modules, designation: staff.designation,
        modulePermissions: staff.modulePermissions || [],
        token: jwt.sign({ id: owner._id, staffId: staff._id, version: staff.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '7d' }),
      });
    }
    if (!partner || !(await partner.matchPassword(password))) {
      return res.status(401).json({ message: 'Invalid vendor code or password' });
    }
    if (partner.status && partner.status !== 'active') return res.status(403).json({ message: 'This account is awaiting approval or has been disabled. Contact Genie support.' });
    res.json({
      _id: partner._id,
      vendorCode: partner.vendorCode,
      name: partner.name,
      role: partner.role === 'superadmin' ? 'superadmin' : 'owner', modules: PORTAL_MODULES,
      branches: partner.branches,
      token: generateToken(partner._id, partner.tokenVersion || 0),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/me', protect, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(accountView(req));
});

router.post('/password', protect, async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 64 || Buffer.byteLength(newPassword, 'utf8') > 72) return res.status(400).json({ message: 'Use a password of 10 to 64 characters. Choose fewer characters when using symbols.' });
  try {
    const model = req.actor.role === 'team' ? TeamMember : Partner;
    const user = await model.findById(req.actor._id).select('+password');
    if (!user || !(await user.matchPassword(currentPassword))) return res.status(400).json({ message: 'Current password is incorrect.' });
    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    const token = req.actor.role === 'team'
      ? jwt.sign({ id: req.partner._id, staffId: user._id, version: user.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '7d' })
      : generateToken(user._id, user.tokenVersion);
    res.json({ token });
  } catch { res.status(500).json({ message: 'Unable to update password.' }); }
});

export default router;
