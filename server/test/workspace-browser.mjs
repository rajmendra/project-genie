import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import TeamMember from '../models/TeamMember.js';
import Expense from '../models/Expense.js';
import Notification from '../models/Notification.js';
import GymRequest from '../models/GymRequest.js';
import GymPackage from '../models/GymPackage.js';
import Session from '../models/Session.js';
import Lead from '../models/Lead.js';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';
import PlanChange from '../models/PlanChange.js';
import CrmSubscription from '../models/CrmSubscription.js';
import Message from '../models/Message.js';
import auth from '../routes/auth.js';
import members from '../routes/members.js';
import account from '../routes/account.js';
import plans from '../routes/plans.js';
import team from '../routes/team.js';
import sessions from '../routes/sessions.js';
import expenses from '../routes/expenses.js';
import notifications from '../routes/notifications.js';
import leads from '../routes/leads.js';
import messages from '../routes/messages.js';
import remittances from '../routes/remittances.js';
import dashboard from '../routes/dashboard.js';
import gymRequests from '../routes/gymRequests.js';
import adminRoutes from '../routes/admin.js';
import { cleanupTestDatabase } from './cleanup.js';
import { today } from '../services/memberships.js';
const live = process.env.GENIE_LIVE_URL;
dotenv.config({ path: live ? '../.vercel/.env.production.local' : '.env', quiet: true });
const { chromium } = await import(process.env.GENIE_PLAYWRIGHT_MODULE || 'playwright');
const reference = `QA-WORK-${randomUUID()}`; const databaseName = `genie_workspace_ui_${randomUUID().slice(0, 8)}`; const output = resolve(`../artifacts/${live ? 'live-' : ''}workspace-qa`); await mkdir(output, { recursive: true });
let browser, server, owner, admin, branches, approvedBranch;
try {
  await mongoose.connect(process.env.MONGO_URI, live ? {} : { dbName: databaseName });
  branches = await Branch.create([{ name: 'Andheri Fitness', code: `${reference}-A`, location: 'Andheri West, Mumbai' }, { name: 'Bandra Studio', code: `${reference}-B`, location: 'Bandra, Mumbai' }]);
  const password = randomUUID(); owner = await Partner.create({ name: 'QA Fitness Group', vendorCode: reference, password, branches: branches.map((branch) => branch._id) }); admin = await Partner.create({ name: 'QA Super Admin', vendorCode: `${reference}-ADMIN`, password, role: 'superadmin', branches: [] });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  let origin = live;
  if (!live) { const app = express(); app.use(express.json()); for (const [path, route] of Object.entries({ auth, members, account, plans, team, sessions, expenses, notifications, leads, messages, remittances, dashboard, admin: adminRoutes, 'gym-requests': gymRequests })) app.use(`/api/${path}`, route); app.use(express.static(resolve('../client/dist'))); app.get('*', (req, res) => res.sendFile(resolve('../client/dist/index.html'))); server = app.listen(0, '127.0.0.1'); await new Promise((resolve) => server.once('listening', resolve)); origin = `http://127.0.0.1:${server.address().port}`; }
  const login = async (vendorCode) => { const response = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vendorCode, password }) }); assert.equal(response.status, 200); return response.json(); };
  const ownerAccount = await login(reference); const adminAccount = await login(`${reference}-ADMIN`);
  const api = async (path, method = 'GET', body, token = ownerAccount.token) => { const response = await fetch(`${origin}/api${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: response.status, data: await response.json() }; };
  const future = (days) => { const date = new Date(`${today()}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
  const seeded = [];
  for (let index = 0; index < 2; index++) { const saved = await api('/members', 'POST', { branch: String(branches[index]._id), name: ['Meera', 'Rohan'][index], surname: 'Shah', planMonths: 'custom', planType: 'custom', startDate: today(), endDate: future(5 + index), totalAmount: 3000, paidAmount: 2000, paymentMode: 'UPI', requestKey: randomUUID() }); assert.equal(saved.status, 201); seeded.push(saved.data); }
  await Session.create(seeded.map((saved, index) => ({ partner: owner._id, branch: branches[index]._id, memberId: saved.member.memberCode, memberName: `${saved.member.name} Shah`, memberType: index ? 'Online' : 'Offline', startTime: new Date(), endTime: new Date(Date.now() + (30 + index * 10) * 60000), status: 'active' })));
  await Lead.create([{ partner: owner._id, branch: branches[0]._id, leadName: 'Arjun Patel', phoneNumber: '9876543000', whatsappNumber: '9876543000', followUpDate: today(), followUpTime: '10:00', stage: 'Interested', status: 'active' }]);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true }); await context.addInitScript((account) => { localStorage.setItem('token', account.token); localStorage.setItem('partner', JSON.stringify(account)); }, ownerAccount);
  const page = await context.newPage(); page.setDefaultTimeout(30000); const errors = []; page.on('pageerror', (error) => errors.push(error.message)); page.on('dialog', async (dialog) => dialog.accept());
  await page.goto(`${origin}/dashboard`); await page.getByRole('heading', { name: 'Business overview', exact: true }).waitFor(); await page.getByRole('combobox', { name: 'Selected branch' }).selectOption('ALL');
  await page.locator('.dashboard-stat').filter({ hasText: 'Active members' }).locator('.dashboard-stat-value').filter({ hasText: /^2$/ }).waitFor(); assert.equal(await page.getByText('My Wallet Master', { exact: true }).count(), 0);
  await page.screenshot({ path: `${output}/desktop-dashboard.png`, fullPage: true }); console.log('Overview and All gyms verified.');
  await page.goto(`${origin}/branch-master`); await page.getByRole('table').getByText('Andheri Fitness', { exact: true }).waitFor(); await page.getByRole('table').getByText('Bandra Studio', { exact: true }).waitFor(); await page.getByRole('button', { name: 'Request new gym', exact: true }).click();
  await page.getByRole('combobox', { name: 'Requesting gym', exact: true }).selectOption(String(branches[0]._id)); await page.getByLabel('New gym name', { exact: true }).fill('QA Powai Gym'); await page.getByLabel('Address / location', { exact: true }).fill('Powai, Mumbai'); await page.getByLabel('Contact name', { exact: true }).fill('QA Owner'); await page.getByLabel('Contact phone', { exact: true }).fill('9876543001'); await page.getByLabel('Contact email', { exact: true }).fill('qa@example.invalid'); await page.getByRole('button', { name: 'Submit request', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Super Admin review queue' }).waitFor();
  const request = await GymRequest.findOne({ partner: owner._id }); assert.equal(request.status, 'pending');
  for (const gymName of ['QA Design Review Gym', 'QA Rejected Gym']) {
    const submitted = await api('/gym-requests', 'POST', { branch: String(branches[0]._id), gymName, location: 'Mumbai, Maharashtra', contactName: 'QA Operations', contactPhone: '9876543003', email: 'qa.operations@example.invalid', note: 'Additional location for the partner network.', requestKey: randomUUID() });
    assert.equal(submitted.status, 201);
  }
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); await adminContext.addInitScript((account) => { localStorage.setItem('token', account.token); localStorage.setItem('partner', JSON.stringify(account)); }, adminAccount); const adminPage = await adminContext.newPage(); adminPage.setDefaultTimeout(30000); adminPage.on('pageerror', (error) => errors.push(error.message));
  await adminPage.goto(`${origin}/`); await adminPage.waitForURL('**/admin/dashboard');
  await adminPage.goto(`${origin}/admin/gym-requests`);
  await adminPage.getByRole('searchbox', { name: 'Search gym, partner or contact' }).fill(reference);
  await adminPage.getByRole('button', { name: 'Review QA Powai Gym', exact: true }).click(); await adminPage.getByLabel('Review note', { exact: true }).fill('Approved for review'); await adminPage.getByRole('button', { name: 'Confirm decision', exact: true }).click(); await adminPage.getByRole('status').filter({ hasText: 'Request reviewed' }).waitFor(); approvedBranch = (await GymRequest.findById(request._id)).approvedBranch; assert.ok(approvedBranch); await adminPage.screenshot({ path: `${output}/desktop-super-admin.png`, fullPage: true });
  await adminPage.getByRole('button', { name: 'Review QA Rejected Gym', exact: true }).click();
  await adminPage.getByRole('combobox', { name: 'Request decision' }).selectOption('rejected');
  await adminPage.getByLabel('Review note', { exact: true }).fill('Address verification required.');
  await adminPage.getByRole('button', { name: 'Confirm decision', exact: true }).click();
  await adminPage.getByRole('dialog').waitFor({ state: 'hidden' });
  await adminPage.getByRole('link', { name: 'Rejected requests', exact: true }).click();
  await adminPage.waitForURL('**/admin/gym-requests?status=rejected');
  await adminPage.waitForFunction(() => document.querySelectorAll('.request-row').length === 1);
  await adminPage.getByRole('button', { name: 'View QA Rejected Gym', exact: true }).waitFor();
  assert.equal(await adminPage.locator('.request-row').count(), 1);
  await adminPage.getByRole('complementary', { name: 'Request details' }).getByText('Address verification required.', { exact: true }).waitFor();
  await adminPage.getByRole('link', { name: 'Approved gyms', exact: true }).click();
  await adminPage.waitForURL('**/admin/gym-requests?status=approved');
  await adminPage.getByRole('complementary', { name: 'Request details' }).getByText('Approved for review', { exact: true }).waitFor();
  await adminPage.getByRole('link', { name: 'All requests', exact: true }).click();
  await adminPage.waitForURL('**/admin/gym-requests');
  await adminPage.getByRole('tab', { name: /^All/, selected: true }).focus();
  await adminPage.keyboard.press('ArrowRight');
  await adminPage.waitForURL('**/admin/gym-requests?status=pending');
  await adminPage.getByRole('tab', { name: /^Pending/, selected: true }).press('Home');
  await adminPage.waitForURL('**/admin/gym-requests');
  await adminPage.getByRole('searchbox', { name: 'Search gym, partner or contact' }).fill('No matching gym');
  await adminPage.getByText('No matching requests', { exact: true }).waitFor();
  await adminPage.getByRole('button', { name: 'Reset filters', exact: true }).click();
  if (live) await adminPage.getByRole('searchbox', { name: 'Search gym, partner or contact' }).fill(reference);
  await adminPage.getByRole('button', { name: 'View QA Design Review Gym', exact: true }).click();
  for (const width of [1440, 1024, 768, 390, 360]) {
    await adminPage.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    await adminPage.waitForFunction(() => innerWidth >= 1024 || document.querySelector('.workspace-sidebar').getBoundingClientRect().right <= 0);
    assert.ok(await adminPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Admin overflow: ${width}`);
    await adminPage.screenshot({ path: `${output}/${width === 1440 ? 'desktop' : width === 390 ? 'mobile' : width}-super-admin.png`, fullPage: true });
  }
  await adminPage.getByRole('button', { name: 'Open navigation', exact: true }).click();
  await adminPage.getByRole('link', { name: 'Pending review', exact: true }).click();
  await adminPage.waitForURL('**/admin/gym-requests?status=pending');
  await adminPage.locator('.request-row').filter({ hasText: 'QA Powai Gym' }).waitFor({ state: 'hidden' });
  assert.equal(await adminPage.locator('.request-row').count(), 1);
  await adminPage.getByRole('button', { name: 'Review QA Design Review Gym', exact: true }).click();
  assert.ok(await adminPage.getByRole('dialog').isVisible());
  await adminPage.getByRole('button', { name: 'Close dialog', exact: true }).click();
  console.log('Super Admin status views, inspector, approval/rejection, filters and five responsive viewports verified.');
  await page.reload(); await page.getByRole('button', { name: 'Gym list', exact: true }).click(); await page.getByRole('table').getByText('QA Powai Gym', { exact: true }).waitFor(); console.log('Gym request, Super Admin approval and new assigned gym verified.');
  await page.goto(`${origin}/member-master/new`); await page.getByRole('combobox', { name: 'Record gym', exact: true }).selectOption(String(branches[0]._id)); const form = page.frameLocator('iframe[title="Member registration"]'); await form.locator('#name').fill('Custom'); await form.locator('#surname').fill('Member'); await form.locator('#planType').selectOption('custom'); await form.locator('#endDate').fill(future(17)); await form.locator('#totalAmount').fill('1000'); await form.locator('#paidAmount').fill('250'); await form.locator('#paymentMode').selectOption('Bank Transfer'); await form.getByRole('button', { name: 'Add Member', exact: true }).click(); await page.waitForURL(/\/member-master\/[a-f0-9]{24}$/); await page.getByRole('button', { name: 'Close invoice', exact: true }).click();
  const custom = await Member.findOne({ partner: owner._id, name: 'Custom' }); const customAdmission = await Admission.findOne({ member: custom._id }); assert.equal(customAdmission.planType, 'custom'); assert.equal(customAdmission.paymentMode, 'Bank Transfer'); assert.equal(customAdmission.endDate.toISOString().slice(0, 10), future(17));
  await page.goto(`${origin}/member-master`); const memberList = page.frameLocator('iframe[title="All members list"]'); await memberList.getByRole('combobox', { name: 'Payment mode filter' }).selectOption('Bank Transfer'); await memberList.getByRole('link', { name: 'Custom Member', exact: true }).waitFor(); assert.equal(await memberList.locator('tbody tr').count(), 1);
  await page.goto(`${origin}/member-master/billing?member=${custom._id}&action=renew`); const billing = page.frameLocator('iframe[title="Billing and invoicing"]'); await billing.locator('#billingPlanType').selectOption('custom'); await billing.locator('#billingEndDate').fill(future(45)); await billing.locator('#totalAmount').fill('1500'); await billing.locator('#paidAmount').fill('1500'); await billing.getByRole('button', { name: 'Process Renewal', exact: true }).click(); await page.getByRole('dialog').waitFor(); await page.getByRole('button', { name: 'Close invoice', exact: true }).click(); assert.equal(await Admission.countDocuments({ member: custom._id }), 2); console.log('Custom membership dates, payment modes, All gyms lookup and renewal verified.');
  await page.goto(`${origin}/plan-master`); await page.getByRole('combobox', { name: 'Record gym', exact: true }).selectOption(String(branches[0]._id)); const plan = page.frameLocator('iframe[title="Plan Master"]'); await plan.locator('#statPlanName').filter({ hasText: 'No review plan selected' }).waitFor(); await plan.locator('[data-genie-action^="switchTab"]').nth(1).click(); await plan.getByRole('button', { name: '+ Create Gym Package', exact: true }).click(); await plan.locator('#mPkgName').fill('QA Monthly Strength'); await plan.locator('#mPkgPrice').fill('2000'); await plan.getByRole('button', { name: 'Save Package', exact: true }).click(); await plan.getByRole('status').filter({ hasText: 'Gym package saved' }).waitFor(); await plan.getByRole('button', { name: 'Edit Package: QA Monthly Strength', exact: true }).click(); await plan.locator('#mPkgPrice').fill('2300'); await plan.getByRole('button', { name: 'Save Package', exact: true }).click(); await plan.getByRole('status').filter({ hasText: 'Gym package saved' }).waitFor(); assert.equal((await GymPackage.findOne({ partner: owner._id })).price, 2300); await plan.getByRole('searchbox', { name: 'Search packages', exact: true }).fill('No match'); await plan.getByText('No packages match the selected filters.', { exact: true }).waitFor(); await plan.getByRole('searchbox', { name: 'Search packages', exact: true }).fill(''); console.log('Editable and filtered packages verified.');
  await page.goto(`${origin}/expense-master`); await page.getByRole('button', { name: 'Add expense', exact: true }).click(); await page.getByRole('combobox', { name: 'Expense gym' }).selectOption(String(branches[0]._id)); await page.getByRole('combobox', { name: 'Expense category' }).selectOption('Rent'); await page.getByLabel('Amount', { exact: true }).fill('1000'); await page.getByRole('button', { name: 'Save expense', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Expense saved' }).waitFor(); await page.getByRole('button', { name: 'Edit expense Rent', exact: true }).click(); await page.getByLabel('Amount', { exact: true }).fill('1100'); await page.getByRole('button', { name: 'Save expense', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Expense saved' }).waitFor(); await page.getByRole('button', { name: 'Delete record', exact: true }).click(); await page.getByRole('button', { name: 'Edit expense Rent', exact: true }).waitFor(); await page.getByRole('button', { name: 'Delete expense Rent', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: 'Delete expense', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Expense deleted' }).waitFor(); assert.equal((await Expense.findOne({ partner: owner._id })).status, 'deleted'); console.log('Expense edit/delete and retained audit verified.');
  await page.goto(`${origin}/notifications`); await page.getByRole('button', { name: 'New notification', exact: true }).click(); await page.getByRole('combobox', { name: 'Notification gym' }).selectOption(String(branches[0]._id)); await page.getByLabel('Title', { exact: true }).fill('QA Gym Hours'); await page.getByLabel('Message', { exact: true }).fill('Holiday hours: 8 AM to 6 PM.'); await page.getByRole('combobox', { name: 'Notification priority' }).selectOption('high'); await page.getByRole('button', { name: 'Publish notification', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Team notification published' }).waitFor(); assert.equal((await Notification.findOne({ partner: owner._id })).createdBy, 'QA Fitness Group'); await page.getByRole('button', { name: /QA Gym Hours/ }).click(); await page.getByRole('heading', { name: 'QA Gym Hours', exact: true }).waitFor(); console.log('Manual team notifications verified.');
  await Expense.create({ partner: owner._id, branch: branches[0]._id, category: 'Other', amount: 75, paymentMode: 'Cash', date: null, description: 'Legacy undated expense' });
  await page.goto(`${origin}/team-master`); const teamFrame = page.frameLocator('iframe[title="Team Master"]'); await teamFrame.locator('#memberName').fill('QA Reception'); await teamFrame.locator('#contactNumber').fill('9876543002'); await teamFrame.locator('#sameAsContactCheck').check(); await teamFrame.locator('#emailId').fill('qa.reception@example.invalid'); await teamFrame.locator('#designation').selectOption('Receptionist'); await teamFrame.locator(`input[name="branches"][value="${branches[0]._id}"]`).check(); await teamFrame.getByRole('checkbox', { name: 'View Notification', exact: true }).check(); await teamFrame.getByRole('checkbox', { name: 'create Notification', exact: true }).check(); await teamFrame.getByRole('button', { name: 'Save Team Member', exact: true }).click(); const credentials = teamFrame.getByRole('region', { name: 'Team login credentials' }); await credentials.waitFor(); const staffCode = await credentials.locator('code').nth(0).textContent(); const staffPassword = await credentials.locator('code').nth(1).textContent(); const staffLogin = await api('/auth/login', 'POST', { vendorCode: staffCode, password: staffPassword }); assert.equal(staffLogin.status, 200); assert.equal(staffLogin.data.modulePermissions[0].create, true); assert.equal(staffLogin.data.modulePermissions[0].edit, false); assert.equal((await api('/expenses?branch=ALL', 'GET', undefined, staffLogin.data.token)).status, 403); await credentials.getByRole('button', { name: 'Dismiss' }).click(); console.log('Team action permission matrix and restricted staff access verified.');
  await page.goto(`${origin}/session-master`); const sessionFrame = page.frameLocator('iframe[title="Session Master"]'); await sessionFrame.locator('#activeCount').filter({ hasText: /^2$/ }).waitFor(); assert.equal(await sessionFrame.getByRole('textbox', { name: 'Member ID', exact: true }).count(), 0); assert.equal(await sessionFrame.getByRole('button', { name: /Scan QR/ }).count(), 0); await sessionFrame.getByRole('searchbox', { name: 'Search sessions' }).fill('Meera'); assert.equal(await sessionFrame.locator('#activeTableBody tr').count(), 1); await sessionFrame.getByRole('searchbox', { name: 'Search sessions' }).fill(''); console.log('Session filters and removal of QR controls verified.');
  await TeamMember.updateOne({ partner: owner._id, staffCode }, { $addToSet: { modules: 'Dashboard' } });
  const restrictedDashboard = await api('/dashboard?branch=ALL', 'GET', undefined, staffLogin.data.token); assert.equal(restrictedDashboard.status, 200); assert.deepEqual(restrictedDashboard.data.followUps, []); assert.deepEqual(restrictedDashboard.data.expiring, []);
  const staffContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); await staffContext.addInitScript((account) => { localStorage.setItem('token', account.token); localStorage.setItem('partner', JSON.stringify(account)); }, staffLogin.data); const staffPage = await staffContext.newPage(); staffPage.setDefaultTimeout(30000); await staffPage.goto(`${origin}/dashboard`); await staffPage.getByRole('heading', { name: 'Business overview', exact: true }).waitFor(); assert.equal(await staffPage.getByRole('heading', { name: 'Follow-ups due', exact: true }).count(), 0); assert.equal(await staffPage.getByRole('heading', { name: 'Memberships expiring soon', exact: true }).count(), 0); console.log('Dashboard detail permissions verified for staff.');
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const [path, title] of [['/dashboard', 'dashboard'], ['/member-master', 'members'], ['/team-master', 'team'], ['/session-master', 'sessions'], ['/account-master', 'account'], ['/expense-master', 'expenses'], ['/notifications', 'notifications'], ['/branch-master', 'gyms']]) {
      await page.goto(`${origin}${path}`); await page.waitForLoadState('networkidle');
      for (const frame of page.frames().filter((frame) => frame.parentFrame())) await frame.locator('body').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Outer overflow: ${title} ${viewport.width}`);
      if (title === 'dashboard' && viewport.width === 390) assert.ok(await page.locator('.dashboard-table .table-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth), 'Mobile dashboard session actions should not require horizontal scrolling');
      for (const frame of page.frames().filter((frame) => frame.parentFrame())) assert.ok(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Frame overflow: ${title} ${viewport.width}`);
      await page.screenshot({ path: `${output}/${viewport.width === 390 ? 'mobile' : 'desktop'}-${title}.png`, fullPage: true });
    }
  }
  assert.deepEqual(errors, []); console.log(`${live ? 'Live' : 'Production-build'} workspace checks passed: redesigned dashboard/navigation, All gyms, Super Admin approval, custom dates/payment modes, packages, expense edit/delete, manual notifications, team action permissions, session filters, desktop/mobile. Screenshots: ${output}`);
} catch (error) {
  if (browser) for (const context of browser.contexts()) for (const page of context.pages()) await page.screenshot({ path: `${output}/failure-${context === browser.contexts()[0] ? 'owner' : 'admin'}.png`, fullPage: true }).catch(() => {});
  throw error;
} finally {
  if (browser) await browser.close(); if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (live) {
      if (owner?.vendorCode === reference) { for (const request of await GymRequest.find({ partner: owner._id }).select('approvedBranch').lean()) if (request.approvedBranch) await Branch.deleteOne({ _id: request.approvedBranch, name: 'QA Powai Gym' }); for (const model of [Member, Admission, Invoice, TeamMember, Expense, Notification, GymRequest, GymPackage, Session, Lead, Wallet, WalletTransaction, PlanChange, CrmSubscription, Message]) await model.deleteMany({ partner: owner._id }); await Partner.deleteOne({ _id: owner._id, vendorCode: reference }); }
      if (admin?.vendorCode === `${reference}-ADMIN`) await Partner.deleteOne({ _id: admin._id, vendorCode: `${reference}-ADMIN` });
      if (branches) await Branch.deleteMany({ _id: { $in: branches.map((branch) => branch._id) }, code: { $in: [`${reference}-A`, `${reference}-B`] } });
      if (approvedBranch) await Branch.deleteOne({ _id: approvedBranch, name: 'QA Powai Gym' });
    } else await cleanupTestDatabase(databaseName);
  } finally { await mongoose.disconnect(); }
  console.log('Temporary workspace QA accounts and records removed.');
}
