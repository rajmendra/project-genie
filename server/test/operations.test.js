import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Session from '../models/Session.js';
import TeamMember from '../models/TeamMember.js';
import Expense from '../models/Expense.js';
import authRoutes from '../routes/auth.js';
import teamRoutes from '../routes/team.js';
import sessionRoutes from '../routes/sessions.js';
import expenseRoutes from '../routes/expenses.js';
import memberRoutes from '../routes/members.js';
import { cleanupTestDatabase } from './cleanup.js';

dotenv.config({ quiet: true });
process.env.SESSION_TIME_ZONE = 'Asia/Kolkata';
const databaseName = `genie_ops_test_${randomUUID().slice(0, 8)}`;
let server, url, owner, otherOwner, branches, token, otherToken, member, staff, credentials, staffToken;
const call = async (path, method = 'GET', body, auth = token) => {
  const response = await fetch(`${url}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
};
const teamPayload = (changes = {}) => ({ name: 'Reception Team', contact: '+919876543210', whatsapp: '+919876543210', email: 'reception@example.com', designation: 'Receptionist', salary: '', branches: [String(branches[0]._id)], modules: ['My Session Master', 'My Member Master', 'My Team Master', 'My Expense Master'], ...changes });
const scan = (changes = {}) => ({ branch: String(branches[0]._id), memberId: member.memberCode, memberName: 'Ignored Name', memberType: 'Offline', slotMinutes: 90, requestKey: randomUUID(), ...changes });
before(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  branches = await Branch.create([{ code: 'OPS-A', name: 'Andheri' }, { code: 'OPS-B', name: 'Bandra' }, { code: 'OPS-C', name: 'Other Gym' }]);
  owner = await Partner.create({ vendorCode: 'OPS-OWNER', password: randomUUID(), name: 'Operations Gym', branches: branches.slice(0, 2).map((branch) => branch._id) });
  otherOwner = await Partner.create({ vendorCode: 'OTHER-OWNER', password: randomUUID(), name: 'Other Gym', branches: [branches[2]._id] });
  token = jwt.sign({ id: owner._id }, process.env.JWT_SECRET); otherToken = jwt.sign({ id: otherOwner._id }, process.env.JWT_SECRET);
  member = await Member.create({ partner: owner._id, branch: branches[0]._id, name: 'Manual', surname: 'Member' });
  await Promise.all([TeamMember.init(), Session.init()]);
  const app = express(); app.use(express.json());
  app.use('/api/auth', authRoutes); app.use('/api/team', teamRoutes); app.use('/api/sessions', sessionRoutes); app.use('/api/expenses', expenseRoutes); app.use('/api/members', memberRoutes);
  server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try { await cleanupTestDatabase(databaseName); }
  finally { await mongoose.disconnect(); }
});

test('team creation validates required fields, branch ownership and selected modules', async () => {
  for (const change of [{ branches: [] }, { branches: [String(branches[2]._id)] }, { modules: [] }, { modules: ['Fake Module'] }, { name: '' }, { email: 'not-email' }, { salary: -1 }]) {
    assert.ok((await call('/team', 'POST', teamPayload(change))).status >= 400);
  }
  assert.equal(await TeamMember.countDocuments(), 0);
  const created = await call('/team', 'POST', teamPayload());
  assert.equal(created.status, 201); staff = created.data.member; credentials = created.data.credentials;
  assert.match(staff.staffCode, /^TM-/); assert.equal(staff.salary, null); assert.equal(staff.password, undefined);
  assert.ok(credentials.initialPassword.length >= 16);
  const stored = await TeamMember.findById(staff._id).select('+password'); assert.notEqual(stored.password, credentials.initialPassword);
  assert.equal((await call('/team', 'POST', teamPayload())).status, 409);
  assert.equal((await call('/team')).data.members[0].password, undefined);
});

test('staff login returns only assigned branches and menu modules', async () => {
  const logged = await call('/auth/login', 'POST', { vendorCode: credentials.staffCode, password: credentials.initialPassword }, null);
  assert.equal(logged.status, 200); staffToken = logged.data.token;
  assert.equal(logged.data.role, 'team'); assert.equal(logged.data.branches.length, 1); assert.equal(logged.data.branches[0].name, 'Andheri');
  const me = await call('/auth/me', 'GET', undefined, staffToken); assert.equal(me.data._id, staff._id); assert.equal(me.data.password, undefined);
  assert.equal((await call('/members?branch=' + branches[1]._id, 'GET', undefined, staffToken)).status, 403);
  assert.equal((await call('/sessions/panel?branch=' + branches[0]._id, 'GET', undefined, staffToken)).status, 200);
});

test('staff cannot escalate permissions, change own access or manage another tenant', async () => {
  assert.equal((await call(`/team/${staff._id}`, 'PUT', teamPayload(), staffToken)).status, 403);
  assert.equal((await call('/team', 'POST', teamPayload({ email: 'elevate@example.com', modules: ['My Wallet Master'] }), staffToken)).status, 403);
  assert.equal((await call('/team', 'POST', teamPayload({ email: 'branch@example.com', branches: [String(branches[1]._id)] }), staffToken)).status, 403);
  assert.equal((await call(`/team/${staff._id}`, 'DELETE', undefined, otherToken)).status, 404);
  const expense = await Expense.create({ partner: owner._id, branch: branches[1]._id, category: 'Other', amount: 10, paymentMode: 'Cash' });
  const attack = await call(`/expenses/${expense._id}`, 'PUT', { branch: String(branches[0]._id), amount: 1 }, staffToken);
  assert.equal(attack.status, 404); assert.equal((await Expense.findById(expense._id)).amount, 10);
});

test('manual offline QR scan is saved directly as active with canonical member details and server times', async () => {
  const before = Date.now();
  const response = await call('/sessions/scan', 'POST', scan({ startTime: '2000-01-01', status: 'completed' }), staffToken);
  assert.equal(response.status, 201); assert.equal(response.data.session.memberName, 'Manual Member'); assert.equal(response.data.session.status, 'active');
  assert.equal(response.data.session.source, 'manual-qr'); assert.ok(new Date(response.data.session.startTime).getTime() >= before);
  assert.equal(new Date(response.data.session.endTime) - new Date(response.data.session.startTime), 90 * 60000);
  const panel = await call(`/sessions/panel?branch=${branches[0]._id}`, 'GET', undefined, staffToken);
  assert.equal(panel.data.active.length, 1); assert.equal(panel.data.history.length, 0); assert.equal(panel.data.timeZone, 'Asia/Kolkata');
});

test('duplicate and concurrent scans cannot create duplicate active sessions', async () => {
  const responses = await Promise.all([1, 2].map(() => call('/sessions/scan', 'POST', scan(), staffToken)));
  assert.ok(responses.every((response) => response.status === 200 && response.data.alreadyActive));
  const payload = scan({ memberId: 'APP-ONLINE', memberName: 'Online Entry', memberType: 'Online', slotMinutes: 60 });
  const concurrent = await Promise.all([1, 2].map(() => call('/sessions/scan', 'POST', payload, staffToken)));
  assert.ok(concurrent.every((response) => response.status === 200 || response.status === 201));
  assert.equal(await Session.countDocuments({ memberId: 'APP-ONLINE', status: 'active' }), 1);
  const panel = await call(`/sessions/panel?branch=${branches[0]._id}`);
  assert.equal(panel.data.active[0].memberId, 'APP-ONLINE');
});

test('unknown offline IDs, invalid slots and cross-branch scans are rejected', async () => {
  assert.equal((await call('/sessions/scan', 'POST', scan({ memberId: 'NOT-A-MEMBER' }))).status, 404);
  assert.equal((await call('/sessions/scan', 'POST', scan({ slotMinutes: 120 }))).status, 400);
  assert.equal((await call('/sessions/scan', 'POST', scan({ branch: String(branches[1]._id) }), staffToken)).status, 403);
  assert.equal((await call('/sessions/scan', 'POST', scan(), otherToken)).status, 403);
  assert.equal((await call('/sessions/scan', 'POST', scan({ memberId: '{bad-json}' }))).status, 400);
});

test('expired sessions persist to today history, earlier days are excluded and QR payloads resolve', async () => {
  const now = Date.now();
  await Session.updateMany({ partner: owner._id }, { $set: { endTime: new Date(now - 1000) } });
  await Session.create({ partner: owner._id, branch: branches[0]._id, memberId: 'YESTERDAY', memberName: 'Earlier Day', startTime: new Date(now - 48 * 3600000), endTime: new Date(now - 47 * 3600000), status: 'completed' });
  let panel = await call(`/sessions/panel?branch=${branches[0]._id}`);
  assert.equal(panel.data.active.length, 0); assert.equal(panel.data.history.length, 2);
  assert.equal((await Session.findOne({ memberId: member.memberCode })).status, 'completed');
  const scanned = await call('/sessions/scan', 'POST', scan({ memberId: JSON.stringify({ memberCode: member.memberCode }) }));
  assert.equal(scanned.status, 201);
  const urlScan = await call('/sessions/scan', 'POST', scan({ memberId: `https://example.com/checkin?memberId=${member.memberCode}` }));
  assert.equal(urlScan.status, 200); assert.equal(urlScan.data.alreadyActive, true);
});

