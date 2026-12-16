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
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import GymPackage from '../models/GymPackage.js';
import PlanChange from '../models/PlanChange.js';
import CrmSubscription from '../models/CrmSubscription.js';
import Lead from '../models/Lead.js';
import authRoutes from '../routes/auth.js';
import accountRoutes from '../routes/account.js';
import planRoutes from '../routes/plans.js';
import memberRoutes from '../routes/members.js';
import walletRoutes from '../routes/wallet.js';
import notificationRoutes from '../routes/notifications.js';
import teamRoutes from '../routes/team.js';
import leadRoutes from '../routes/leads.js';
import { today } from '../services/memberships.js';
import gymRequestRoutes from '../routes/gymRequests.js';

const live = process.env.GENIE_LIVE_URL;
dotenv.config({ path: live ? '../.vercel/.env.production.local' : '.env', quiet: true });
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const reference = `QA-FIN-${randomUUID()}`; const databaseName = `genie_finance_ui_${randomUUID().slice(0, 8)}`;
const output = resolve(`../artifacts/${live ? 'live-' : ''}finance-qa`); await mkdir(output, { recursive: true });
if (process.env.GENIE_REFERENCE_DIR) for (const file of ['My Plan Master.html', 'Account Master New 1.html']) {
  assert.equal((await readFile(resolve('../client/src/templates', file), 'utf8')).replaceAll('\r\n', '\n').trimEnd(), (await readFile(resolve(process.env.GENIE_REFERENCE_DIR, file), 'utf8')).replaceAll('\r\n', '\n').trimEnd());
}
let browser, server, owner, branches;
try {
  await mongoose.connect(process.env.MONGO_URI, live ? {} : { dbName: databaseName });
  branches = await Branch.create([{ code: `${reference}-A`, name: 'QA Andheri' }, { code: `${reference}-B`, name: 'QA Bandra' }]);
  const password = randomUUID(); owner = await Partner.create({ vendorCode: reference, password, name: 'QA Finance Gym', branches: branches.map((branch) => branch._id) });
  await Promise.all([Wallet.init(), WalletTransaction.init(), GymPackage.init(), CrmSubscription.init(), PlanChange.init(), Member.init(), Invoice.init()]);
  let origin = live;
  if (!live) {
    const app = express(); app.use(express.json());
    for (const [route, handler] of Object.entries({ auth: authRoutes, account: accountRoutes, plans: planRoutes, members: memberRoutes, wallet: walletRoutes, notifications: notificationRoutes, team: teamRoutes, leads: leadRoutes, 'gym-requests': gymRequestRoutes })) app.use(`/api/${route}`, handler);
    app.use(express.static(resolve('../client/dist'))); app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html')));
    server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  }
  const login = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vendorCode: reference, password }) });
  assert.equal(login.status, 200); const account = await login.json();
  browser = await chromium.launch({ headless: true }); const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript((account) => { localStorage.setItem('token', account.token); localStorage.setItem('partner', JSON.stringify(account)); }, account);
  const page = await context.newPage(); page.setDefaultTimeout(25000); const errors = []; page.on('pageerror', (failure) => errors.push(failure.message));
  page.on('response', (response) => { const path = new URL(response.url()).pathname; if (path === '/api/plans/subscription') console.log(`Review subscription response: ${response.status()}`); });
  page.on('requestfailed', (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) console.log(`API request failed: ${new URL(request.url()).pathname} ${request.failure()?.errorText}`); });
  page.on('dialog', async (dialog) => { if (dialog.type() === 'confirm') await dialog.accept(); else { errors.push('Unexpected alert'); await dialog.dismiss(); } });
  const plans = page.frameLocator('iframe[title="Plan Master"]'); const accounts = page.frameLocator('iframe[title="Account Master"]');
  await page.goto(`${origin}/plan-master`); await plans.locator('#statPlanName').filter({ hasText: 'No review plan selected' }).waitFor();
  await plans.locator('[data-genie-action^="switchTab"]').nth(1).click(); await plans.getByRole('button', { name: '+ Create Gym Package', exact: true }).click();
  await plans.locator('#mPkgName').fill('QA Quarterly Fitness'); await plans.locator('#mPkgDuration').selectOption('3 Months'); await plans.locator('#mPkgPrice').fill('3000');
  await plans.locator('#mPkgFeatures').fill('Gym access, Fitness assessment');
  await page.screenshot({ path: `${output}/desktop-package-modal.png`, fullPage: true });
  await plans.getByRole('button', { name: 'Save Package', exact: true }).click(); await plans.getByRole('status').filter({ hasText: 'Gym package saved' }).waitFor();
  const gymPackage = await GymPackage.findOne({ partner: owner._id }); assert.equal(gymPackage.price, 3000);
  await page.reload(); await plans.locator('#statPlanName').filter({ hasText: 'No review plan selected' }).waitFor();
  await plans.getByRole('button', { name: 'Review Suburban Starter Plan', exact: true }).click(); await plans.locator('#upgradeBillingCycle').selectOption('Quarterly');
  assert.match(await plans.locator('#upgradePayableAmount').textContent(), /5,697/);
  await plans.getByRole('button', { name: 'Confirm Review Plan', exact: true }).click(); await plans.getByRole('status').filter({ hasText: 'Review subscription saved' }).waitFor();
  await plans.locator('#statPlanStatus').filter({ hasText: 'Review only - no payment taken' }).waitFor(); assert.equal(await WalletTransaction.countDocuments({ partner: owner._id }), 0);
  await page.screenshot({ path: `${output}/desktop-plan-overview.png`, fullPage: true });
  await plans.locator('[data-genie-action^="switchTab"]').nth(2).click(); await plans.locator('#billingTableBody').getByText('Review - no payment', { exact: true }).waitFor();
  await page.goto(`${origin}/account-master`); await accounts.locator('#roleSelector').locator('option').filter({ hasText: 'Owner: QA Finance Gym' }).waitFor({ state: 'attached' });
  assert.equal(await accounts.locator('#roleSelector').isDisabled(), true);
  await accounts.getByRole('button', { name: 'Recharge QA Andheri', exact: true }).click(); await accounts.locator('#modalAmount').fill('1000.25'); await accounts.locator('#modalNote').fill('QA confirmed bank receipt');
  await page.screenshot({ path: `${output}/desktop-recharge-modal.png`, fullPage: true });
  await accounts.getByRole('button', { name: 'Confirm & Update Wallet', exact: true }).click(); await accounts.getByRole('status').filter({ hasText: 'Manual wallet entry recorded' }).waitFor();
  await accounts.getByRole('button', { name: 'Record Paid Activity Deduction', exact: true }).click(); await accounts.locator('#modalAmount').fill('150.25'); await accounts.locator('#modalNote').fill('QA paid gym activity');
  await accounts.getByRole('button', { name: 'Confirm & Update Wallet', exact: true }).click(); await accounts.getByRole('status').filter({ hasText: 'Manual wallet entry recorded' }).waitFor();
  assert.equal((await Wallet.findOne({ partner: owner._id, branch: branches[0]._id })).balance, 850);
  await page.reload(); await accounts.getByRole('button', { name: 'Ledger QA Andheri', exact: true }).click();
  await accounts.locator('#txTableBody').getByText('QA paid gym activity', { exact: true }).waitFor();
  await accounts.locator('#typeFilter').selectOption('Prepaid Recharge'); assert.equal(await accounts.locator('#txTableBody tr').count(), 1);
  await accounts.locator('#txTableBody').getByText('QA confirmed bank receipt', { exact: true }).waitFor();
  const download = page.waitForEvent('download'); await accounts.locator('[data-genie-action="exportCSV(\'transactions\')"]').click(); assert.equal((await download).suggestedFilename(), 'gym-wallet-history.csv');
  await accounts.locator('[data-tab="reports"]').click(); await accounts.locator('#reportTableBody').getByText('+₹850.00', { exact: true }).waitFor();
  await page.screenshot({ path: `${output}/desktop-account-reports.png`, fullPage: true });
  await accounts.locator('[data-tab="wallets"]').click(); await accounts.locator('.link-card').filter({ hasText: 'Employee Master' }).click(); await page.waitForURL('**/team-master');
  await page.goto(`${origin}/member-master/new`); const form = page.frameLocator('iframe[title="Member registration"]');
  await form.locator('#gymPackage').selectOption(String(gymPackage._id)); assert.equal(await form.locator('#totalAmount').inputValue(), '3000'); assert.equal(await form.locator('#planType').inputValue(), '3');
  await form.locator('#name').fill('QA Package'); await form.locator('#surname').fill('Member');
  await form.locator('#phoneNumber').fill('9876543210'); await form.locator('#whatsappNumber').fill('9876543210');
  await form.locator('#paidAmount').fill('3000'); await form.getByRole('button', { name: 'Add Member', exact: true }).click();
  await page.waitForURL(/\/member-master\/[a-f0-9]{24}$/); const member = await Member.findOne({ partner: owner._id }); assert.ok(member);
  const admission = await Admission.findOne({ member: member._id }); assert.equal(String(admission.package), String(gymPackage._id)); assert.equal(admission.packageSnapshot.price, 3000);
  await page.goto(`${origin}/plan-master`); await plans.locator('#statMemberUsage').filter({ hasText: /^1 \/ 250$/ }).waitFor();
  await plans.locator('[data-genie-action^="switchTab"]').nth(1).click(); await plans.getByRole('button', { name: 'Edit Package: QA Quarterly Fitness', exact: true }).click();
  await plans.locator('#mPkgPrice').fill('3300'); await plans.getByRole('button', { name: 'Save Package', exact: true }).click(); await plans.getByRole('status').filter({ hasText: 'Gym package saved' }).waitFor();
  assert.equal((await Admission.findById(admission._id)).packageSnapshot.price, 3000);
  await page.screenshot({ path: `${output}/desktop-member-packages.png`, fullPage: true });
  await page.goto(`${origin}/member-master/billing?member=${member._id}&action=renew`); const billing = page.frameLocator('iframe[title="Billing and invoicing"]');
  await billing.locator('#gymPackage').selectOption(String(gymPackage._id)); assert.equal(await billing.locator('#totalAmount').inputValue(), '3300');
  await billing.locator('#paidAmount').fill('3300'); await billing.getByRole('button', { name: 'Process Renewal', exact: true }).click();
  await page.getByRole('dialog').waitFor(); await page.getByRole('button', { name: 'Close invoice', exact: true }).click();
  assert.equal(await Admission.countDocuments({ member: member._id }), 2);
  const lead = await Lead.create({ partner: owner._id, branch: branches[0]._id, leadName: 'QA Lead Package', phoneNumber: '9876543999', whatsappNumber: '9876543999', followUpDate: today(), followUpTime: '12:00', status: 'enrolled', stage: 'Enrolled' });
  await page.goto(`${origin}/lead-master`); await page.getByRole('button', { name: 'Manage Lead', exact: true }).click(); await page.getByRole('button', { name: /Enrolled/ }).click();
  await page.getByRole('button', { name: 'Admission for QA Lead Package', exact: true }).click();
  await page.getByLabel('Gym Membership Package', { exact: true }).selectOption(String(gymPackage._id)); assert.equal(await page.getByLabel('Total Amount', { exact: true }).inputValue(), '3300');
  await page.getByLabel('Paid Amount', { exact: true }).fill('3300'); await page.getByRole('button', { name: 'Submit Admission & Generate Invoice', exact: true }).click();
  await page.getByText('Invoice generated successfully:', { exact: false }).waitFor(); assert.equal((await Admission.findOne({ lead: lead._id })).packageSnapshot.price, 3300);
  await page.goto(`${origin}/plan-master`); await plans.locator('#statMemberUsage').filter({ hasText: /^2 \/ 250$/ }).waitFor();
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[1]._id)); await plans.locator('#statMemberUsage').filter({ hasText: /^0 \/ --$/ }).waitFor();
  await plans.locator('[data-genie-action^="switchTab"]').nth(1).click(); await plans.getByText('No gym membership packages yet.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[0]._id));
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 1000 }]) {
    await page.setViewportSize(viewport);
    for (const [path, title, label, ready] of [['/plan-master', 'Plan Master', 'plans', '#statPlanStatus'], ['/account-master', 'Account Master', 'account', '#walletCards .balance-amount']]) {
      await page.goto(`${origin}${path}`); const frame = page.frameLocator(`iframe[title="${title}"]`); await frame.locator(ready).first().filter({ hasText: /review|850/i }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Outer overflow ${label} ${viewport.width}`);
      assert.ok(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Frame overflow ${label} ${viewport.width}`);
      await page.screenshot({ path: `${output}/${viewport.width === 390 ? 'mobile' : 'desktop'}-${label}.png`, fullPage: true });
      if (viewport.width === 390) {
        if (title === 'Plan Master') { await frame.locator('[data-genie-action^="switchTab"]').nth(1).click(); await frame.getByRole('button', { name: '+ Create Gym Package', exact: true }).click(); }
        else await frame.getByRole('button', { name: 'Recharge QA Andheri', exact: true }).click();
        const dialog = frame.getByRole('dialog'); await dialog.waitFor();
        assert.ok(await dialog.locator('.modal').evaluate((node) => { const rect = node.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight + 1; }), `Modal framing ${label}`);
        await page.screenshot({ path: `${output}/mobile-${label}-modal.png`, fullPage: true }); await frame.getByRole('button', { name: 'Cancel', exact: true }).last().click();
      }
    }
  }
  await page.goto(`${origin}/branch-master`); await page.getByRole('table').getByText('QA Andheri', { exact: true }).waitFor();
  assert.equal(await page.locator('iframe[title="Account Master"]').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Recharge', exact: true }).count(), 0);
  await page.goto(`${origin}/plan-master`); await plans.locator('#statMemberUsage').filter({ hasText: /^2 \/ 250$/ }).waitFor(); await plans.locator('[data-genie-action^="switchTab"]').nth(1).click();
  await plans.getByRole('button', { name: 'Archive Package: QA Quarterly Fitness', exact: true }).click(); await plans.getByText('No gym membership packages yet.', { exact: true }).waitFor();
  assert.equal(await Admission.countDocuments({ partner: owner._id }), 3); assert.equal(await Invoice.countDocuments({ partner: owner._id }), 3);
  assert.deepEqual(errors, []); console.log(`${live ? 'Live' : 'Production-build'} finance browser checks passed: exact uploaded sources, package CRUD/enrollment, immutable pricing, review subscriptions, real wallet recharge/deduction, reload, filtered ledger/CSV/reports, navigation, branch isolation, directory, desktop/mobile/modal framing.`);
  console.log(`Screenshots: ${output}`);
} catch (error) {
  if (browser) for (const context of browser.contexts()) for (const page of context.pages()) await page.screenshot({ path: `${output}/failure.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close(); if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (owner?.vendorCode === reference) {
      for (const model of [Invoice, Admission, Member, Lead, WalletTransaction, Wallet, GymPackage, PlanChange, CrmSubscription]) await model.deleteMany({ partner: owner._id });
      await Partner.deleteOne({ _id: owner._id, vendorCode: reference });
    }
    if (branches) await Branch.deleteMany({ _id: { $in: branches.map((branch) => branch._id) }, code: { $in: [`${reference}-A`, `${reference}-B`] } });
    if (!live) await cleanupTestDatabase(databaseName);
  } finally { await mongoose.disconnect(); }
  console.log('Temporary finance QA account and records removed.');
}
