import { randomUUID } from 'node:crypto';
import Branch from '../models/Branch.js';
import Partner from '../models/Partner.js';
import PlatformDocument from '../models/PlatformDocument.js';
import PlatformExpense from '../models/PlatformExpense.js';
import Expense from '../models/Expense.js';
import TeamMember from '../models/TeamMember.js';
import PlatformPlan from '../models/PlatformPlan.js';
import { fail } from './memberships.js';
import { objectId, text, phone, email, amount } from './platformValidation.js';

export const REQUIRED_DOCUMENTS = ['business-registration', 'owner-identity'];
export async function outletFor(req, id) {
  objectId(id, 'outlet');
  if (req.actor.role !== 'superadmin' && !req.partner.branches.some((branch) => String(branch._id) === id)) fail('Outlet access denied.', 403);
  const outlet = await Branch.findById(id);
  if (!outlet) fail('Outlet not found.', 404);
  return outlet;
}
export async function ownerForOutlet(id, session = null) {
  const owners = await Partner.find({ branches: id, role: { $ne: 'superadmin' } }).select('_id name vendorCode email phone status').session(session).lean();
  if (owners.length !== 1) fail('This outlet must have exactly one owner before it can be managed.', 409);
  return owners[0];
}
export function outletPayload(body) {
  const commissionPercent = amount(body.commissionPercent ?? 0, 'percentage cut');
  if (commissionPercent > 100) fail('Percentage cut cannot exceed 100.');
  return { name: text(body.name, 'outlet name', 150, true), location: text(body.location, 'location', 500, true), contactName: text(body.contactName, 'contact name', 120, true), contactPhone: phone(body.contactPhone), email: email(body.email), commissionPercent };
}
export async function verification(id, session = null) {
  const documents = await PlatformDocument.find({ entityType: 'outlet', entityId: id }).sort({ createdAt: -1, _id: -1 }).session(session).lean();
  const latest = REQUIRED_DOCUMENTS.map((category) => documents.find((document) => document.category === category));
  return { documents, required: REQUIRED_DOCUMENTS, verified: latest.every((document) => document?.status === 'verified') };
}
export async function outletDetail(req, id) {
  const outlet = await outletFor(req, id);
  const owner = await ownerForOutlet(id);
  const [checks, trainers, expenses, platformExpenses, plans] = await Promise.all([
    verification(id),
    TeamMember.find({ partner: owner._id, branches: id, deletedAt: null, designation: /Trainer/ }).select('name designation email contact staffCode').lean(),
    Expense.find({ partner: owner._id, branch: id, status: { $ne: 'deleted' } }).sort({ date: -1 }).lean(),
    req.actor.role === 'superadmin' ? PlatformExpense.find({ branch: id, deletedAt: null }).sort({ date: -1 }).lean() : [],
    PlatformPlan.find({ outlets: id }).sort({ createdAt: -1 }).lean(),
  ]);
  const staff = req.actor.role === 'team';
  return { outlet, owner, ...checks, documents: staff ? [] : checks.documents,
    trainers: staff && !req.actor.modules.includes('My Team Master') ? [] : trainers,
    expenses: staff && !req.actor.modules.includes('My Expense Master') ? [] : expenses,
    platformExpenses, plans };
}
export function decodeDocument(body) {
  const name = text(body.name, 'filename', 150, true).replace(/[\r\n/\\]/g, '_');
  if (typeof body.base64 !== 'string' || body.base64.length > 1400000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(body.base64)) fail('Choose a PDF, JPG or PNG file up to 1 MB.');
  const data = Buffer.from(body.base64, 'base64');
  if (!data.length || data.length > 1024 * 1024) fail('Files must be between 1 byte and 1 MB.');
  const valid = body.mime === 'application/pdf' ? data.subarray(0, 5).toString() === '%PDF-' : body.mime === 'image/png' ? data.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : body.mime === 'image/jpeg' ? data[0] === 255 && data[1] === 216 && data[2] === 255 : false;
  if (!valid) fail('The file content does not match an allowed PDF, JPG or PNG format.');
  return { name, mime: body.mime, size: data.length, data };
}
export async function issueQr(outlet) {
  if (outlet.status !== 'approved' || !(await verification(outlet._id)).verified) fail('Approve the outlet and verify both required documents before issuing a QR.', 409);
  if (!outlet.qrToken) { outlet.qrToken = randomUUID(); outlet.qrIssuedAt = new Date(); await outlet.save(); }
  return outlet.qrToken;
}
