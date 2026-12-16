import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Lead from '../models/Lead.js';
import memberRoutes from '../routes/members.js';
import leadRoutes from '../routes/leads.js';
import { addMonths, today } from '../services/memberships.js';
import { cleanupTestDatabase } from './cleanup.js';

dotenv.config({ quiet: true });
const databaseName = `genie_members_test_${randomUUID().slice(0, 8)}`;
let server;
let url;
let partner;
let otherPartner;
let branch;
let otherBranch;
let token;
let otherToken;
let registered;
const basePayload = () => ({
  branch: String(branch._id), name: 'Test', surname: 'Member', phoneNumber: '+91 98765 43210', whatsappNumber: '+919876543210',
  email: 'member@example.com', documentRef: 'TEST-REF', address: 'Test address', pinCode: '400001',
  planMonths: 1, startDate: '2026-01-31', totalAmount: 1000, paidAmount: 200,
  paymentMode: 'Cash', paymentEstimatedDate: '2026-02-10', requestKey: randomUUID(),
});
const request = async (path, method = 'GET', body, auth = token) => {
  const response = await fetch(`${url}${path}`, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
};

before(async () => {
  assert.ok(process.env.MONGO_URI, 'MONGO_URI is required for integration tests.');
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  [branch, otherBranch] = await Branch.create([{ code: 'TEST-A', name: 'Test Branch' }, { code: 'TEST-B', name: 'Other Branch' }]);
  [partner, otherPartner] = await Partner.create([
    { vendorCode: 'TEST-A', name: 'Test Gym', password: randomUUID(), branches: [branch._id] },
    { vendorCode: 'TEST-B', name: 'Other Gym', password: randomUUID(), branches: [otherBranch._id] },
  ]);
  await Promise.all([Member.init(), Invoice.init()]);
  token = jwt.sign({ id: partner._id }, process.env.JWT_SECRET);
  otherToken = jwt.sign({ id: otherPartner._id }, process.env.JWT_SECRET);
  const app = express();
  app.use(express.json()); app.use('/members', memberRoutes); app.use('/leads', leadRoutes);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (mongoose.connection.name === databaseName && databaseName.startsWith('genie_members_test_')) {
      await cleanupTestDatabase(databaseName);
    }
  } finally { await mongoose.disconnect(); }
});

test('calendar plans clamp month-end and leap dates', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2026-12-31', 2), '2027-02-28');
});

test('registration atomically creates member, membership and invoice; retries are idempotent', async () => {
  const payload = basePayload();
  const first = await request('/members', 'POST', payload);
  assert.equal(first.status, 201, JSON.stringify(first.data));
  registered = first.data;
  assert.equal(first.data.admission.balanceAmount, 800);
  assert.equal(first.data.admission.endDate.slice(0, 10), '2026-02-28');
  assert.equal(first.data.invoice.memberCode, first.data.member.memberCode);
  const retry = await request('/members', 'POST', payload);
  assert.equal(retry.status, 201);
  assert.equal(retry.data.invoice._id, first.data.invoice._id);
  assert.equal(await Member.countDocuments(), 1);
  assert.equal(await Admission.countDocuments(), 1);
  assert.equal(await Invoice.countDocuments(), 1);
});

test('duplicate contact, overpayment, invalid date and invalid plans do not leave partial records', async () => {
  assert.equal((await request('/members', 'POST', basePayload())).status, 409);
  for (const change of [{ paidAmount: 1001 }, { totalAmount: -1 }, { paidAmount: 0.001 }, { discount: 2000 }, { startDate: '2026-02-30' }, { planMonths: 4 }]) {
    const result = await request('/members', 'POST', { ...basePayload(), phoneNumber: '', ...change });
    assert.equal(result.status, 400, JSON.stringify(result));
  }
  assert.equal(await Member.countDocuments(), 1);
  assert.equal(await Invoice.countDocuments(), 1);
});

test('billing lookup matches member ID and name independently or together, with literal and tenant-safe filtering', async () => {
  const base = `/members?branch=${branch._id}`;
  const id = registered.member.memberCode;
  assert.equal((await request(`${base}&memberId=${id.toLowerCase()}`)).data.length, 1);
  assert.equal((await request(`${base}&memberId=${registered.member._id}`)).data.length, 1);
  assert.equal((await request(`${base}&memberName=test%20member`)).data.length, 1);
  assert.equal((await request(`${base}&memberId=${id}&memberName=Member`)).data.length, 1);
  assert.equal((await request(`${base}&memberId=${id}&memberName=NotMatching`)).data.length, 0);
  assert.equal((await request(`${base}&memberName=.*`)).data.length, 0);
  assert.equal((await request(`${base}&memberId=${id.slice(0, -1)}`)).data.length, 0);
  assert.equal((await request(`${base}&memberId[unexpected]=value`)).status, 400);
  assert.equal((await request(`/members?branch=${otherBranch._id}&memberId=${id}`, 'GET', undefined, otherToken)).data.length, 0);
});

test('profile edits persist and cannot change ownership or financial records', async () => {
  const result = await request(`/members/${registered.member._id}`, 'PUT', { ...basePayload(), name: 'Updated', partner: otherPartner._id, currentAdmission: otherBranch._id });
  assert.equal(result.status, 200);
  assert.equal(result.data.name, 'Updated');
  assert.equal(result.data.partner, String(partner._id));
  assert.equal(result.data.currentAdmission, registered.admission._id);
  assert.equal((await Invoice.findById(registered.invoice._id)).memberName, 'Test Member');
});

