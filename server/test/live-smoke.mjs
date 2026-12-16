import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';

assert.ok(process.env.GENIE_LIVE_URL, 'Set GENIE_LIVE_URL to the deployed site URL.');
dotenv.config({ path: '../.vercel/.env.production.local', quiet: true });
const origin = process.env.GENIE_LIVE_URL;
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const reference = `QA-${randomUUID()}`;
const password = randomUUID();
const output = resolve('../artifacts/live-member-qa');
await mkdir(output, { recursive: true });
let branch;
let partner;
let browser;
let session;
const request = async (path, method = 'GET', body) => {
  const response = await fetch(`${origin}/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${response.status} ${JSON.stringify(data)}`);
  return data;
};
try {
  await mongoose.connect(process.env.MONGO_URI);
  branch = await Branch.create({ code: reference, name: 'Verification Branch' });
  partner = await Partner.create({ vendorCode: reference, password, name: 'Verification Gym', branches: [branch._id] });
  const health = await request('/health');
  assert.equal(health.status, 'ok');
  session = await request('/auth/login', 'POST', { vendorCode: reference, password });
  const registered = await request('/members', 'POST', {
    branch: String(branch._id), name: 'QA', surname: 'Verification', phoneNumber: '+919000000001', whatsappNumber: '+919000000001',
    planMonths: 1, startDate: '2026-01-31', totalAmount: 1000, paidAmount: 200,
    paymentMode: 'Cash', paymentEstimatedDate: '2026-02-10', requestKey: randomUUID(),
  });
  assert.equal(registered.admission.endDate.slice(0, 10), '2026-02-28');
  const payment = await request(`/members/${registered.member._id}/payments`, 'POST', {
    branch: String(branch._id), admissionId: registered.admission._id, paidAmount: 300, paymentMode: 'UPI', requestKey: randomUUID(),
  });
  assert.equal(payment.admission.balanceAmount, 500);
  assert.equal(payment.admission.paymentEstimatedDate.slice(0, 10), '2026-02-10');
  const renewal = await request(`/members/${registered.member._id}/renew`, 'POST', {
    branch: String(branch._id), planMonths: 3, startDate: '2026-11-11', totalAmount: 3000, paidAmount: 1000, paymentMode: 'Cash', requestKey: randomUUID(),
  });
  assert.equal(renewal.admission.endDate.slice(0, 10), '2027-02-11');
  const members = await request(`/members?branch=${branch._id}`);
  assert.equal(members.length, 1);
  assert.equal(members[0].balanceAmount, 2500);
  const matched = await request(`/members?branch=${branch._id}&memberId=${registered.member.memberCode}&memberName=verification`);
  assert.equal(matched.length, 1);
  const mismatch = await request(`/members?branch=${branch._id}&memberId=${registered.member.memberCode}&memberName=NotMatching`);
  assert.equal(mismatch.length, 0);
  const detail = await request(`/members/${registered.member._id}?branch=${branch._id}`);
  assert.equal(detail.invoices.length, 3);
  assert.equal(detail.memberships.length, 2);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript((session) => { localStorage.setItem('token', session.token); localStorage.setItem('partner', JSON.stringify(session)); }, session);
  const page = await context.newPage();
  const list = page.frameLocator('iframe[title="All members list"]');
  const form = page.frameLocator('iframe[title="Member registration"]');
  const billing = page.frameLocator('iframe[title="Billing and invoicing"]');
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/member-master`);
  await list.getByRole('link', { name: 'QA Verification', exact: true }).waitFor();
  assert.equal(await list.locator('th').first().evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(0, 86, 179)');
  await page.screenshot({ path: `${output}/live-desktop-members.png`, fullPage: true });
  await list.getByRole('link', { name: 'QA Verification', exact: true }).click();
  await page.getByRole('heading', { name: 'Invoices & Payment Receipts', exact: true }).waitFor();
  await page.getByRole('button', { name: `View invoice ${renewal.invoice.invoiceNo}` }).click();
  await page.frameLocator('iframe[title="Invoice preview"]').getByRole('heading', { name: 'Membership Invoice', exact: true }).waitFor();
  await page.screenshot({ path: `${output}/live-desktop-invoice.png`, fullPage: true });
  await page.getByRole('button', { name: 'Close invoice' }).click();
  await page.goto(`${origin}/member-master/new`);
  await form.getByRole('heading', { name: 'Add New Member', exact: true }).waitFor();
  assert.equal(await form.getByRole('button', { name: 'Add Member', exact: true }).evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(37, 99, 235)');
  await page.screenshot({ path: `${output}/live-desktop-add-member.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/member-master/billing`);
  await billing.getByLabel('Member ID', { exact: true }).fill(registered.member.memberCode);
  await billing.getByLabel('Member Name', { exact: true }).fill('Verification');
  await billing.getByRole('button', { name: 'Fetch Details' }).click();
  await billing.getByRole('link', { name: 'QA Verification', exact: true }).waitFor();
  await page.mouse.move(0, 0);
  assert.equal(await billing.locator('.fetch-btn').evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(0, 123, 255)');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${output}/live-mobile-billing.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Live checks passed: original uploaded HTML styling, health, login, registration, payment, due date preservation, renewal, ID/name lookup, balances, invoice history, desktop pages, mobile billing.');
} finally {
  if (browser) await browser.close();
  if (partner?.vendorCode === reference) {
    for (const model of [Invoice, Admission, Member]) await model.deleteMany({ partner: partner._id });
    await Partner.deleteOne({ _id: partner._id, vendorCode: reference });
  }
  if (branch?.code === reference) await Branch.deleteOne({ _id: branch._id, code: reference });
  await mongoose.disconnect();
  console.log('Temporary verification account and records removed.');
}
