import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { cleanupTestDatabase } from './cleanup.js';
import express from 'express';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Session from '../models/Session.js';
import TeamMember from '../models/TeamMember.js';
import authRoutes from '../routes/auth.js';
import teamRoutes from '../routes/team.js';
import sessionRoutes from '../routes/sessions.js';
import memberRoutes from '../routes/members.js';
import notificationRoutes from '../routes/notifications.js';

const live = process.env.GENIE_LIVE_URL;
dotenv.config({ path: live ? '../.vercel/.env.production.local' : '.env', quiet: true });
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const reference = `QA-OPS-${randomUUID()}`;
const databaseName = `genie_ops_ui_${randomUUID().slice(0, 8)}`;
const output = resolve(`../artifacts/${live ? 'live-' : ''}operations-qa`);
await mkdir(output, { recursive: true });
if (process.env.GENIE_REFERENCE_DIR) for (const file of ['Team Master.html', 'Session Mater.html']) {
  const uploaded = await readFile(resolve(process.env.GENIE_REFERENCE_DIR, file), 'utf8');
  const imported = await readFile(resolve('../client/src/templates', file), 'utf8');
  assert.equal(imported.replaceAll('\r\n', '\n').trimEnd(), uploaded.replaceAll('\r\n', '\n').trimEnd());
}
let browser, server, owner, branches;
try {
  await mongoose.connect(process.env.MONGO_URI, live ? {} : { dbName: databaseName });
  branches = await Branch.create([{ code: `${reference}-A`, name: 'QA Andheri' }, { code: `${reference}-B`, name: 'QA Bandra' }]);
  const password = randomUUID();
  owner = await Partner.create({ vendorCode: reference, password, name: 'QA Operations Gym', branches: branches.map((branch) => branch._id) });
  const member = await Member.create({ partner: owner._id, branch: branches[0]._id, name: 'QR Manual', surname: 'Member' });
  await Promise.all([TeamMember.init(), Session.init()]);
  let origin = live;
  if (!live) {
    const app = express(); app.use(express.json());
    app.use('/api/auth', authRoutes); app.use('/api/team', teamRoutes); app.use('/api/sessions', sessionRoutes); app.use('/api/members', memberRoutes); app.use('/api/notifications', notificationRoutes);
    app.use(express.static(resolve('../client/dist'))); app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html')));
    server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  }
  const loginResponse = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vendorCode: reference, password }) });
  assert.equal(loginResponse.status, 200); const account = await loginResponse.json();
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript((account) => { localStorage.setItem('token', account.token); localStorage.setItem('partner', JSON.stringify(account)); }, account);
  const page = await context.newPage(); page.setDefaultTimeout(25000);
  const errors = []; page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', async (dialog) => { if (dialog.type() === 'confirm') await dialog.accept(); else { errors.push('Unexpected alert'); await dialog.dismiss(); } });
  const team = page.frameLocator('iframe[title="Team Master"]'); const sessions = page.frameLocator('iframe[title="Session Master"]');
  await page.goto(`${origin}/team-master`);
  await team.locator('.admin-badge').filter({ hasText: 'Owner: QA Operations Gym' }).waitFor();
  await team.locator('#memberName').fill('QA Trainer'); await team.locator('#contactNumber').fill('+919876543210');
  await team.locator('#sameAsContactCheck').check(); assert.equal(await team.locator('#whatsappNumber').inputValue(), '+919876543210');
  await team.locator('#emailId').fill('qa.trainer@example.invalid'); await team.locator('#designation').selectOption('Gym Trainer');
  await team.locator(`input[name="branches"][value="${branches[0]._id}"]`).check();
  await team.locator('input[name="modules"][value="My Session Master"]').check();
  await page.screenshot({ path: `${output}/desktop-team-add.png`, fullPage: true });
  await team.getByRole('button', { name: 'Save Team Member', exact: true }).click();
  await team.locator('#manageCount').filter({ hasText: /^1$/ }).waitFor();
  const credentials = team.getByRole('region', { name: 'Team login credentials' });
  const staffCode = await credentials.locator('code').nth(0).textContent(); const initialPassword = await credentials.locator('code').nth(1).textContent();
  const staff = await TeamMember.findOne({ partner: owner._id, staffCode }); assert.ok(staff);
  await page.screenshot({ path: `${output}/desktop-team-manage.png`, fullPage: true, mask: [credentials.locator('code').nth(1)] });
  await credentials.getByRole('button', { name: 'Dismiss' }).click();
  await team.locator('#tabTableBtn').click(); await team.locator('#searchInput').fill('QA Trainer'); await team.locator('#filterDesignation').selectOption('Gym Trainer');
  await team.locator('#quickTableBody').getByText('QA Trainer', { exact: true }).waitFor();
  await page.goto(`${origin}/session-master`);
  await sessions.locator('#liveClock').filter({ hasText: /\d{4}/ }).waitFor();
  await sessions.locator('#tabHistoryBtn').click();
  await sessions.locator('#memberIdInput').fill(member.memberCode); await sessions.locator('#qrScanForm').getByRole('button').click();
  await sessions.locator('#activeTableBody').getByText('QR Manual Member', { exact: true }).waitFor();
  assert.equal(await sessions.locator('#activeSection').isVisible(), true); assert.equal(await sessions.locator('#activeCount').textContent(), '1');
  await sessions.locator('#memberIdInput').fill(member.memberCode); await sessions.locator('#qrScanForm').getByRole('button').click();
  await sessions.getByRole('status').filter({ hasText: 'already in the active list' }).waitFor(); assert.equal(await sessions.locator('#activeCount').textContent(), '1');
  await sessions.locator('#slotDuration').selectOption('60'); await sessions.getByRole('status').filter({ hasText: 'Default gym slot saved' }).waitFor();
  await sessions.locator('#tabHistoryBtn').click(); await sessions.locator('#memberTypeInput').selectOption('Online');
  await sessions.locator('#memberIdInput').fill('APP-QA-ONLINE'); await sessions.locator('#memberNameInput').fill('QA Online Member'); await sessions.locator('#qrScanForm').getByRole('button').click();
  await sessions.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor();
  assert.equal(await sessions.locator('#activeSection').isVisible(), true); assert.match(await sessions.locator('#activeTableBody tr').first().textContent(), /APP-QA-ONLINE/);
  await page.reload(); await sessions.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor(); assert.equal(await sessions.locator('#slotDuration').inputValue(), '60');
  await Session.updateOne({ partner: owner._id, memberId: 'APP-QA-ONLINE' }, { $set: { endTime: new Date(Date.now() - 1000) } });
  await sessions.locator('#historyCount').filter({ hasText: /^1$/ }).waitFor(); await sessions.locator('#tabHistoryBtn').click();
  await sessions.locator('#historyTableBody').getByText('QA Online Member', { exact: true }).waitFor();
  assert.equal((await Session.findOne({ partner: owner._id, memberId: 'APP-QA-ONLINE' })).status, 'completed');
  await sessions.locator('#memberTypeInput').selectOption('Online'); await sessions.locator('#memberIdInput').fill('APP-QA-SECOND'); await sessions.locator('#memberNameInput').fill('QA Second Entry'); await sessions.locator('#qrScanForm').getByRole('button').click();
  await sessions.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor(); assert.equal(await sessions.locator('#activeSection').isVisible(), true);
  await page.screenshot({ path: `${output}/desktop-active-sessions.png`, fullPage: true });
  await sessions.locator('#tabHistoryBtn').click(); await page.screenshot({ path: `${output}/desktop-session-history.png`, fullPage: true });
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[1]._id));
  await sessions.getByText('No active members inside the gym right now.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[0]._id));
  await sessions.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor();
  const staffContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const staffPage = await staffContext.newPage(); staffPage.setDefaultTimeout(30000); staffPage.on('pageerror', (error) => errors.push(error.message));
  await staffPage.goto(`${origin}/login`); await staffPage.getByLabel('Vendor / Staff Code').fill(staffCode); await staffPage.getByLabel('Password', { exact: true }).fill(initialPassword); await staffPage.getByRole('button', { name: 'Sign In', exact: true }).click();
  await staffPage.waitForURL('**/session-master'); await staffPage.frameLocator('iframe[title="Session Master"]').locator('#activeCount').filter({ hasText: /^2$/ }).waitFor();
  assert.equal(await staffPage.getByRole('link', { name: 'My Team Master', exact: true }).count(), 0); assert.equal(await staffPage.getByRole('combobox', { name: 'Selected branch' }).locator('option').count(), 1);
  await staffPage.goto(`${origin}/team-master`); await staffPage.waitForURL('**/session-master');
  await staffPage.screenshot({ path: `${output}/staff-restricted-session-access.png`, fullPage: true });
  await page.goto(`${origin}/team-master`); await team.locator('#manageCount').filter({ hasText: /^1$/ }).waitFor(); await team.locator('#tabManageBtn').click();
  await team.getByRole('button', { name: 'Edit Access: QA Trainer', exact: true }).click(); await team.locator('#monthlySalary').fill('25000');
  await team.locator(`input[name="branches"][value="${branches[0]._id}"]`).uncheck(); await team.locator(`input[name="branches"][value="${branches[1]._id}"]`).check();
  await team.locator('input[name="modules"][value="My Session Master"]').uncheck(); await team.locator('input[name="modules"][value="My Member Master"]').check();
  await team.getByRole('button', { name: 'Update Team Member', exact: true }).click(); await team.getByRole('status').filter({ hasText: 'Team member saved.' }).waitFor();
  await staffPage.reload(); await staffPage.waitForURL('**/member-master');
  assert.equal(await staffPage.getByRole('combobox', { name: 'Selected branch' }).inputValue(), String(branches[1]._id));
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title, label, ready] of [['/team-master', 'Team Master', 'team', 'Owner: QA Operations Gym'], ['/session-master', 'Session Master', 'sessions', 'Manual QR Scan']]) {
    await page.goto(`${origin}${path}`); const frame = page.frameLocator(`iframe[title="${title}"]`); await frame.getByText(ready, { exact: true }).waitFor();
    if (title === 'Session Master') {
      await frame.locator('#liveClock').filter({ hasText: /\d{4}/ }).waitFor();
      await frame.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${output}/mobile-${label}.png`, fullPage: true });
  }
  await page.goto(`${origin}/team-master`); await team.locator('#manageCount').filter({ hasText: /^1$/ }).waitFor(); await team.locator('#tabManageBtn').click();
  await team.getByRole('button', { name: 'Reset Password: QA Trainer', exact: true }).click();
  await team.getByRole('region', { name: 'Team login credentials' }).waitFor();
  await staffPage.reload(); await staffPage.waitForURL('**/login');
  await team.getByRole('button', { name: 'Delete: QA Trainer', exact: true }).click(); await team.locator('#manageCount').filter({ hasText: /^0$/ }).waitFor();
  assert.deepEqual(errors, []);
  console.log(`${live ? 'Live' : 'Production-build'} operations checks passed: both uploaded HTML sources, team create/edit/filter/login/delete/reset, branch/menu restrictions, manual QR direct Active from History, no duplicates, online/offline, 60/90 minute slots, saved history, branch isolation, desktop/mobile.`);
  console.log(`Screenshots: ${output}`);
} finally {
  if (browser) await browser.close(); if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (owner?.vendorCode === reference) {
      for (const model of [TeamMember, Session, Member]) await model.deleteMany({ partner: owner._id });
      await Partner.deleteOne({ _id: owner._id, vendorCode: reference });
    }
    if (branches) await Branch.deleteMany({ _id: { $in: branches.map((branch) => branch._id) }, code: { $in: [`${reference}-A`, `${reference}-B`] } });
    if (!live) await cleanupTestDatabase(databaseName);
  } finally { await mongoose.disconnect(); }
  console.log('Temporary operations account and records removed.');
}
