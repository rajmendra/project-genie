import { Router } from 'express';
import QRCode from 'qrcode';
import protect from '../middleware/auth.js';
import PlatformDocument from '../models/PlatformDocument.js';
import PlatformExpense from '../models/PlatformExpense.js';
import PlatformPlan from '../models/PlatformPlan.js';
import GymRequest from '../models/GymRequest.js';
import { outletFor, outletDetail, ownerForOutlet, outletPayload, decodeDocument, REQUIRED_DOCUMENTS, issueQr } from '../services/outlets.js';
import { handle, objectId, text, amount } from '../services/platformValidation.js';
import { fail } from '../services/memberships.js';

export const documentRouter = Router();
documentRouter.use(protect);
documentRouter.get('/:id', handle(async (req, res) => {
  objectId(req.params.id, 'document');
  const document = await PlatformDocument.findById(req.params.id).select('+data');
  if (!document) fail('Document not found.', 404);
  if (req.actor.role !== 'superadmin') {
    if (req.actor.role !== 'owner' || String(document.partner) !== String(req.partner._id)) fail('Document access denied.', 403);
    if (document.entityType === 'gym-request') {
      if (!await GymRequest.exists({ _id: document.entityId, partner: req.partner._id })) fail('Document access denied.', 403);
    } else if (document.entityType === 'outlet') await outletFor(req, String(document.entityId));
    else fail('Document access denied.', 403);
  }
  res.set({ 'Content-Type': document.mime, 'Content-Disposition': `attachment; filename="document-${document._id}.${document.mime === 'application/pdf' ? 'pdf' : document.mime === 'image/png' ? 'png' : 'jpg'}"`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(document.data);
}));

const router = Router(); router.use(protect);
router.get('/:id', handle(async (req, res) => res.json(await outletDetail(req, req.params.id))));
router.put('/:id', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id);
  Object.assign(outlet, outletPayload({ ...req.body, commissionPercent: outlet.commissionPercent || 0 }));
  await outlet.save(); res.json(outlet);
}));
router.post('/:id/documents', handle(async (req, res) => {
  if (req.actor.role !== 'owner' && req.actor.role !== 'superadmin') fail('Only the outlet owner or Super Admin can submit verification documents.', 403);
  const outlet = await outletFor(req, req.params.id); const owner = await ownerForOutlet(outlet._id);
  if (!REQUIRED_DOCUMENTS.includes(req.body.category)) fail('Choose business registration or owner identity.');
  const document = await PlatformDocument.create({ ...decodeDocument(req.body), category: req.body.category, entityType: 'outlet', entityId: outlet._id, partner: owner._id, uploadedBy: req.actor.name });
  const result = document.toObject(); delete result.data;
  res.status(201).json(result);
}));
router.get('/:id/qr', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id);
  const token = await issueQr(outlet);
  const origin = process.env.PUBLIC_APP_URL || 'https://project-genie-kappa.vercel.app';
  const url = `${origin}/check-in?outlet=${outlet._id}&token=${token}`;
  res.set('Cache-Control', 'private, no-store');
  res.json({ url, image: await QRCode.toDataURL(url, { width: 320, margin: 2 }), issuedAt: outlet.qrIssuedAt });
}));
router.post('/:id/plans', handle(async (req, res) => {
  const outlet = await outletFor(req, req.params.id);
  if (req.actor.role !== 'owner') fail('Only the owner can propose outlet plans.', 403);
  const plan = planPayload(req.body);
  res.status(201).json(await PlatformPlan.create({ ...plan, outlets: [outlet._id], proposedBy: req.partner._id, status: 'pending' }));
}));
export function planPayload(body) {
  const durationMonths = Number(body.durationMonths);
  if (![1, 2, 3, 6, 12].includes(durationMonths)) fail('Select a supported plan duration.');
  const services = Array.isArray(body.services) ? body.services.map((entry) => text(entry, 'service', 200, true)) : [];
  if (!services.length || services.length > 30) fail('Add between 1 and 30 included services.');
  const price = amount(body.amount); const listingAmount = amount(body.listingAmount, 'listing amount');
  if (listingAmount < price) fail('Listing amount cannot be less than the selling amount.');
  const image = text(body.backgroundImage, 'background image URL', 2000);
  if (image) { try { const url = new URL(image); if (url.protocol !== 'https:' || url.username || url.password) throw new Error(); } catch { fail('Use an HTTPS image URL.'); } }
  return { title: text(body.title, 'plan title', 150, true), durationMonths, services, amount: price, listingAmount, backgroundImage: image };
}
export async function attachExpenseDocument(req, expenseId) {
  objectId(expenseId, 'expense');
  if (!await PlatformExpense.exists({ _id: expenseId, deletedAt: null })) fail('Expense not found.', 404);
  const document = await PlatformDocument.create({ ...decodeDocument(req.body), category: 'receipt', entityType: 'expense', entityId: expenseId, uploadedBy: req.actor.name });
  const result = document.toObject(); delete result.data; return result;
}
export default router;
