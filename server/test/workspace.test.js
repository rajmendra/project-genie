import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import TeamMember from '../models/TeamMember.js';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Expense from '../models/Expense.js';
import Notification from '../models/Notification.js';
import GymRequest from '../models/GymRequest.js';
import Session from '../models/Session.js';
import Lead from '../models/Lead.js';
import memberRoutes from '../routes/members.js';
import expenseRoutes from '../routes/expenses.js';
import notificationRoutes from '../routes/notifications.js';
import gymRequestRoutes from '../routes/gymRequests.js';
import dashboardRoutes from '../routes/dashboard.js';
import sessionRoutes from '../routes/sessions.js';
import teamRoutes from '../routes/team.js';
import authRoutes from '../routes/auth.js';
import { today } from '../services/memberships.js';
import { cleanupTestDatabase } from './cleanup.js';
dotenv.config({ quiet: true });
const databaseName = `genie_workspace_${randomUUID().slice(0, 8)}`; let server, url, branches, owner, otherOwner, admin, staff, token, otherToken, adminToken, staffToken, member, expense, gymRequest;
const adminPassword = randomUUID();
const call = async (path, method = 'GET', body, auth = token) => { const response = await fetch(`${url}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; };
const admission = (changes = {}) => ({ branch: String(branches[0]._id), name: 'Custom', surname: 'Dates', planMonths: 'custom', planType: 'custom', startDate: today(), endDate: `${Number(today().slice(0, 4)) + 1}-01-15`, totalAmount: 1000, paidAmount: 400, paymentMode: 'UPI', requestKey: randomUUID(), ...changes });
const gymPayload = (changes = {}) => ({ branch: String(branches[0]._id), gymName: 'New Gym', location: 'Mumbai Test Location', contactName: 'Owner', contactPhone: '9876543210', email: 'owner@example.invalid', note: 'New branch request', requestKey: randomUUID(), ...changes });
before(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  branches = await Branch.create([{ code: 'WORK-A', name: 'Andheri' }, { code: 'WORK-B', name: 'Bandra' }, { code: 'WORK-X', name: 'Other Tenant' }]);
  owner = await Partner.create({ vendorCode: 'WORK-OWNER', name: 'Workspace Gym', password: randomUUID(), branches: branches.slice(0, 2).map((branch) => branch._id) });
  otherOwner = await Partner.create({ vendorCode: 'WORK-OTHER', name: 'Other Gym', password: randomUUID(), branches: [branches[2]._id] });
  admin = await Partner.create({ vendorCode: 'WORK-ADMIN', name: 'Super Admin', password: adminPassword, role: 'superadmin', branches: [] });
  staff = await TeamMember.create({ partner: owner._id, name: 'View Staff', contact: '9876543211', whatsapp: '9876543211', email: 'view@example.invalid', password: randomUUID(), designation: 'Branch Manager', branches: [branches[0]._id], modules: ['Dashboard', 'My Member Master', 'My Expense Master', 'My Team Master', 'Notification', 'My Branch Master', 'My Session Master'], modulePermissions: ['My Member Master', 'My Expense Master', 'Notification', 'My Branch Master', 'My Team Master'].map((module) => ({ module, create: false, edit: false, delete: false })) });
  token = jwt.sign({ id: owner._id }, process.env.JWT_SECRET); otherToken = jwt.sign({ id: otherOwner._id }, process.env.JWT_SECRET); adminToken = jwt.sign({ id: admin._id }, process.env.JWT_SECRET); staffToken = jwt.sign({ id: owner._id, staffId: staff._id, version: 0 }, process.env.JWT_SECRET);
  await Promise.all([Member.init(), Invoice.init(), GymRequest.init(), Notification.init(), Session.init()]);
  const app = express(); app.use(express.json()); for (const [route, handler] of Object.entries({ auth: authRoutes, members: memberRoutes, expenses: expenseRoutes, notifications: notificationRoutes, 'gym-requests': gymRequestRoutes, dashboard: dashboardRoutes, sessions: sessionRoutes, team: teamRoutes })) app.use(`/api/${route}`, handler);
  server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); try { await cleanupTestDatabase(databaseName); } finally { await mongoose.disconnect(); } });
test('custom membership dates and payment mode persist to admission and immutable invoice', async () => {
  const response = await call('/members', 'POST', admission()); assert.equal(response.status, 201, JSON.stringify(response.data)); member = response.data;
  assert.equal(member.admission.planType, 'custom'); assert.equal(member.admission.membershipDuration, 'Custom dates'); assert.equal(member.admission.paymentMode, 'UPI'); assert.equal(member.invoice.paymentMode, 'UPI'); assert.equal(member.admission.endDate.slice(0, 10), admission().endDate);
  for (const changes of [{ endDate: '2026-02-30' }, { endDate: today() }, { paymentMode: 'Crypto' }]) assert.equal((await call('/members', 'POST', admission(changes))).status, 400);
  assert.equal(await Member.countDocuments(), 1);
});
test('All gyms reads combine only assigned branches for owners and current staff tokens', async () => {
  assert.equal((await call('/members', 'POST', admission({ branch: String(branches[1]._id), name: 'Bandra' }))).status, 201);
  assert.equal((await call('/members?branch=ALL')).data.length, 2); assert.equal((await call('/members?branch=ALL', 'GET', undefined, staffToken)).data.length, 1);
  assert.equal((await call('/members?branch=ALL', 'GET', undefined, otherToken)).data.length, 0);
  assert.equal((await call(`/members?branch=${branches[2]._id}`)).status, 403);
  assert.equal((await call('/members', 'POST', admission({ branch: 'ALL' }))).status, 403);
});
test('per-module action permissions block writes and take effect immediately on existing staff tokens', async () => {
  const payload = { branch: String(branches[0]._id), amount: 100, category: 'Rent', paymentMode: 'Cash', date: today() };
  assert.equal((await call('/expenses', 'POST', payload, staffToken)).status, 403);
  await TeamMember.updateOne({ _id: staff._id }, { $set: { 'modulePermissions.$[permission].create': true } }, { arrayFilters: [{ 'permission.module': 'My Expense Master' }] });
  const created = await call('/expenses', 'POST', payload, staffToken); assert.equal(created.status, 201, JSON.stringify(created.data)); expense = created.data;
  assert.equal((await call(`/expenses/${expense._id}`, 'PUT', { amount: 200 }, staffToken)).status, 403);
  assert.equal((await call(`/expenses/${expense._id}`, 'DELETE', undefined, staffToken)).status, 403);
  assert.equal((await call('/expenses?branch=ALL', 'GET', undefined, staffToken)).data.length, 1);
});
test('expense editing validates amounts, retains audit history and cannot move tenant/branch; deletion is soft', async () => {
  assert.equal((await call(`/expenses/${expense._id}`, 'PUT', { amount: 0 })).status, 400);
  assert.equal((await call(`/expenses/${expense._id}`, 'PUT', { branch: String(branches[1]._id), amount: 200 })).status, 400);
  await Expense.updateOne({ _id: expense._id }, { date: null });
  const edited = await call(`/expenses/${expense._id}`, 'PUT', { amount: 125.50, paymentMode: 'Bank Transfer', description: 'Rent adjusted', date: today(), partner: otherOwner._id });
  assert.equal(edited.status, 200); assert.equal(edited.data.partner, String(owner._id)); assert.equal(edited.data.editHistory[0].previousAmount, 100); assert.equal(edited.data.editHistory[0].newAmount, 125.5);
  assert.equal((await call(`/expenses/${expense._id}`, 'DELETE', undefined, otherToken)).status, 404);
  assert.equal((await call(`/expenses/${expense._id}`, 'DELETE')).status, 200); assert.equal((await Expense.findById(expense._id)).status, 'deleted'); assert.equal((await call('/expenses?branch=ALL')).data.length, 0);
});
test('manual notifications use the authenticated creator, fixed Team type and idempotency without cross-branch leaks', async () => {
  const body = { branch: String(branches[0]._id), title: 'Maintenance', message: 'Gym closes at 8 PM today.', priority: 'high', type: 'system', createdBy: 'Fake Admin', requestKey: randomUUID() };
  assert.equal((await call('/notifications', 'POST', body, staffToken)).status, 403);
  const created = await call('/notifications', 'POST', body); assert.equal(created.status, 201); assert.equal(created.data.type, 'team'); assert.equal(created.data.createdBy, 'Workspace Gym');
  const retry = await call('/notifications', 'POST', body); assert.equal(retry.data._id, created.data._id); assert.equal(await Notification.countDocuments(), 1);
  assert.equal((await call('/notifications', 'POST', { ...body, title: 'Other' })).status, 409);
  assert.equal((await call('/notifications?branch=ALL', 'GET', undefined, otherToken)).data.length, 0);
  assert.equal((await call(`/notifications/${created.data._id}/read`, 'PATCH', undefined, otherToken)).status, 404);
  assert.equal((await call(`/notifications/${created.data._id}/read`, 'PATCH', undefined, staffToken)).status, 200);
});
test('gym requests enter a pending queue, cannot auto-approve and cannot be duplicated on retry', async () => {
  const body = gymPayload({ status: 'approved' }); const response = await call('/gym-requests', 'POST', body); assert.equal(response.status, 201); gymRequest = response.data; assert.equal(gymRequest.status, 'pending');
  assert.equal((await call('/gym-requests', 'POST', body)).data._id, gymRequest._id); assert.equal(await GymRequest.countDocuments(), 1);
  assert.equal((await call('/gym-requests/admin')).status, 403);
  assert.equal((await call(`/gym-requests/admin/${gymRequest._id}`, 'PATCH', { status: 'approved' })).status, 403);
  const forged = jwt.sign({ id: owner._id, role: 'superadmin' }, process.env.JWT_SECRET); assert.equal((await call('/gym-requests/admin', 'GET', undefined, forged)).status, 403);
  assert.equal((await call('/gym-requests?branch=ALL', 'GET', undefined, otherToken)).data.length, 0);
});
test('only a real Super Admin can approve, and approval creates/assigns exactly one gym', async () => {
  const response = await call(`/gym-requests/admin/${gymRequest._id}`, 'PATCH', { status: 'approved', reviewNote: 'Approved' }, adminToken); assert.equal(response.status, 200, JSON.stringify(response.data));
  const approved = await Branch.findById(response.data.approvedBranch); assert.equal(approved.name, gymRequest.gymName); assert.equal(approved.location, gymRequest.location);
  assert.ok((await Partner.findById(owner._id)).branches.some((id) => String(id) === String(approved._id)));
  assert.equal((await call(`/gym-requests/admin/${gymRequest._id}`, 'PATCH', { status: 'approved' }, adminToken)).status, 409); assert.equal(await Branch.countDocuments(), 4);
  assert.equal((await call('/gym-requests/admin', 'GET', undefined, adminToken)).data[0].status, 'approved');
});
test('Super Admin rejection requires a reason and does not create a gym', async () => {
  const created = await call('/gym-requests', 'POST', gymPayload({ gymName: 'Rejected Gym' }));
  assert.equal((await call(`/gym-requests/admin/${created.data._id}`, 'PATCH', { status: 'rejected' }, adminToken)).status, 400);
  const result = await call(`/gym-requests/admin/${created.data._id}`, 'PATCH', { status: 'rejected', reviewNote: 'Missing documentation' }, adminToken); assert.equal(result.status, 200); assert.equal(result.data.reviewNote, 'Missing documentation'); assert.equal(await Branch.countDocuments(), 4);
});
test('dashboard aggregates actual assigned data and no longer exposes wallet metrics', async () => {
  const data = (await call('/dashboard?branch=ALL')).data; assert.equal(data.activeMembers, 2); assert.equal(data.members, 2); assert.equal(data.monthlyCollection, 800); assert.equal(data.monthlyExpenses, 0); assert.equal(data.walletBalance, undefined); assert.equal(data.daily.length, 7);
  const staffData = (await call('/dashboard?branch=ALL', 'GET', undefined, staffToken)).data; assert.equal(staffData.members, 1); assert.equal(staffData.monthlyCollection, 400);
});
test('session history date filters include earlier days without exposing other gyms', async () => {
  await Session.create({ partner: owner._id, branch: branches[0]._id, memberId: 'OLD-SESSION', memberName: 'History Member', memberType: 'Online', startTime: '2026-01-01T08:00:00Z', endTime: '2026-01-01T09:00:00Z', completedAt: '2026-01-01T09:00:00Z', status: 'completed' });
  assert.equal((await call('/sessions/panel?branch=ALL')).data.history.length, 0);
  assert.equal((await call('/sessions/panel?branch=ALL&from=2026-01-01&to=2026-01-01')).data.history.length, 1);
  assert.equal((await call('/sessions/panel?branch=ALL&from=2026-01-01&to=2026-01-01', 'GET', undefined, otherToken)).data.history.length, 0);
  assert.equal((await call('/sessions/panel?branch=ALL&from=2026-02-01&to=2026-01-01')).status, 400);
});

test('changing a Super Admin password revokes previous owner/admin tokens', async () => {
  const updated = await call('/auth/password', 'POST', { currentPassword: adminPassword, newPassword: randomUUID() }, adminToken);
  assert.equal(updated.status, 200, JSON.stringify(updated.data));
  assert.equal((await call('/gym-requests/admin', 'GET', undefined, adminToken)).status, 401);
  assert.equal((await call('/gym-requests/admin', 'GET', undefined, updated.data.token)).status, 200);
});

test('Team Master respects the selected gym without widening delegated access', async () => {
  await TeamMember.create({ partner: owner._id, name: 'Bandra Reception', contact: '9876543998', whatsapp: '9876543998', email: 'bandra@example.invalid', password: randomUUID(), designation: 'Receptionist', branches: [branches[1]._id], modules: ['Notification'] });
  assert.equal((await call('/team?branch=ALL')).data.members.length, 2);
  assert.equal((await call(`/team?branch=${branches[0]._id}`)).data.members.length, 1);
  assert.equal((await call(`/team?branch=${branches[1]._id}`)).data.members[0].name, 'Bandra Reception');
  assert.equal((await call(`/team?branch=${branches[1]._id}`, 'GET', undefined, staffToken)).status, 403);
});

test('dashboard does not disclose lead or member details from modules not assigned to staff', async () => {
  await Lead.create({ partner: owner._id, branch: branches[0]._id, leadName: 'Private Contact', phoneNumber: '9876543777', whatsappNumber: '9876543777', followUpDate: today(), followUpTime: '10:00' });
  const end = new Date(`${today()}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 3);
  await Admission.updateOne({ _id: member.admission._id }, { endDate: end });
  await TeamMember.updateOne({ _id: staff._id }, { $pull: { modules: 'My Member Master' } });
  const restricted = await call('/dashboard?branch=ALL', 'GET', undefined, staffToken); assert.equal(restricted.status, 200); assert.deepEqual(restricted.data.followUps, []); assert.deepEqual(restricted.data.expiring, []); assert.equal(restricted.data.recentInvoices, undefined);
  const full = await call('/dashboard?branch=ALL'); assert.equal(full.data.followUps[0].leadName, 'Private Contact'); assert.equal(full.data.expiring.length, 1);
});