test('branch slot settings persist and affect only new check-ins', async () => {
  assert.equal((await call('/sessions/settings', 'PATCH', { branch: String(branches[0]._id), slotMinutes: 60 }, staffToken)).status, 200);
  const response = await call('/sessions/scan', 'POST', { branch: String(branches[0]._id), memberType: 'Online', memberId: 'APP-NEW', memberName: 'New Entry', requestKey: randomUUID() });
  assert.equal(response.status, 201); assert.equal(response.data.session.slotMinutes, 60);
  assert.equal((await Session.findOne({ memberId: member.memberCode, status: 'active' })).slotMinutes, 90);
  assert.equal((await call('/sessions/settings', 'PATCH', { branch: String(branches[0]._id), slotMinutes: 30 })).status, 400);
});

test('access updates take effect on existing tokens and password reset invalidates prior sessions', async () => {
  const update = await call(`/team/${staff._id}`, 'PUT', teamPayload({ modules: ['My Member Master'], salary: 25000 }));
  assert.equal(update.status, 200); assert.equal(update.data.member.salary, 25000);
  assert.equal((await call(`/sessions/panel?branch=${branches[0]._id}`, 'GET', undefined, staffToken)).status, 403);
  assert.equal((await call('/auth/me', 'GET', undefined, staffToken)).data.modules.length, 1);
  const reset = await call(`/team/${staff._id}/reset-password`, 'POST'); assert.equal(reset.status, 200);
  assert.equal((await call('/auth/me', 'GET', undefined, staffToken)).status, 401);
  assert.equal((await call('/auth/login', 'POST', { vendorCode: credentials.staffCode, password: credentials.initialPassword }, null)).status, 401);
  credentials = reset.data.credentials;
  const login = await call('/auth/login', 'POST', { vendorCode: credentials.staffCode, password: credentials.initialPassword }, null); staffToken = login.data.token;
  const changed = await call('/auth/password', 'POST', { currentPassword: credentials.initialPassword, newPassword: 'NewSecretPassword-123' }, staffToken);
  assert.equal(changed.status, 200); assert.equal((await call('/auth/me', 'GET', undefined, staffToken)).status, 401);
  staffToken = changed.data.token;
  assert.equal((await call('/auth/me', 'GET', undefined, staffToken)).status, 200);
});

test('deleted team accounts disappear and their login is disabled immediately', async () => {
  assert.equal((await call(`/team/${staff._id}`, 'DELETE')).status, 200);
  assert.equal((await call('/team')).data.members.length, 0);
  assert.equal((await call('/auth/me', 'GET', undefined, staffToken)).status, 401);
});
