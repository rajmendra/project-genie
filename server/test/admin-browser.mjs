import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import TeamMember from '../models/TeamMember.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Session from '../models/Session.js';
import Message from '../models/Message.js';
import Remittance from '../models/Remittance.js';
import GymPackage from '../models/GymPackage.js';
import PlatformPlan from '../models/PlatformPlan.js';
import PlatformDocument from '../models/PlatformDocument.js';
import PlatformExpense from '../models/PlatformExpense.js';
import ImportBatch from '../models/ImportBatch.js';
import auth from '../routes/auth.js';
import admin from '../routes/admin.js';
import outlets, { documentRouter } from '../routes/outlets.js';
import members from '../routes/members.js';
import sessions from '../routes/sessions.js';
import messages from '../routes/messages.js';
import notifications from '../routes/notifications.js';
import account from '../routes/account.js';
import plans from '../routes/plans.js';
import team from '../routes/team.js';
import dashboard from '../routes/dashboard.js';
import gymRequests from '../routes/gymRequests.js';
import { cleanupTestDatabase } from './cleanup.js';

const live = process.env.GENIE_LIVE_URL;
dotenv.config({ path: live ? '../.vercel/.env.production.local' : '.env', quiet: true });
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const ref = `QA-FLOW-${randomUUID().slice(0, 8)}`; const database = `genie_workspace_ui_${randomUUID().slice(0, 8)}`;
const output = resolve(`../artifacts/${live ? 'live-' : ''}admin-flow-qa`); await mkdir(output, { recursive: true });
let browser, server, adminRecord, owner, outlet, user, platformPlan, expense, importId, importedOwner;
const errors = [];
try {
  await mongoose.connect(process.env.MONGO_URI, live ? {} : { dbName: database });
  const password = randomUUID(); adminRecord = await Partner.create({ name: ref, vendorCode: `${ref}-ADMIN`, password, role: 'superadmin' });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  let origin = live;
  if (!live) {
    const app = express(); app.use(express.json({ limit: '3mb' }));
    for (const [path, route] of Object.entries({ auth, admin, outlets, documents: documentRouter, members, sessions, messages, notifications, account, plans, team, dashboard, 'gym-requests': gymRequests })) app.use(`/api/${path}`, route);
    app.use(express.static(resolve('../client/dist'))); app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html')));
    server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`;
  }
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', (error) => errors.push(error.message));
  const submit = async (target, button, path, method = 'POST') => {
    const response = target.waitForResponse((response) => new URL(response.url()).pathname === `/api${path}` && response.request().method() === method);
    response.catch(() => {});
    const scope = await target.getByRole('dialog').count() ? target.getByRole('dialog').last() : target;
    await scope.getByRole('button', { name: button, exact: true }).click();
    const result = await response; const body = await result.json(); assert.ok(result.ok(), `${method} ${path}: ${JSON.stringify(body)}`); return body;
  };
  const go = async (path) => {
    await page.goto(`${origin}${path}`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.waitForFunction(() => !document.body.textContent.includes('Loading records...') && !document.body.textContent.includes('Loading outlet...'));
  };
  await page.goto(`${origin}/login`); await page.locator('#loginCode').fill(adminRecord.vendorCode); await page.locator('#loginPassword').fill(password); await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await page.waitForURL('**/admin/dashboard');
  await page.getByRole('heading', { name: 'Platform overview', exact: true }).waitFor();
  await go('/admin/owners'); await page.getByRole('button', { name: 'Add owner', exact: true }).click();
  await page.getByLabel('Full name', { exact: true }).fill(ref); await page.getByLabel('Email', { exact: true }).fill(`${ref.toLowerCase()}@example.invalid`); await page.getByLabel('Phone', { exact: true }).fill(`98${String(Date.now()).slice(-8)}`);
  const createdOwner = await submit(page, 'Create pending owner', '/admin/owners'); owner = createdOwner.owner;
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Change status for ${ref}`, exact: true }).click();
  await submit(page, 'Confirm decision', `/admin/owners/${owner._id}/status`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  console.log('Super Admin sign-in, owner creation, approval and credentials verified.');

  await go('/admin/outlets'); await page.getByRole('button', { name: 'Add outlet', exact: true }).click();
  await page.getByLabel('Outlet owner', { exact: true }).selectOption(owner._id); await page.getByLabel('Outlet name', { exact: true }).fill(`${ref} Studio`); await page.getByLabel('Contact name', { exact: true }).fill(ref); await page.getByLabel('Contact phone', { exact: true }).fill(owner.phone); await page.getByLabel('Contact email', { exact: true }).fill(owner.email); await page.getByLabel('Address / location', { exact: true }).fill('Andheri West, Mumbai'); await page.getByLabel('Platform percentage cut', { exact: true }).fill('15');
  outlet = await submit(page, 'Create pending outlet', '/admin/outlets'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await go(`/admin/outlets/${outlet._id}`); assert.equal(await page.getByRole('button', { name: 'Outlet QR', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: 'Verification documents', exact: true }).click();
  for (const category of ['business-registration', 'owner-identity']) {
    await page.getByRole('button', { name: 'Submit document', exact: true }).click(); await page.getByLabel('Document type', { exact: true }).selectOption(category);
    await page.locator('input[type=file]').setInputFiles({ name: `${category}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await submit(page, 'Upload document', `/outlets/${outlet._id}/documents`); await page.getByRole('dialog').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: `Verify ${category}.pdf`, exact: true }).click();
    const document = await PlatformDocument.findOne({ entityId: outlet._id, category });
    await submit(page, 'Confirm decision', `/admin/documents/${document._id}`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  }
  await page.getByRole('button', { name: 'Review outlet', exact: true }).click(); await submit(page, 'Confirm decision', `/admin/outlets/${outlet._id}/status`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Outlet QR', exact: true }).click(); const qrImage = page.locator('.outlet-qr img'); await qrImage.waitFor(); assert.ok(await qrImage.evaluate((img) => img.complete && img.naturalWidth >= 300)); await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Trainers', exact: true }).click(); await page.getByRole('button', { name: 'Assign trainer', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill(`${ref} Trainer`); await page.getByRole('dialog').getByLabel('Email', { exact: true }).fill(`trainer-${ref.toLowerCase()}@example.invalid`); await page.getByRole('dialog').getByLabel('Phone', { exact: true }).fill('9876501222'); await submit(page, 'Assign trainer', `/admin/outlets/${outlet._id}/trainers`); await page.getByRole('button', { name: 'Done', exact: true }).click();
  console.log('Outlet creation, document uploads/verification, approval, rendered QR and trainer account verified.');

  await go('/admin/plans'); await page.getByRole('button', { name: 'Create plan', exact: true }).click();
  await page.getByLabel('Plan title', { exact: true }).fill(`${ref} Monthly`); await page.getByLabel('Selling amount', { exact: true }).fill('1000'); await page.getByLabel('Listing amount', { exact: true }).fill('1200'); await page.getByLabel('Included services', { exact: true }).fill('Gym access\nStrength training'); await page.getByRole('checkbox', { name: new RegExp(`${ref} Studio`) }).check();
  platformPlan = await submit(page, 'Save for approval', '/admin/plans'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Review plan ${ref} Monthly`, exact: true }).click(); await submit(page, 'Confirm decision', `/admin/plans/${platformPlan._id}/status`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const published = await GymPackage.findOne({ platformPlan: platformPlan._id }); assert.ok(published);
  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); const ownerPage = await ownerContext.newPage(); ownerPage.setDefaultTimeout(30000); ownerPage.on('pageerror', (error) => errors.push(error.message));
  await ownerPage.goto(`${origin}/login`); await ownerPage.locator('#loginCode').fill(createdOwner.credentials.email); await ownerPage.locator('#loginPassword').fill(createdOwner.credentials.password); await ownerPage.getByRole('button', { name: 'Sign In', exact: true }).click(); await ownerPage.waitForURL('**/dashboard');
  await ownerPage.goto(`${origin}/member-master/new`); const form = ownerPage.frameLocator('iframe[title="Member registration"]'); await form.locator('#gymPackage').selectOption(String(published._id)); await form.locator('#name').fill(`${ref} Member`); await form.locator('#surname').fill('Test'); await form.locator('#paidAmount').fill('1000'); await form.getByRole('button', { name: 'Add Member', exact: true }).click(); await ownerPage.waitForURL(/\/member-master\/[a-f0-9]{24}$/); await ownerPage.getByRole('button', { name: 'Close invoice', exact: true }).click();
  user = await Member.findOne({ partner: owner._id }); const invoice = await Invoice.findOne({ member: user._id }); assert.equal(invoice.amountPaid, 1000); assert.equal(invoice.platformCommissionPercent, 15);
  const savedOutlet = await Branch.findById(outlet._id); await ownerPage.goto(`${origin}/check-in?outlet=${outlet._id}&token=${savedOutlet.qrToken}`); await ownerPage.getByLabel('Member ID', { exact: true }).fill(user.memberCode); await submit(ownerPage, 'Check in member', '/sessions/check-in'); await ownerPage.getByRole('status').filter({ hasText: 'checked in successfully' }).waitFor();
  console.log('Approved plan appears in partner enrolment; canonical payment and QR check-in verified.');

  await ownerPage.goto(`${origin}/contact-genie`); await ownerPage.getByRole('button', { name: 'New query', exact: true }).click(); await ownerPage.getByLabel('Subject', { exact: true }).fill(`${ref} Support`); await ownerPage.getByLabel('Message', { exact: true }).fill('Please confirm our onboarding.'); const ticket = await submit(ownerPage, 'Submit query', '/messages'); await ownerPage.getByRole('dialog').waitFor({ state: 'hidden' });
  await go('/admin/support'); await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Open query ${ref} Support`, exact: true }).click(); await page.getByLabel('Ticket status', { exact: true }).selectOption('resolved'); await page.getByLabel('Reply / remark', { exact: true }).fill('Onboarding confirmed.'); await submit(page, 'Save support update', `/admin/support/${ticket._id}`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await ownerPage.reload(); await ownerPage.getByRole('button', { name: `Open query ${ref} Support`, exact: true }).click(); await ownerPage.getByText('Onboarding confirmed.', { exact: true }).waitFor(); await ownerPage.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await go('/admin/expenses'); await page.getByRole('button', { name: 'Add platform expense', exact: true }).click(); await page.getByLabel('Category', { exact: true }).fill(`${ref} Hosting`); await page.getByLabel('Amount', { exact: true }).fill('50'); await page.getByLabel('Expense outlet', { exact: true }).selectOption(outlet._id); expense = await submit(page, 'Save expense', '/admin/expenses'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Attach receipt for ${ref} Hosting`, exact: true }).click(); await page.locator('input[type=file]').setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') }); await submit(page, 'Upload document', `/admin/expenses/${expense._id}/documents`); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const receiptDownload = page.waitForEvent('download'); receiptDownload.catch(() => {}); await page.getByRole('button', { name: 'Download receipt.pdf', exact: true }).click(); assert.equal((await receiptDownload).suggestedFilename(), 'receipt.pdf');
  await Remittance.create({ partner: owner._id, branch: outlet._id, invoiceNo: `${ref}-SETTLE`, memberName: user.name, amount: 100, paymentMode: 'Bank Transfer', status: 'payable' });
  await go('/admin/reports?type=remittances'); await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Update remittance ${ref}-SETTLE`, exact: true }).click(); await page.getByLabel('Recorded status', { exact: true }).selectOption('cleared'); await page.getByLabel('Reconciliation remark', { exact: true }).fill('QA bookkeeping confirmation; no transfer.'); const settlement = await Remittance.findOne({ partner: owner._id }); await submit(page, 'Record settlement status', `/admin/remittances/${settlement._id}`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  const reportDownload = page.waitForEvent('download'); reportDownload.catch(() => {}); await page.getByRole('button', { name: 'Export CSV', exact: true }).click(); assert.equal((await reportDownload).suggestedFilename(), 'genie-remittances-report.csv');
  console.log('Partner support round trip, expense receipt download, remittance reconciliation and CSV export verified.');

  await go('/admin/users'); await page.getByRole('button', { name: 'Add user', exact: true }).click();
  await page.getByLabel('First name', { exact: true }).fill(`${ref} Manual`); await page.getByLabel('Surname', { exact: true }).fill('User'); await page.getByLabel('Email', { exact: true }).fill(`manual-${ref.toLowerCase()}@example.invalid`); await page.getByLabel('Phone', { exact: true }).fill(`96${String(Date.now()).slice(-8)}`); await page.getByLabel('User outlet', { exact: true }).selectOption(outlet._id);
  const manualUser = await submit(page, 'Create user', '/admin/users'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('searchbox').fill(ref); await page.getByRole('button', { name: `Edit ${ref} Manual`, exact: true }).click(); await page.getByLabel('Surname', { exact: true }).fill('Updated'); await submit(page, 'Save changes', `/admin/users/${manualUser._id}`, 'PUT'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: `Change status for ${user.name}`, exact: true }).click(); await page.getByLabel('Decision', { exact: true }).selectOption('blocked'); await page.getByLabel('Reason / remark', { exact: true }).fill('QA access review'); await submit(page, 'Confirm decision', `/admin/users/${user._id}/status`, 'PATCH'); await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await Session.countDocuments({ partner: owner._id, member: user._id, status: 'active' }), 0);
  const userDownload = page.waitForEvent('download'); userDownload.catch(() => {}); await page.getByRole('button', { name: 'Export CSV', exact: true }).click(); assert.equal((await userDownload).suggestedFilename(), 'genie-users.csv');
  console.log('User creation, profile editing, blocking active check-in and directory CSV verified.');

  await go('/admin/import'); const templateDownload = page.waitForEvent('download'); templateDownload.catch(() => {}); await page.getByRole('button', { name: 'Download template', exact: true }).click(); assert.match((await templateDownload).suggestedFilename(), /template.xlsx$/);
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet('owners'); sheet.addRow(['name', 'email', 'phone', 'remark']); sheet.addRow([`${ref} Imported`, `imported-${ref.toLowerCase()}@example.invalid`, `97${String(Date.now()).slice(-8)}`, 'QA imported owner']);
  await page.locator('input[type=file]').setInputFiles({ name: 'owners.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await workbook.xlsx.writeBuffer()) });
  const preview = await submit(page, 'Preview import', '/admin/imports/preview'); importId = preview._id; assert.equal(preview.rows[0].errors.length, 0);
  const committed = await submit(page, 'Import 1 owners', `/admin/imports/${importId}/commit`); importedOwner = committed.created[0].id; await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'Users', exact: true }).click();
  const usersWorkbook = new ExcelJS.Workbook(); const usersSheet = usersWorkbook.addWorksheet('users'); usersSheet.addRow(['owner_code', 'outlet_code', 'name', 'surname', 'email', 'phone']); usersSheet.addRow([owner.vendorCode, outlet.code, `${ref} Imported User`, 'Test', `user-${ref.toLowerCase()}@example.invalid`, `94${String(Date.now()).slice(-8)}`]);
  await page.locator('input[type=file]').setInputFiles({ name: 'users.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await usersWorkbook.xlsx.writeBuffer()) });
  const usersPreview = await submit(page, 'Preview import', '/admin/imports/preview'); assert.deepEqual(usersPreview.rows[0].errors, []); await submit(page, 'Import 1 users', `/admin/imports/${usersPreview._id}/commit`);
  const duplicatePreview = await submit(page, 'Preview import', '/admin/imports/preview'); assert.ok(duplicatePreview.rows[0].errors.length); assert.ok(await page.getByRole('button', { name: 'Import 1 users', exact: true }).isDisabled());
  const errorDownload = page.waitForEvent('download'); errorDownload.catch(() => {}); await page.getByRole('button', { name: 'Download row errors', exact: true }).click(); assert.equal((await errorDownload).suggestedFilename(), 'genie-import-errors.csv');
  console.log('Excel templates, owner/user import commits, duplicate rejection and row-error CSV verified.');

  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const [path, name] of [['/admin/dashboard','overview'], ['/admin/owners','owners'], ['/admin/users','users'], ['/admin/outlets','outlets'], [`/admin/outlets/${outlet._id}`,'outlet-detail'], ['/admin/plans','plans'], ['/admin/reports?type=owners','reports'], ['/admin/support','support'], ['/admin/expenses','expenses'], ['/admin/import','import']]) {
      await go(path); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: outer overflow at ${viewport.width}`); await page.getByRole('heading', { level: 1 }).waitFor();
      await page.screenshot({ path: `${output}/${viewport.width === 390 ? 'mobile' : 'desktop'}-${name}.png`, fullPage: true });
    }
  }
  assert.deepEqual(errors, []); console.log(`${live ? 'Live' : 'Production-build'} complete admin workflow passed; desktop/mobile screenshots: ${output}`);
} catch (error) {
  if (browser) for (const [index, context] of browser.contexts().entries()) for (const page of context.pages()) await page.screenshot({ path: `${output}/failure-${index}.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close(); if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (live) {
      if (!owner) owner = await Partner.findOne({ name: ref, role: 'partner' });
      const branchIds = owner ? (await Partner.findById(owner._id).select('branches').lean())?.branches || [] : [];
      if (owner) {
        for (const model of [Member, TeamMember, Admission, Invoice, Session, Message, Remittance, GymPackage]) await model.deleteMany({ partner: owner._id });
        await PlatformDocument.deleteMany({ $or: [{ partner: owner._id }, ...(expense ? [{ entityType: 'expense', entityId: expense._id }] : [])] });
        await PlatformPlan.deleteMany({ title: `${ref} Monthly` }); await PlatformExpense.deleteMany({ category: `${ref} Hosting` });
        await Branch.deleteMany({ _id: { $in: branchIds }, name: `${ref} Studio` }); await Partner.deleteOne({ _id: owner._id, name: ref });
      }
      if (importedOwner) await Partner.deleteOne({ _id: importedOwner, name: `${ref} Imported` });
      else await Partner.deleteMany({ name: `${ref} Imported`, role: 'partner' });
      if (adminRecord) { await ImportBatch.deleteMany({ createdBy: adminRecord._id }); await Partner.deleteOne({ _id: adminRecord._id, vendorCode: `${ref}-ADMIN` }); }
    } else await cleanupTestDatabase(database);
  } finally { await mongoose.disconnect(); }
  console.log('Temporary admin flow QA records removed.');
}
