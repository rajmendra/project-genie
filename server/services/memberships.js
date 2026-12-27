import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import Member from '../models/Member.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import GymPackage from '../models/GymPackage.js';
import Branch from '../models/Branch.js';

export const PLAN_MONTHS = [1, 2, 3, 6, 12];
export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer'];
export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: process.env.BUSINESS_TIME_ZONE || 'Asia/Dubai',
  year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

export function dateOnly(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`${label} is required.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) fail(`${label} is invalid.`);
  return value;
}

export function addMonths(value, months) {
  dateOnly(value, 'Start date');
  const date = new Date(`${value}T00:00:00.000Z`);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 10);
}

function amount(value, label) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number) || number < 0 || number > 100000000 || Math.abs(number * 100 - Math.round(number * 100)) > 0.00001) {
    fail(`${label} must be a positive amount with up to two decimal places.`);
  }
  return Math.round(number * 100) / 100;
}

const money = (value) => Math.round(value * 100) / 100;
const text = (value) => typeof value === 'string' ? value.trim() : '';

export function memberDetails(payload) {
  const result = Object.fromEntries(['name', 'surname', 'phoneNumber', 'whatsappNumber', 'email', 'documentRef', 'address', 'pinCode']
    .map((key) => [key, text(payload[key])]));
  if (!result.name) fail('Name is required.');
  for (const key of ['phoneNumber', 'whatsappNumber']) {
    if (result[key] && !/^\+?[\d\s()-]{7,25}$/.test(result[key])) fail(`Enter a valid ${key === 'phoneNumber' ? 'phone' : 'WhatsApp'} number.`);
    if (result[key] && !/^\d{7,15}$/.test(result[key].replace(/\D/g, ''))) fail('Phone numbers must contain 7 to 15 digits.');
  }
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) fail('Enter a valid email address.');
  result.phoneDigits = result.phoneNumber.replace(/\D/g, '');
  return result;
}

function dueDate(value, balance) {
  return balance && value ? dateOnly(value, 'Expected payment date') : null;
}

export function membershipDetails(payload, legacy = false) {
  const custom = payload.planType === 'custom' || payload.planMonths === 'custom';
  const planMonths = Number(payload.planMonths ?? parseInt(payload.membershipDuration, 10));
  if (!legacy && !custom && !PLAN_MONTHS.includes(planMonths)) fail('Select a supported membership plan.');
  const startDate = dateOnly(payload.startDate, 'Start date');
  const endDate = legacy || custom ? dateOnly(payload.endDate, 'End date') : addMonths(startDate, planMonths);
  if (endDate <= startDate) fail('End date must be after start date.');
  const totalAmount = amount(payload.totalAmount, 'Total amount');
  const discount = amount(payload.discount, 'Discount');
  const paidAmount = amount(payload.paidAmount, 'Paid amount');
  if (discount > totalAmount) fail('Discount cannot exceed the total amount.');
  if (paidAmount > money(totalAmount - discount)) fail('Paid amount cannot exceed the payable amount.');
  const balanceAmount = money(totalAmount - discount - paidAmount);
  const paymentMode = payload.paymentMode || 'Cash';
  if (!PAYMENT_MODES.includes(paymentMode)) fail('Select a valid payment mode.');
  return {
    planMonths: !custom && PLAN_MONTHS.includes(planMonths) ? planMonths : undefined,
    planType: custom ? 'custom' : 'calendar',
    membershipDuration: custom ? 'Custom dates' : legacy ? text(payload.membershipDuration) : `${planMonths} Month${planMonths > 1 ? 's' : ''}`,
    membershipType: text(payload.membershipType) || 'General',
    packageName: text(payload.packageName) || 'Gym Membership',
    startDate, endDate, totalAmount, discount, paidAmount, balanceAmount, paymentMode,
    paymentEstimatedDate: dueDate(payload.paymentEstimatedDate, balanceAmount),
    paymentRemark: text(payload.paymentRemark),
  };
}

async function packageMembership(payload, partner, branch, session, legacy = false) {
  if (!payload.packageId) return membershipDetails(payload, legacy);
  if (!mongoose.isValidObjectId(payload.packageId)) fail('Select a valid gym package.');
  const plan = await GymPackage.findOne({ _id: payload.packageId, partner, branch, archivedAt: null }).session(session);
  if (!plan) fail('This gym package is unavailable for the selected branch.', 404);
  if (payload.totalAmount !== undefined && Number(payload.totalAmount) !== plan.price) fail('The package price has changed. Select the package again.');
  if (payload.planMonths !== undefined && Number(payload.planMonths) !== plan.planMonths) fail('The package duration has changed. Select the package again.');
  const membership = membershipDetails({ ...payload,
    planType: 'calendar',
    planMonths: plan.planMonths, membershipDuration: `${plan.planMonths} Month${plan.planMonths > 1 ? 's' : ''}`,
    totalAmount: plan.price, membershipType: plan.category, packageName: plan.name,
    endDate: addMonths(payload.startDate, plan.planMonths),
  }, legacy);
  return { ...membership, package: plan._id, packageSnapshot: { name: plan.name, category: plan.category, price: plan.price, planMonths: plan.planMonths, features: [...plan.features] } };
}

async function invoiceFor({ member, admission, partner, branchName, kind, amountPaid, requestKey, session, paymentMode, paymentRemark }) {
  const branch = await Branch.findById(member.branch).session(session);
  const [invoice] = await Invoice.create([{
    partner: partner._id, branch: member.branch, member: member._id,
    platformCommissionPercent: branch?.commissionPercent || 0,
    lead: member.lead, admission: admission._id,
    invoiceNo: `INV-${today().replaceAll('-', '')}-${randomUUID().slice(0, 12).toUpperCase()}`,
    gymName: partner.name, branchName, memberCode: member.memberCode,
    memberName: `${member.name} ${member.surname}`.trim(), phoneNumber: member.phoneNumber,
    membershipType: admission.membershipType, totalAmount: admission.totalAmount,
    discount: admission.discount, amountPaid, paidTotal: admission.paidAmount,
    balanceAmount: admission.balanceAmount, startDate: admission.startDate, endDate: admission.endDate,
    paymentEstimatedDate: admission.paymentEstimatedDate,
    paymentMode: paymentMode || admission.paymentMode,
    paymentRemark: paymentRemark ?? admission.paymentRemark, kind,
    ...(requestKey ? { requestKey } : {}),
  }], { session });
  return invoice;
}

export async function transact(operation) {
  return mongoose.connection.transaction(operation);
}

async function existingResult(requestKey, partner, branch, session, expected = {}) {
  if (!requestKey) return null;
  if (typeof requestKey !== 'string' || !/^[a-zA-Z0-9-]{16,100}$/.test(requestKey)) fail('Invalid request reference.');
  const invoice = await Invoice.findOne({ requestKey, partner, branch }).session(session);
  if (!invoice) return null;
  if ((expected.member && String(invoice.member) !== String(expected.member))
    || (expected.admission && String(invoice.admission) !== String(expected.admission))
    || (expected.kind && invoice.kind !== expected.kind)) fail('This transaction reference was already used for another operation.', 409);
  const member = await Member.findById(invoice.member).session(session);
  const admission = await Admission.findById(invoice.admission).session(session);
  return { member, admission, invoice };
}

export async function registerMember({ payload, partner, branch, lead, legacy = false }) {
  const details = memberDetails(payload);
  return transact(async (session) => {
    const existing = await existingResult(payload.requestKey, partner._id, branch._id, session, { kind: 'initial' });
    if (existing) return existing;
    const membership = await packageMembership(payload, partner._id, branch._id, session, legacy);
    if (lead && await Member.exists({ partner: partner._id, lead: lead._id }).session(session)) fail('This lead is already registered as a member.', 409);
    const [member] = await Member.create([{
      ...details, partner: partner._id, branch: branch._id, lead: lead?._id,
    }], { session });
    const [admission] = await Admission.create([{
      ...membership, partner: partner._id, branch: branch._id, lead: lead?._id,
      member: member._id, memberName: `${member.name} ${member.surname}`.trim(), phoneNumber: member.phoneNumber,
    }], { session });
    member.currentAdmission = admission._id;
    await member.save({ session });
    const invoice = await invoiceFor({ member, admission, partner, branchName: branch.name, kind: 'initial', amountPaid: admission.paidAmount, requestKey: payload.requestKey, session });
    if (lead) {
      lead.stage = 'Enrolled and proceeded';
      lead.status = 'enrolled';
      lead.lastRemark = 'Admission Taken / Membership Taken';
      await lead.save({ session });
    }
    return { member, admission, invoice, ...(lead ? { lead } : {}) };
  });
}

export async function renewMember({ id, payload, partner, branch }) {
  return transact(async (session) => {
    const existing = await existingResult(payload.requestKey, partner._id, branch._id, session, { member: id, kind: 'renewal' });
    if (existing) return existing;
    const membership = await packageMembership(payload, partner._id, branch._id, session);
    const member = await Member.findOne({ _id: id, partner: partner._id, branch: branch._id }).session(session);
    if (!member) fail('Member not found.', 404);
    const previous = await Admission.findById(member.currentAdmission).session(session);
    if (previous && membership.startDate < previous.endDate.toISOString().slice(0, 10)) fail('Renewal must start on or after the current membership expiry date.');
    const [admission] = await Admission.create([{
      ...membership, partner: partner._id, branch: branch._id, member: member._id,
      lead: member.lead, memberName: `${member.name} ${member.surname}`.trim(), phoneNumber: member.phoneNumber, kind: 'renewal',
    }], { session });
    member.currentAdmission = admission._id;
    await member.save({ session });
    const invoice = await invoiceFor({ member, admission, partner, branchName: branch.name, kind: 'renewal', amountPaid: admission.paidAmount, requestKey: payload.requestKey, session });
    return { member, admission, invoice };
  });
}

export async function recordPayment({ id, payload, partner, branch }) {
  const paid = amount(payload.paidAmount, 'Payment amount');
  if (!paid) fail('Payment amount must be greater than zero.');
  if (!mongoose.isValidObjectId(payload.admissionId)) fail('Select a membership to pay.');
  if (!PAYMENT_MODES.includes(payload.paymentMode)) fail('Select a valid payment mode.');
  return transact(async (session) => {
    const existing = await existingResult(payload.requestKey, partner._id, branch._id, session, { member: id, admission: payload.admissionId, kind: 'payment' });
    if (existing) return existing;
    const member = await Member.findOne({ _id: id, partner: partner._id, branch: branch._id }).session(session);
    if (!member) fail('Member not found.', 404);
    const admission = await Admission.findOne({ _id: payload.admissionId, member: member._id, partner: partner._id, branch: branch._id }).session(session);
    if (!admission) fail('Membership not found.', 404);
    if (paid > admission.balanceAmount) fail('Payment cannot exceed the outstanding balance.');
    admission.paidAmount = money(admission.paidAmount + paid);
    admission.balanceAmount = money(admission.balanceAmount - paid);
    admission.paymentEstimatedDate = dueDate(
      payload.paymentEstimatedDate === undefined ? admission.paymentEstimatedDate?.toISOString().slice(0, 10) : payload.paymentEstimatedDate,
      admission.balanceAmount,
    );
    await admission.save({ session });
    const invoice = await invoiceFor({ member, admission, partner, branchName: branch.name, kind: 'payment', amountPaid: paid, paymentMode: payload.paymentMode, paymentRemark: text(payload.paymentRemark), requestKey: payload.requestKey, session });
    return { member, admission, invoice };
  });
}
