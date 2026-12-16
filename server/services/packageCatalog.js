import GymPackage from '../models/GymPackage.js';
import { branchScope } from './branchScope.js';
export async function availablePackages(req, res) {
  try { res.json(await GymPackage.find({ partner: req.partner._id, branch: branchScope(req), archivedAt: null }).sort({ name: 1 }).lean()); }
  catch (error) { res.status(error.status || 500).json({ message: 'Unable to load gym packages.' }); }
}
