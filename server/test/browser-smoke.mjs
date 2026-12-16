import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { cleanupTestDatabase } from './cleanup.js';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Invoice from '../models/Invoice.js';
import memberRoutes from '../routes/members.js';
import notificationRoutes from '../routes/notifications.js';
import authRoutes from '../routes/auth.js';

dotenv.config({ quiet: true });
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const databaseName = `genie_members_test_ui_${randomUUID().slice(0, 8)}`;
const output = resolve('../artifacts/member-qa');
await mkdir(output, { recursive: true });
if (process.env.GENIE_REFERENCE_DIR) {
  for (const file of ['SCREEN.html', 'SCREEN1.html', 'SCREEN2_updated-1.html']) {
    const original = await readFile(resolve(process.env.GENIE_REFERENCE_DIR, file), 'utf8');
    const imported = await readFile(resolve('../client/src/templates', file), 'utf8');
    assert.equal(imported.replaceAll('\r\n', '\n').trimEnd(), original.replaceAll('\r\n', '\n').trimEnd());
  }
  console.log('All three imported HTML sources match the uploaded files.');
}
let server;
let browser;
try {
  await mongoose.connect(process.env.MONGO_URI, { dbName: databaseName });
  const branches = await Branch.create([{ code: 'UI-A', name: 'Andheri West' }, { code: 'UI-B', name: 'Bandra East' }]);
  const partner = await Partner.create({ vendorCode: 'UI-TEST', password: randomUUID(), name: 'Genie Fitness', branches: branches.map((branch) => branch._id) });
  await Promise.all([Member.init(), Invoice.init()]);
  const token = jwt.sign({ id: partner._id }, process.env.JWT_SECRET);
  const session = { ...partner.toObject(), password: undefined, branches: branches.map((branch) => branch.toObject()), token };
  const app = express(); app.use(express.json()); app.use('/api/members', memberRoutes); app.use('/api/notifications', notificationRoutes);
  app.use('/api/auth', authRoutes);
  if (process.env.GENIE_BUILT_CLIENT) {
    app.use(express.static(resolve('../client/dist')));
    app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html')));
  }
  server = app.listen(5001, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript((session) => { localStorage.setItem('token', session.token); localStorage.setItem('partner', JSON.stringify(session)); }, session);
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('dialog', (dialog) => { pageErrors.push(`Unexpected prototype alert: ${dialog.message()}`); dialog.dismiss(); });
  const form = page.frameLocator('iframe[title="Member registration"]');
  const list = page.frameLocator('iframe[title="All members list"]');
  const billing = page.frameLocator('iframe[title="Billing and invoicing"]');
  const url = process.env.GENIE_WEB_URL || (process.env.GENIE_BUILT_CLIENT ? 'http://127.0.0.1:5001' : 'http://127.0.0.1:5178');
  await page.goto(`${url}/member-master`);
  await list.getByText('No members yet', { exact: true }).waitFor();
  assert.equal(await list.locator('th').first().evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(0, 86, 179)');
  await page.getByRole('link', { name: 'Add Member', exact: true }).click();
  await form.locator('#name').fill('Ananya');
  await form.locator('#surname').fill('Shah');
  await form.locator('#phoneNumber').fill('+91 98765 43210');
  await form.locator('#isWhatsAppSame').check();
  assert.equal(await form.locator('#whatsappNumber').inputValue(), '+91 98765 43210');
  await form.locator('#phoneNumber').fill('+91 98765 43211');
  assert.equal(await form.locator('#whatsappNumber').inputValue(), '+91 98765 43211');
  await form.locator('#isWhatsAppSame').uncheck();
  assert.equal(await form.locator('#whatsappNumber').inputValue(), '');
  await form.locator('#isWhatsAppSame').check();
  await form.locator('#email').fill('ananya@example.com');
  await form.locator('#documentRef').fill('TEST-123');
  await form.locator('#address').fill('Andheri West, Mumbai');
  await form.locator('#pinCode').fill('400053');
  await form.locator('#planType').selectOption('1');
  await form.locator('#startDate').fill('2026-01-31');
  assert.equal(await form.locator('#endDate').inputValue(), '2026-02-28');
  await form.locator('#totalAmount').fill('1500');
  await form.locator('#isPaidFull').check();
  await form.locator('#totalAmount').fill('2000');
  assert.equal(await form.locator('#paidAmount').inputValue(), '2000');
  await form.locator('#isPaidFull').uncheck();
  await form.locator('#paidAmount').fill('500');
  await form.locator('#paymentEstimatedDate').fill('2026-02-10');
  assert.equal(await form.locator('#balanceDue').inputValue(), '1500.00');
  assert.equal(await form.getByRole('button', { name: 'Add Member' }).evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(37, 99, 235)');
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${output}/desktop-add-member.png`, fullPage: true });
  await form.getByRole('button', { name: 'Add Member' }).click();
  await page.getByRole('dialog').waitFor();
  const invoiceFrame = page.frameLocator('iframe[title="Invoice preview"]');
  await invoiceFrame.getByRole('heading', { name: 'Membership Invoice' }).waitFor();
  const preview = await (await page.locator('iframe[title="Invoice preview"]').elementHandle()).contentFrame();
  await preview.evaluate(() => { window.print = () => { window.printWasCalled = true; }; });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  assert.equal(await preview.evaluate(() => window.printWasCalled), true);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = await downloadEvent;
  await download.saveAs(`${output}/sample-invoice.html`);
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await page.getByRole('heading', { name: 'Ananya Shah', exact: true }).waitFor();
  const memberId = new URL(page.url()).pathname.split('/').at(-1);
  const savedMember = await Member.findById(memberId);
  await page.goto(`${url}/member-master/new`);
  await form.locator('#name').fill('Duplicate contact');
  await form.locator('#phoneNumber').fill('+91 98765 43211');
  await form.getByRole('button', { name: 'Add Member' }).click();
  await form.getByRole('alert').filter({ hasText: 'already exists' }).waitFor();
  await page.goto(`${url}/member-master`);
  const editButton = list.getByRole('button', { name: 'Edit Details: Ananya Shah', exact: true });
  await editButton.waitFor();
  assert.equal(await editButton.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(40, 167, 69)');
  assert.equal(await list.getByRole('button', { name: 'Renew: Ananya Shah', exact: true }).evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(255, 193, 7)');
  await editButton.click();
  assert.equal(await form.locator('#isWhatsAppSame').isChecked(), true);
  await form.locator('#surname').fill('Mehta');
  await form.getByRole('button', { name: 'Save Changes' }).click();
  await page.getByRole('heading', { name: 'Ananya Mehta', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Record Payment', exact: true }).click();
  await billing.getByRole('link', { name: 'Ananya Mehta', exact: true }).waitFor();
  assert.equal(await billing.locator('.fetch-btn').evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(0, 123, 255)');
  await billing.locator('#paidAmount').fill('500');
  await billing.getByRole('button', { name: 'Process Due Payment', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await billing.getByRole('button', { name: 'Process Renewal', exact: true }).click();
  await billing.locator('#billingPlanType').selectOption('3');
  await billing.locator('#billingStartDate').fill('2026-11-11');
  assert.equal(await billing.locator('#billingEndDate').inputValue(), '2027-02-11');
  await billing.locator('#totalAmount').fill('6000');
  await billing.locator('#paidAmount').fill('6000');
  await billing.getByRole('button', { name: 'Process Renewal', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await page.goto(`${url}/member-master/${memberId}`);
  await page.getByRole('heading', { name: 'Membership History' }).waitFor();
  assert.equal(await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Membership History' }) }).locator('tbody tr').count(), 2);
  await page.goto(`${url}/member-master/billing`);
  await billing.getByRole('button', { name: 'Fetch Details' }).click();
  await billing.getByRole('alert').filter({ hasText: 'Please enter a Member ID or Member Name.' }).waitFor();
  await billing.locator('#memberId').fill(savedMember.memberCode);
  await billing.locator('#memberName').fill('Not matching');
  await billing.getByRole('button', { name: 'Fetch Details' }).click();
  await billing.getByText('No members found.', { exact: true }).waitFor();
  await billing.locator('#memberName').fill('Ananya');
  await billing.getByRole('button', { name: 'Fetch Details' }).click();
  await billing.getByRole('link', { name: 'Ananya Mehta', exact: true }).waitFor();
  await page.screenshot({ path: `${output}/desktop-billing.png`, fullPage: true });
  const initialResponse = await context.request.post(`${url}/api/members`, {
    headers: { Authorization: `Bearer ${session.token}` },
    data: { branch: String(branches[0]._id), name: 'Initial', surname: 'Payment', planMonths: 1, startDate: '2026-11-11', totalAmount: 1000, paidAmount: 0, paymentMode: 'Cash', requestKey: randomUUID() },
  });
  assert.equal(initialResponse.status(), 201);
  const initial = await initialResponse.json();
  await page.goto(`${url}/member-master/billing?member=${initial.member._id}`);
  await billing.getByRole('link', { name: 'Initial Payment', exact: true }).waitFor();
  await billing.locator('#paidAmount').fill('1000');
  await billing.getByRole('button', { name: 'Process Initial Payment', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await billing.getByText('All membership payments are settled.', { exact: true }).waitFor();
  await page.goto(`${url}/member-master`);
  await list.getByRole('link', { name: 'Ananya Mehta', exact: true }).waitFor();
  await page.screenshot({ path: `${output}/desktop-members.png`, fullPage: true });
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[1]._id));
  await list.getByText('No members yet', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Selected branch' }).selectOption(String(branches[0]._id));
  await list.getByRole('link', { name: 'Ananya Mehta', exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, label, frameTitle, ready] of [
    ['/member-master', 'members', 'All members list', 'Ananya Mehta'],
    ['/member-master/new', 'add-member', 'Member registration', 'Add New Member'],
    [`/member-master/billing?member=${memberId}`, 'billing', 'Billing and invoicing', 'Ananya Mehta'],
  ]) {
    await page.goto(`${url}${path}`);
    const content = page.frameLocator(`iframe[title="${frameTitle}"]`);
    await content.getByText(ready, { exact: true }).waitFor();
    const dimensions = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
    assert.ok(dimensions.width <= dimensions.viewport, `Mobile overflow on ${path}`);
    const childWidth = await content.locator('body').evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
    assert.ok(childWidth.width <= childWidth.viewport, `Embedded mobile overflow on ${path}`);
    await page.screenshot({ path: `${output}/mobile-${label}.png`, fullPage: true });
  }
  assert.deepEqual(pageErrors, []);
  console.log('Uploaded HTML checks passed: original colors/layouts, registration, edit, phone copy/reset, calculated dates/balance, full/partial payment, renewal, lookup, invoice print/download, branch isolation, desktop/mobile.');
  console.log(`Screenshots: ${output}`);
} finally {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    await cleanupTestDatabase(databaseName);
  } finally { await mongoose.disconnect(); }
}