test('member data, payments and renewals are isolated by partner and branch', async () => {
  const id = registered.member._id;
  assert.equal((await request(`/members?branch=${branch._id}`, 'GET', undefined, otherToken)).status, 403);
  assert.equal((await request(`/members/${id}?branch=${otherBranch._id}`, 'GET', undefined, otherToken)).status, 404);
  assert.equal((await request(`/members/${id}/payments`, 'POST', { branch: otherBranch._id, admissionId: registered.admission._id, paidAmount: 10, paymentMode: 'Cash' }, otherToken)).status, 404);
  assert.equal((await request('/members', 'GET')).status, 403);
  assert.equal((await request('/members?branch=invalid', 'GET')).status, 403);
});

test('partial payment updates balance once and preserves the initial invoice', async () => {
  const payload = { branch: String(branch._id), admissionId: registered.admission._id, paidAmount: 300, paymentMode: 'UPI', paymentEstimatedDate: '2026-03-01', requestKey: randomUUID() };
  const result = await request(`/members/${registered.member._id}/payments`, 'POST', payload);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.admission.balanceAmount, 500);
  assert.equal(result.data.invoice.amountPaid, 300);
  assert.equal(result.data.invoice.paidTotal, 500);
  assert.equal(result.data.invoice.kind, 'payment');
  assert.equal((await Invoice.findById(registered.invoice._id)).balanceAmount, 800);
  const retry = await request(`/members/${registered.member._id}/payments`, 'POST', payload);
  assert.equal(retry.data.invoice._id, result.data.invoice._id);
  assert.equal((await Admission.findById(registered.admission._id)).paidAmount, 500);
});

test('concurrent payments cannot overdraw an outstanding balance', async () => {
  const responses = await Promise.all([1, 2].map(() => request(`/members/${registered.member._id}/payments`, 'POST', {
    branch: String(branch._id), admissionId: registered.admission._id, paidAmount: 300, paymentMode: 'Cash', requestKey: randomUUID(),
  })));
  assert.deepEqual(responses.map((item) => item.status).sort(), [201, 400]);
  assert.equal((await Admission.findById(registered.admission._id)).balanceAmount, 200);
  assert.equal((await Admission.findById(registered.admission._id)).paymentEstimatedDate.toISOString().slice(0, 10), '2026-03-01');
});

test('renewals retain old dues and history, and reject overlapping periods', async () => {
  const payload = { ...basePayload(), startDate: '2026-02-27', planMonths: 3, totalAmount: 3000, paidAmount: 1000 };
  assert.equal((await request(`/members/${registered.member._id}/renew`, 'POST', payload)).status, 400);
  payload.startDate = '2026-02-28';
  const result = await request(`/members/${registered.member._id}/renew`, 'POST', payload);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.admission.endDate.slice(0, 10), '2026-05-28');
  const list = await request(`/members?branch=${branch._id}`);
  assert.equal(list.data[0].balanceAmount, 2200);
  const detail = await request(`/members/${registered.member._id}?branch=${branch._id}`);
  assert.equal(detail.data.memberships.length, 2);
  assert.equal(detail.data.invoices.length, 4);
});

test('lead admission appears in Member Master and duplicate enrollment is blocked', async () => {
  const lead = await Lead.create({ partner: partner._id, branch: branch._id, leadName: 'Lead Member', phoneNumber: '+919123456780', whatsappNumber: '+919123456780', followUpDate: '2026-11-11', followUpTime: '12:00' });
  const payload = { ...basePayload(), phoneNumber: lead.phoneNumber, memberName: lead.leadName, membershipDuration: '1 Month', membershipType: 'General', packageName: 'Gym', startDate: '2026-11-11', endDate: '2026-12-11', totalAmount: 1000, paidAmount: 1000 };
  const result = await request(`/leads/${lead._id}/admission`, 'POST', payload);
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.member.lead, String(lead._id));
  assert.equal(result.data.lead.status, 'enrolled');
  assert.equal((await request(`/leads/${lead._id}/admission`, 'POST', { ...payload, requestKey: randomUUID() })).status, 409);
  const stats = await request(`/leads/stats?branch=${branch._id}`);
  assert.equal(stats.status, 200);
  assert.equal(stats.data.monthlyCollection, 2800);
});

test('a future renewal preserves the active membership dates in the members list', async () => {
  const start = today();
  const registered = await request('/members', 'POST', { ...basePayload(), phoneNumber: '', startDate: start });
  assert.equal(registered.status, 201);
  const expiry = addMonths(start, 1);
  const renewed = await request(`/members/${registered.data.member._id}/renew`, 'POST', { ...basePayload(), startDate: expiry });
  assert.equal(renewed.status, 201);
  const result = await request(`/members?branch=${branch._id}&memberId=${registered.data.member.memberCode}`);
  assert.equal(result.data[0].membershipStatus, 'Active');
  assert.equal(result.data[0].activeMembership.startDate.slice(0, 10), start);
  assert.equal(result.data[0].activeMembership.endDate.slice(0, 10), expiry);
  assert.equal(result.data[0].currentAdmission.startDate.slice(0, 10), expiry);
});

test('settling a membership clears its due date and leaves the saved invoice history intact', async () => {
  const result = await request(`/members/${registered.member._id}/payments`, 'POST', {
    branch: String(branch._id), admissionId: registered.admission._id, paidAmount: 200, paymentMode: 'Cash', requestKey: randomUUID(),
  });
  assert.equal(result.status, 201);
  assert.equal(result.data.admission.balanceAmount, 0);
  assert.equal(result.data.admission.paymentEstimatedDate, null);
  assert.equal(result.data.invoice.paymentEstimatedDate, null);
  assert.equal((await Invoice.findById(registered.invoice._id)).balanceAmount, 800);
});
