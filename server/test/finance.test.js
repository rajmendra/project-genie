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
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import TeamMember from '../models/TeamMember.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import GymPackage from '../models/GymPackage.js';
import PlanChange from '../models/PlanChange.js';
import CrmSubscription from '../models/CrmSubscription.js';
import Lead from '../models/Lead.js';
import accountRoutes from '../routes/account.js';
import planRoutes from '../routes/plans.js';
import memberRoutes from '../routes/members.js';
import walletRoutes from '../routes/wallet.js';
import leadRoutes from '../routes/leads.js';
import { today, addMonths } from '../services/memberships.js';
import { cleanupTestDatabase } from './cleanup.js';

dotenv.config({ quiet: true });
const databaseName = `genie_finance_test_${randomUUID().slice(0, 8)}`;
let server, url, owner, branches, token, staff, staffToken, gymPackage, registered;
const call = async (path, method = 'GET', body, auth = token) => {
  const response = await fetch(`${url}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
};
const entry = (changes = {}) => ({ branch: String(branches[0]._id), amount: 100, category: 'Prepaid Recharge', description: 'Confirmed bank receipt', requestKey: randomUUID(), ...changes });
const pkg = (changes = {}) => ({ branch: String(branches[0]._id), name: 'Quarterly Fitness', price: 3000, planMonths: 3, category: 'General Fitness', features: ['Gym access', 'Fitness assessment'], ...changes });
const enrollment = (changes = {}) => ({ branch: String(branches[0]._id), name: 'Package', surname: 'Member', phoneNumber: '', packageId: gymPackage._id, totalAmount: gymPackage.price, planMonths: gymPackage.planMonths,
  startDate: today(), paidAmount: 1000, paymentMode: 'UPI', requestKey: randomUUID(), ...changes });
before(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  branches = await Branch.create([{ code: 'FIN-A', name: 'Andheri' }, { code: 'FIN-B', name: 'Bandra' }, { code: 'FIN-X', name: 'Other Gym' }]);
  owner = await Partner.create({ vendorCode: 'FIN-OWNER', name: 'Finance Gym', password: randomUUID(), branches: branches.slice(0, 2).map((branch) => branch._id) });
  token = jwt.sign({ id: owner._id }, process.env.JWT_SECRET);
  staff = await TeamMember.create({ partner: owner._id, name: 'Account Manager', contact: '1234567890', whatsapp: '1234567890', email: 'manager@example.invalid', designation: 'Branch Manager', password: randomUUID(),
    branches: [branches[0]._id], modules: ['My Account Master', 'My Branch Master', 'My Plan / Package Master', 'My Member Master'] });
  staffToken = jwt.sign({ id: owner._id, staffId: staff._id, version: 0 }, process.env.JWT_SECRET);
  await Promise.all([Member.init(), Invoice.init(), Wallet.init(), WalletTransaction.init(), GymPackage.init(), PlanChange.init(), CrmSubscription.init()]);
  const app = express(); app.use(express.json());
  app.use('/api/account', accountRoutes); app.use('/api/plans', planRoutes); app.use('/api/members', memberRoutes); app.use('/api/wallet', walletRoutes);
  app.use('/api/leads', leadRoutes);
  server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); url = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try { await cleanupTestDatabase(databaseName); }
  finally { await mongoose.disconnect(); }
});

test('account directory uses actual assigned branches, managers and role, without leaking finance to directory-only users', async () => {
  const panel = await call('/account/panel?branch=ALL', 'GET', undefined, staffToken);
  assert.equal(panel.status, 200); assert.equal(panel.data.branches.length, 1); assert.equal(panel.data.branches[0].manager, 'Account Manager');
  assert.equal(panel.data.actorName, 'Account Manager'); assert.equal(panel.data.role, 'team'); assert.equal(panel.data.branches[0].balance, 0);
  assert.equal((await call(`/account/panel?branch=${branches[1]._id}`, 'GET', undefined, staffToken)).status, 403);
  assert.equal((await call(`/account/panel?branch=${branches[2]._id}`)).status, 403);
  await TeamMember.updateOne({ _id: staff._id }, { modules: ['My Branch Master'] });
  const directory = await call('/account/branches?branch=ALL', 'GET', undefined, staffToken);
  assert.equal(directory.status, 200); assert.equal(directory.data.branches[0].balance, null); assert.deepEqual(directory.data.transactions, []); assert.equal(directory.data.canOperate, false);
  assert.equal((await call('/account/panel?branch=ALL', 'GET', undefined, staffToken)).status, 403);
  await TeamMember.updateOne({ _id: staff._id }, { modules: staff.modules });
});

test('manual wallet ledger rejects invalid amounts, unassigned branches and admin-only adjustments', async () => {
  for (const change of [{ amount: 0 }, { amount: -10 }, { amount: .001 }, { amount: 'NaN' }, { amount: true }, { branch: 'ALL' }, { branch: '' }, { requestKey: '' }, { description: '' }]) assert.equal((await call('/account/transactions', 'POST', entry(change))).status, 400);
  for (const category of ['Super Admin Bonus', 'Refund']) assert.equal((await call('/account/transactions', 'POST', entry({ category }))).status, 403);
  assert.equal((await call('/account/transactions', 'POST', entry({ branch: String(branches[2]._id) }))).status, 403);
  assert.equal((await call('/account/transactions', 'POST', entry({ branch: String(branches[1]._id) }), staffToken)).status, 403);
  assert.equal(await WalletTransaction.countDocuments(), 0);
});

test('recharges are atomic, idempotent and immediately shared with the existing Wallet Master', async () => {
  const payload = entry({ amount: 1000.25 });
  const first = await call('/account/transactions', 'POST', payload);
  assert.equal(first.status, 201, JSON.stringify(first.data)); assert.equal(first.data.wallet.balance, 1000.25); assert.equal(first.data.transaction.recordedManually, true);
  const retry = await call('/account/transactions', 'POST', payload); assert.equal(retry.status, 201); assert.equal(retry.data.transaction._id, first.data.transaction._id);
  assert.equal((await call('/account/transactions', 'POST', { ...payload, amount: 1001 })).status, 409);
  assert.equal((await call(`/wallet/balance?branch=${branches[0]._id}`)).data[0].balance, 1000.25);
  assert.equal(await Wallet.countDocuments(), 1); assert.equal(await WalletTransaction.countDocuments(), 1);
  const legacy = await call('/wallet/add-money', 'POST', { branch: String(branches[0]._id), amount: 99.75, requestKey: randomUUID() });
  assert.equal(legacy.status, 201, JSON.stringify(legacy.data));
  const panel = await call('/account/panel?branch=ALL'); assert.equal(panel.data.transactions.length, 2); assert.equal(panel.data.branches[0].balance, 1100);
  assert.match(panel.data.transactions[0].day, /^\d{4}-\d{2}-\d{2}$/);
});

test('concurrent deductions cannot overdraw and every saved balance has exactly one ledger entry', async () => {
  const results = await Promise.all([1, 2].map(() => call('/account/transactions', 'POST', entry({ amount: 700, category: 'Paid Activity Deduction' }))));
  assert.equal(results.filter((response) => response.status === 201).length, 1, JSON.stringify(results));
  assert.equal(results.filter((response) => response.status === 400).length, 1);
  assert.equal((await Wallet.findOne({ partner: owner._id, branch: branches[0]._id })).balance, 400);
  assert.equal(await WalletTransaction.countDocuments({ type: 'debit' }), 1);
  const panel = await call('/account/panel?branch=ALL'); assert.equal(panel.data.transactions[0].signedAmount, -700); assert.equal(panel.data.transactions[0].balanceAfter, 400);
  assert.equal((await call('/account/transactions', 'POST', entry({ branch: String(branches[1]._id), category: 'Paid Activity Deduction' }))).status, 400);
  assert.equal(await Wallet.countDocuments(), 1);
});

test('package catalogue validates details and is isolated by tenant, module and branch', async () => {
  for (const change of [{ price: -1 }, { price: .001 }, { planMonths: 4 }, { name: '' }, { category: 'Invalid' }, { features: ['x'.repeat(201)] }]) assert.equal((await call('/plans/packages', 'POST', pkg(change))).status, 400);
  const created = await call('/plans/packages', 'POST', pkg(), staffToken); assert.equal(created.status, 201, JSON.stringify(created.data)); gymPackage = created.data;
  assert.equal((await call(`/members/packages?branch=${branches[0]._id}`, 'GET', undefined, staffToken)).data[0]._id, gymPackage._id);
  assert.equal((await call(`/members/packages?branch=${branches[1]._id}`)).data.length, 0);
  assert.equal((await call(`/plans/packages/${gymPackage._id}`, 'PUT', pkg({ branch: String(branches[1]._id) }), staffToken)).status, 403);
  await TeamMember.updateOne({ _id: staff._id }, { modules: ['My Account Master'] });
  assert.equal((await call(`/plans/panel?branch=${branches[0]._id}`, 'GET', undefined, staffToken)).status, 403);
  await TeamMember.updateOne({ _id: staff._id }, { modules: staff.modules });
});

test('member enrollment uses canonical package fees/dates, snapshots, and actual plan utilization', async () => {
  assert.equal((await call('/members', 'POST', enrollment({ totalAmount: 1 }))).status, 400);
  assert.equal((await call('/members', 'POST', enrollment({ branch: String(branches[1]._id) }))).status, 404);
  const response = await call('/members', 'POST', enrollment()); assert.equal(response.status, 201, JSON.stringify(response.data)); registered = response.data;
  assert.equal(registered.admission.package, gymPackage._id); assert.equal(registered.admission.packageSnapshot.price, 3000);
  assert.equal(registered.admission.packageName, gymPackage.name); assert.equal(registered.admission.endDate.slice(0, 10), addMonths(today(), 3));
  const panel = await call(`/plans/panel?branch=${branches[0]._id}`); assert.equal(panel.data.activeMembers, 1); assert.equal(panel.data.packages[0].activeEnrolled, 1);
});

test('package edits affect only new enrollments/renewals; archive retains prior admissions and invoices', async () => {
  const edited = await call(`/plans/packages/${gymPackage._id}`, 'PUT', pkg({ price: 3300, name: 'Quarterly Fitness Updated' })); assert.equal(edited.status, 200); gymPackage = edited.data;
  const renewed = await call(`/members/${registered.member._id}/renew`, 'POST', enrollment({ startDate: registered.admission.endDate.slice(0, 10), paidAmount: 3300 }));
  assert.equal(renewed.status, 201, JSON.stringify(renewed.data)); assert.equal(renewed.data.admission.packageSnapshot.price, 3300);
  assert.equal((await Admission.findById(registered.admission._id)).packageSnapshot.price, 3000);
  assert.equal((await Invoice.findById(registered.invoice._id)).totalAmount, 3000);
  assert.equal((await call(`/plans/packages/${gymPackage._id}?branch=${branches[0]._id}`, 'DELETE')).status, 200);
  assert.equal((await call(`/members/packages?branch=${branches[0]._id}`)).data.length, 0);
  assert.equal((await call('/members', 'POST', enrollment())).status, 404);
  assert.equal(await Admission.countDocuments(), 2); assert.equal(await Invoice.countDocuments(), 2);
});

test('CRM subscription proposals and renewals are saved idempotently without charges or paid invoices', async () => {
  const scope = { branch: String(branches[0]._id), planCode: 'PKG-101', billingCycle: 'Quarterly', action: 'switch', requestKey: randomUUID() };
  const response = await call('/plans/subscription', 'POST', scope); assert.equal(response.status, 201, JSON.stringify(response.data));
  assert.equal(response.data.reviewMode, true); assert.equal(response.data.change.amountPaid, 0); assert.equal(response.data.change.status, 'review'); assert.equal(response.data.change.quotedAmount, Math.round(1999 * 3 * .95));
  const retry = await call('/plans/subscription', 'POST', scope); assert.equal(retry.data.change._id, response.data.change._id);
  assert.equal((await call('/plans/subscription', 'POST', { ...scope, billingCycle: 'Annual' })).status, 409);
  const renewal = await call('/plans/subscription', 'POST', { ...scope, action: 'renew', billingCycle: 'Annual', requestKey: randomUUID() });
  assert.equal(renewal.status, 201); assert.equal(renewal.data.change.startDate, response.data.change.endDate);
  assert.equal(renewal.data.change.endDate.slice(0, 10), addMonths(response.data.change.endDate.slice(0, 10), 12));
  assert.equal((await call('/plans/subscription', 'POST', { ...scope, planCode: 'PKG-106', action: 'renew', requestKey: randomUUID() })).status, 400);
  assert.equal(await PlanChange.countDocuments(), 2); assert.equal(await CrmSubscription.countDocuments(), 1);
  assert.equal(await Invoice.countDocuments(), 2); assert.equal(await WalletTransaction.countDocuments(), 3);
  assert.equal((await Wallet.findOne({ partner: owner._id })).balance, 400);
});

test('simultaneous retries of one wallet operation do not duplicate money or ledger history', async () => {
  const payload = entry({ amount: 10 });
  const responses = await Promise.all([1, 2].map(() => call('/account/transactions', 'POST', payload)));
  assert.ok(responses.every((response) => [201, 409, 400].includes(response.status)), JSON.stringify(responses));
  const retry = await call('/account/transactions', 'POST', payload); assert.equal(retry.status, 201);
  assert.equal(await WalletTransaction.countDocuments({ operationKey: payload.requestKey }), 1);
  assert.equal((await Wallet.findOne({ partner: owner._id })).balance, 410);
});

test('lead admissions share the gym package catalogue and preserve server-side pricing and dates', async () => {
  const created = await call('/plans/packages', 'POST', pkg({ name: 'Monthly Fitness', planMonths: 1, price: 700 }));
  const lead = await Lead.create({ partner: owner._id, branch: branches[0]._id, leadName: 'Lead Package Member', phoneNumber: '9876543999', whatsappNumber: '9876543999', followUpDate: today(), followUpTime: '12:00' });
  const catalogue = await call(`/leads/packages?branch=${branches[0]._id}`); assert.equal(catalogue.data[0]._id, created.data._id);
  const response = await call(`/leads/${lead._id}/admission`, 'POST', { packageId: created.data._id, totalAmount: 700, paidAmount: 700, startDate: today(), endDate: '2000-01-01', requestKey: randomUUID() });
  assert.equal(response.status, 201, JSON.stringify(response.data)); assert.equal(response.data.admission.packageSnapshot.name, 'Monthly Fitness');
  assert.equal(response.data.admission.endDate.slice(0, 10), addMonths(today(), 1));
  assert.equal((await Lead.findById(lead._id)).status, 'enrolled');
  assert.equal((await call(`/plans/panel?branch=${branches[0]._id}`)).data.activeMembers, 2);
});
