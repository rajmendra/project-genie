import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import MemberAccess from '../models/MemberAccess.js';
import PlatformDocument from '../models/PlatformDocument.js';
import auth from '../routes/auth.js';
import members from '../routes/members.js';
import memberApp from '../routes/memberApp.js';
import gymRequests from '../routes/gymRequests.js';
import admin from '../routes/admin.js';
import account from '../routes/account.js';
import { documentRouter } from '../routes/outlets.js';
import { cleanupTestDatabase } from './cleanup.js';
dotenv.config({ quiet: true });
const db = `genie_workspace_${randomUUID().slice(0, 8)}`;
let server, origin, owner, branch, user, ownerToken, adminToken, memberToken, credentials, application;
async function request(path, method = 'GET', body, token = ownerToken) {
  const response = await fetch(`${origin}/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
before(async () => {
  await mongoose.connect(process.env.MONGO_URI, { dbName: db });
  branch = await Branch.create({ name: 'Member Gym', code: 'MEMBER-GYM' });
  owner = await Partner.create({ name: 'Member Owner', vendorCode: 'MEMBER-OWNER', password: randomUUID(), branches: [branch._id] });
  const sa = await Partner.create({ name: 'Admin', vendorCode: 'MEMBER-ADMIN', password: randomUUID(), role: 'superadmin' });
  ownerToken = jwt.sign({ id: owner._id }, process.env.JWT_SECRET); adminToken = jwt.sign({ id: sa._id }, process.env.JWT_SECRET);
  user = await Member.create({ partner: owner._id, branch: branch._id, name: 'Private Member', documentRef: 'SENSITIVE-NOT-EXPOSED' });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  const app = express(); app.use(express.json({ limit: '3mb' }));
  for (const [path, route] of Object.entries({ auth, account, members, 'member-app': memberApp, 'gym-requests': gymRequests, admin, documents: documentRouter })) app.use(`/api/${path}`, route);
  app.use(express.static(resolve('../client/dist'))); app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html')));
  server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); try { await cleanupTestDatabase(db); } finally { await mongoose.disconnect(); } });
test('owner issues separate member access; first sign-in requires password change', async () => {
  const issued = await request(`/members/${user._id}/app-access`, 'POST', { branch: String(branch._id) }); assert.equal(issued.status, 201); credentials = issued.data;
  const login = await request('/member-app/login', 'POST', { memberCode: credentials.loginCode, password: credentials.password }); assert.equal(login.status, 200); memberToken = login.data.token;
  assert.equal((await request('/member-app/overview', 'GET', undefined, memberToken)).status, 403);
  const changed = await request('/member-app/password', 'POST', { currentPassword: credentials.password, newPassword: 'NewMemberPassword123!' }, memberToken); assert.equal(changed.status, 200); memberToken = changed.data.token;
  const me = await request('/member-app/me', 'GET', undefined, memberToken); assert.equal(me.status, 200); assert.equal(me.data.member.documentRef, undefined); assert.equal(me.data.outlet.qrToken, undefined);
});
test('member tokens cannot access partner APIs and partner tokens cannot access member APIs', async () => {
  assert.equal((await request('/auth/me', 'GET', undefined, memberToken)).status, 401);
  assert.equal((await request('/member-app/me')).status, 401);
  const view = await request('/member-app/overview', 'GET', undefined, memberToken); assert.equal(view.status, 200); assert.deepEqual(view.data.invoices, []);
  assert.equal((await request('/member-app/check-in', 'POST', { outlet: String(branch._id), token: 'invalid', requestKey: randomUUID() }, memberToken)).status, 403);
});
test('member support and profile are self-scoped; reset and blocking revoke access', async () => {
  const profile = await request('/member-app/profile', 'PATCH', { name: 'Override', email: 'member@example.invalid', partner: 'override' }, memberToken); assert.equal(profile.status, 200); assert.equal(profile.data.name, 'Private Member');
  const ticket = await request('/member-app/support', 'POST', { subject: 'Renew', body: 'Please renew' }, memberToken); assert.equal(ticket.status, 201);
  assert.equal((await request('/member-app/support', 'GET', undefined, memberToken)).data.length, 1);
  await request(`/members/${user._id}/app-access`, 'POST', { branch: String(branch._id) });
  assert.equal((await request('/member-app/me', 'GET', undefined, memberToken)).status, 401);
  const account = await MemberAccess.findOne({ member: user._id }).lean(); assert.equal(account.password, undefined);
});
test('full gym onboarding validates coordinates and requires verified private documents before approval', async () => {
  const body = { owner: String(owner._id), gymName: 'New Gym', contactName: 'Owner', contactPhone: '0000000123', whatsappNumber: '0000000123', location: 'Mumbai full address', email: 'gym@example.invalid', latitude: 19.07, longitude: 72.87, onboardingVersion: 2, requestKey: randomUUID() };
  assert.equal((await request('/gym-requests', 'POST', { ...body, latitude: 91 }, adminToken)).status, 400);
  assert.equal((await request('/gym-requests', 'POST', body)).status, 403);
  const created = await request('/gym-requests', 'POST', body, adminToken); assert.equal(created.status, 201); application = created.data;
  assert.equal((await request(`/gym-requests/admin/${application._id}`, 'PATCH', { status: 'approved' }, adminToken)).status, 409);
  for (const category of ['owner-identity', 'pan-card', 'owner-photo', 'business-registration']) {
    const photo = category === 'owner-photo';
    const uploaded = await request(`/gym-requests/${application._id}/documents`, 'POST', { category, name: photo ? 'photo.jpg' : 'private.pdf', mime: photo ? 'image/jpeg' : 'application/pdf', base64: (photo ? Buffer.from([255,216,255,0]) : Buffer.from('%PDF-1.4\n%%EOF')).toString('base64') }, adminToken);
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.data)); assert.equal(uploaded.data.data, undefined);
    assert.equal((await request(`/admin/documents/${uploaded.data._id}`, 'PATCH', { status: 'verified', reviewNote: 'Checked' }, adminToken)).status, 200);
  }
  const approved = await request(`/gym-requests/admin/${application._id}`, 'PATCH', { status: 'approved' }, adminToken); assert.equal(approved.status, 200, JSON.stringify(approved.data));
  const outlet = await Branch.findById(approved.data.approvedBranch); assert.equal(outlet.latitude, 19.07); assert.equal(outlet.status, 'pending');
  assert.equal(await PlatformDocument.countDocuments({ entityType: 'outlet', entityId: outlet._id }), 4);
});
test('member and onboarding screens render without overflow on mobile and desktop', { skip: !process.env.GENIE_PLAYWRIGHT_MODULE }, async () => {
  const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ headless: true });
  const output = resolve('../artifacts/member-onboarding-qa'); await mkdir(output, { recursive: true });
  try {
    const context = await browser.newContext(); const page = await context.newPage(); const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const access = await request(`/members/${user._id}/app-access`, 'POST', { branch: String(branch._id) });
    await page.goto(`${origin}/member/login`);
    await page.getByLabel('Member code', { exact: true }).fill(access.data.loginCode);
    await page.getByLabel('Password', { exact: true }).fill(access.data.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('heading', { name: 'Set your password' }).waitFor();
    await page.getByLabel('Current password', { exact: true }).fill(access.data.password);
    await page.getByLabel('New password', { exact: true }).fill('BrowserMemberPassword123!');
    await page.getByRole('button', { name: 'Change password', exact: true }).click();
    await page.getByRole('heading', { name: 'Home', exact: true }).waitFor();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const tab of ['home', 'plans', 'activity', 'payments', 'support', 'profile']) {
        await page.goto(`${origin}/member/${tab}`); await page.locator('.ma-top').waitFor();
        await page.getByText('Retry loading', { exact: true }).waitFor({ state: 'hidden' });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await page.screenshot({ path: `${output}/${width}-${tab}.png`, fullPage: true });
      }
    }
    await context.addInitScript(({ token, owner }) => { localStorage.setItem('token', token); localStorage.setItem('partner', JSON.stringify(owner)); }, { token: adminToken, owner: { _id: String(owner._id), name: owner.name, role: 'superadmin', branches: [{ _id: String(branch._id), name: branch.name }], modules: [] } });
    // Read the onboarding form through the actual partner route in the same build.
    await page.goto(`${origin}/admin/gym-requests`);
    await page.getByRole('button', { name: 'New Gym Onboarding', exact: true }).click();
    await page.getByRole('dialog').waitFor();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `${output}/${width}-gym-onboarding.png`, fullPage: true });
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
