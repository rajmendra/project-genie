import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import GymPackage from '../models/GymPackage.js';
import Member from '../models/Member.js';
import TeamMember from '../models/TeamMember.js';
import PlatformDocument from '../models/PlatformDocument.js';
import adminRoutes from '../routes/admin.js';
import outletRoutes, { documentRouter } from '../routes/outlets.js';
import authRoutes from '../routes/auth.js';
import memberRoutes from '../routes/members.js';
import messageRoutes from '../routes/messages.js';
import sessionRoutes from '../routes/sessions.js';
import gymRequestRoutes from '../routes/gymRequests.js';
import { cleanupTestDatabase } from './cleanup.js';
import { today } from '../services/memberships.js';

dotenv.config({ quiet: true });
const databaseName = `genie_workspace_${randomUUID().slice(0, 8)}`;
let server, origin, adminToken, ownerToken, owner, credentials, outlet, plan, user;
const request = async (path, method = 'GET', body, token = adminToken) => {
  const response = await fetch(`${origin}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
};
before(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  const admin = await Partner.create({ name: 'Flow Admin', vendorCode: 'FLOW-ADMIN', password: randomUUID(), role: 'superadmin' });
  adminToken = jwt.sign({ id: admin._id }, process.env.JWT_SECRET);
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const app = express(); app.use(express.json({ limit: '3mb' }));
  for (const [path, route] of Object.entries({ admin: adminRoutes, outlets: outletRoutes, documents: documentRouter, auth: authRoutes, members: memberRoutes, messages: messageRoutes, sessions: sessionRoutes, 'gym-requests': gymRequestRoutes })) app.use(`/api/${path}`, route);
  server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); try { await cleanupTestDatabase(databaseName); } finally { await mongoose.disconnect(); } });

test('owner onboarding stays pending, email login follows approval and inactive owners lose access', async () => {
  const created = await request('/admin/owners', 'POST', { name: 'Flow Owner', email: 'flow.owner@example.invalid', phone: '9876501001', remark: 'Onboarding test' });
  assert.equal(created.status, 201, JSON.stringify(created.data)); owner = created.data.owner; credentials = created.data.credentials;
  assert.equal(owner.status, 'pending'); assert.equal(owner.password, undefined);
  assert.equal((await request('/auth/login', 'POST', { vendorCode: credentials.email, password: credentials.password })).status, 403);
  assert.equal((await request(`/admin/owners/${owner._id}/status`, 'PATCH', { status: 'active' })).status, 200);
  const login = await request('/auth/login', 'POST', { vendorCode: credentials.email, password: credentials.password }); assert.equal(login.status, 200); ownerToken = login.data.token;
  assert.equal((await request('/admin/owners', 'GET', undefined, ownerToken)).status, 403);
  assert.equal((await request('/messages', 'POST', { subject: 'Initial setup', body: 'No outlet assigned yet.' }, ownerToken)).status, 201);
  const firstRequest = await request('/gym-requests', 'POST', { gymName: 'First outlet application', location: 'Mumbai', contactName: 'Flow Owner', contactPhone: '9876501001', email: credentials.email, requestKey: randomUUID() }, ownerToken);
  assert.equal(firstRequest.status, 201, JSON.stringify(firstRequest.data)); assert.equal(firstRequest.data.branch, null);
});
test('outlet verification gates approval and QR, rejects invalid file types and keeps documents private', async () => {
  const created = await request('/admin/outlets', 'POST', { owner: owner._id, name: 'Flow Outlet', location: 'Mumbai', contactName: 'Flow Owner', contactPhone: '9876501001', email: credentials.email, commissionPercent: 20 });
  assert.equal(created.status, 201, JSON.stringify(created.data)); outlet = created.data;
  assert.equal((await request(`/outlets/${outlet._id}/qr`)).status, 409);
  assert.equal((await request(`/admin/outlets/${outlet._id}/status`, 'PATCH', { status: 'approved' })).status, 409);
  for (const category of ['business-registration', 'owner-identity']) {
    const invalid = await request(`/outlets/${outlet._id}/documents`, 'POST', { category, name: 'bad.pdf', mime: 'application/pdf', base64: Buffer.from('<script>bad</script>').toString('base64') }); assert.equal(invalid.status, 400);
    const file = await request(`/outlets/${outlet._id}/documents`, 'POST', { category, name: `${category}.pdf`, mime: 'application/pdf', base64: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') });
    assert.equal(file.status, 201, JSON.stringify(file.data)); assert.equal(file.data.data, undefined);
    assert.equal((await request(`/admin/documents/${file.data._id}`, 'PATCH', { status: 'verified' })).status, 200);
    const download = await fetch(`${origin}/api/documents/${file.data._id}`, { headers: { Authorization: `Bearer ${ownerToken}` } }); assert.equal(download.status, 200); assert.equal(download.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal((await request(`/admin/outlets/${outlet._id}/status`, 'PATCH', { status: 'approved' })).status, 200);
  const qr = await request(`/outlets/${outlet._id}/qr`); assert.equal(qr.status, 200); assert.match(qr.data.image, /^data:image\/png;base64,/);
  const detail = await request(`/admin/outlets/${outlet._id}`); assert.equal(detail.status, 200); assert.equal(detail.data.verified, true);
  const refreshed = await request('/auth/login', 'POST', { vendorCode: credentials.email, password: credentials.password }); ownerToken = refreshed.data.token;
});
test('outlet-only staff access does not disclose verification files or expense details', async () => {
  const employee = await TeamMember.create({ partner: owner._id, name: 'Outlet Viewer', contact: '9876501099', whatsapp: '9876501099', email: 'outlet.viewer@example.invalid', password: randomUUID(), designation: 'Branch Manager', branches: [outlet._id], modules: ['My Branch Master'] });
  const staffToken = jwt.sign({ id: owner._id, staffId: employee._id, version: 0 }, process.env.JWT_SECRET);
  const detail = await request(`/outlets/${outlet._id}`, 'GET', undefined, staffToken); assert.equal(detail.status, 200); assert.deepEqual(detail.data.documents, []); assert.deepEqual(detail.data.expenses, []); assert.deepEqual(detail.data.trainers, []);
  const file = await PlatformDocument.findOne({ entityId: outlet._id });
  assert.equal((await request(`/documents/${file._id}`, 'GET', undefined, staffToken)).status, 403);
  const other = await Partner.create({ name: 'Other Owner', vendorCode: 'FLOW-OTHER', password: randomUUID() });
  const otherToken = jwt.sign({ id: other._id }, process.env.JWT_SECRET);
  assert.equal((await request(`/documents/${file._id}`, 'GET', undefined, otherToken)).status, 403);
});
test('plan approval publishes canonical packages and saved invoices retain the commission snapshot', async () => {
  const created = await request('/admin/plans', 'POST', { title: 'Flow Strength', durationMonths: 1, services: ['Gym access'], amount: 100, listingAmount: 150, outlets: [outlet._id] });
  assert.equal(created.status, 201, JSON.stringify(created.data)); plan = created.data;
  assert.equal(await GymPackage.countDocuments({ platformPlan: plan._id }), 0);
  assert.equal((await request(`/admin/plans/${plan._id}/status`, 'PATCH', { status: 'approved' })).status, 200);
  const published = await GymPackage.findOne({ platformPlan: plan._id }); assert.equal(published.price, 100);
  const enrolled = await request('/members', 'POST', { branch: outlet._id, name: 'Flow', surname: 'User', phoneNumber: '9876501002', email: 'flow.user@example.invalid', startDate: today(), packageId: String(published._id), planMonths: 1, totalAmount: 100, paidAmount: 100, paymentMode: 'Cash', requestKey: randomUUID() }, ownerToken);
  assert.equal(enrolled.status, 201, JSON.stringify(enrolled.data)); user = enrolled.data.member;
  assert.equal(enrolled.data.invoice.platformCommissionPercent, 20);
  assert.equal(enrolled.data.admission.package, String(published._id));
  assert.equal(enrolled.data.admission.packageSnapshot.price, 100);
  const dashboard = await request('/admin/dashboard'); assert.equal(dashboard.status, 200, JSON.stringify(dashboard.data)); assert.equal(dashboard.data.collections, 100); assert.equal(dashboard.data.gain, 20);
  for (const type of ['owners', 'outlets', 'users', 'remittances']) assert.equal((await request(`/admin/reports/${type}`)).status, 200);
});
test('platform expense audit and receipts work; soft deletion removes expense totals only', async () => {
  const expense = await request('/admin/expenses', 'POST', { category: 'Hosting', amount: 5, date: today(), paymentMode: 'Bank Transfer', description: 'Platform hosting', branch: outlet._id }); assert.equal(expense.status, 201);
  const edited = await request(`/admin/expenses/${expense.data._id}`, 'PUT', { category: 'Hosting', amount: 7, date: today(), paymentMode: 'Bank Transfer', description: 'Updated', branch: outlet._id }); assert.equal(edited.status, 200); assert.equal(edited.data.history[0].amount, 5);
  assert.equal((await request('/admin/dashboard')).data.profit, 13);
  assert.equal((await request(`/admin/expenses/${expense.data._id}`, 'DELETE')).status, 200);
  assert.equal((await request('/admin/dashboard')).data.profit, 20);
});
test('support replies expose public remarks but never internal remarks to the owner', async () => {
  const created = await request('/messages', 'POST', { branch: outlet._id, subject: 'Flow help', body: 'Please review.' }, ownerToken); assert.equal(created.status, 201);
  assert.equal((await request(`/admin/support/${created.data._id}`, 'PATCH', { status: 'in-progress', remark: 'Internal verification note', internal: true })).status, 200);
  assert.equal((await request(`/admin/support/${created.data._id}`, 'PATCH', { status: 'resolved', remark: 'Public resolution', internal: false })).status, 200);
  const messages = await request('/messages?branch=ALL', 'GET', undefined, ownerToken); assert.equal(messages.data[0].remarks.length, 1); assert.equal(messages.data[0].remarks[0].text, 'Public resolution');
  assert.equal((await request(`/messages/${created.data._id}/replies`, 'POST', { text: 'Thank you.' }, ownerToken)).status, 200);
});
test('Excel import validates rows, detects duplicates, commits atomically and retries without duplicates', async () => {
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('owners'); sheet.addRow(['name', 'email', 'phone', 'remark']); sheet.addRow(['Imported Owner', 'imported.flow@example.invalid', '9876501003', 'Import test']);
  const body = { entity: 'owners', base64: Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64') };
  const preview = await request('/admin/imports/preview', 'POST', body); assert.equal(preview.status, 201, JSON.stringify(preview.data)); assert.deepEqual(preview.data.rows[0].errors, []);
  const committed = await request(`/admin/imports/${preview.data._id}/commit`, 'POST'); assert.equal(committed.status, 200, JSON.stringify(committed.data)); assert.equal(committed.data.count, 1);
  const retry = await request(`/admin/imports/${preview.data._id}/commit`, 'POST'); assert.equal(retry.data.repeated, true); assert.equal(retry.data.credentials, undefined);
  const duplicate = await request('/admin/imports/preview', 'POST', body); assert.ok(duplicate.data.rows[0].errors.length);
  assert.equal((await request(`/admin/imports/${duplicate.data._id}/commit`, 'POST')).status, 400);
});
test('blocked users cannot check in and blocking an owner revokes issued owner tokens', async () => {
  assert.equal((await request(`/admin/users/${user._id}/status`, 'PATCH', { status: 'blocked', reason: 'Access review' })).status, 200);
  const scan = await request('/sessions/scan', 'POST', { branch: outlet._id, memberId: user.memberCode, memberType: 'Offline', requestKey: randomUUID() }, ownerToken); assert.equal(scan.status, 403);
  assert.equal((await Member.findById(user._id)).status, 'blocked');
  assert.equal((await request(`/admin/owners/${owner._id}/status`, 'PATCH', { status: 'blocked', reason: 'Account review' })).status, 200);
  assert.equal((await request('/auth/me', 'GET', undefined, ownerToken)).status, 401);
  assert.equal((await Partner.findById(owner._id)).status, 'blocked');
  assert.equal((await Branch.findById(outlet._id)).name, 'Flow Outlet');
});
test('owner denial and soft deactivation preserve outlet history and can be restored', async () => {
  for (const status of ['denied', 'deleted']) {
    const response = await request(`/admin/owners/${owner._id}/status`, 'PATCH', { status, reason: 'Lifecycle test' }); assert.equal(response.status, 200);
    assert.equal((await request('/auth/login', 'POST', { vendorCode: credentials.email, password: credentials.password })).status, 403);
    assert.equal((await Branch.findById(outlet._id)).name, 'Flow Outlet');
  }
  assert.equal((await request(`/admin/owners/${owner._id}/status`, 'PATCH', { status: 'active' })).status, 200);
  const login = await request('/auth/login', 'POST', { vendorCode: credentials.email, password: credentials.password }); assert.equal(login.status, 200);
  assert.ok(login.data.branches.some((branch) => branch._id === outlet._id));
});
test('legacy owners without role/status fields remain visible to platform administration', async () => {
  await Partner.collection.updateOne({ _id: new mongoose.Types.ObjectId(owner._id) }, { $unset: { role: '', status: '' } });
  const owners = await request('/admin/owners?status=active'); assert.ok(owners.data.rows.some((record) => record._id === owner._id));
  const options = await request('/admin/options'); assert.ok(options.data.owners.some((record) => record._id === owner._id));
  const detail = await request(`/admin/outlets/${outlet._id}`); assert.equal(detail.status, 200); assert.equal(detail.data.owner._id, owner._id);
});
