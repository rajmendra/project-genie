import Partner from '../models/Partner.js';
import Branch from '../models/Branch.js';
import Member from '../models/Member.js';
import Invoice from '../models/Invoice.js';
import Wallet from '../models/Wallet.js';
import Expense from '../models/Expense.js';
import PlatformExpense from '../models/PlatformExpense.js';
import Session from '../models/Session.js';
import Remittance from '../models/Remittance.js';
import { dateRange, objectId } from './platformValidation.js';
import { fail } from './memberships.js';

const round = (n) => Math.round((n || 0) * 100) / 100;
const sum = (rows, key) => round(rows.reduce((total, row) => total + Number(row[key] || 0), 0));
const key = (branch, owner) => `${branch}:${owner}`;
export async function financialRows(query) {
  const branchMatch = query.outlet ? { branch: new (Branch.base.Types.ObjectId)(objectId(query.outlet, 'outlet')) } : {};
  const [outlets, owners, receipts, settlements, operatingExpenses, platformExpenses] = await Promise.all([
    Branch.find(query.outlet ? { _id: query.outlet } : {}).lean(),
    Partner.find({ role: { $ne: 'superadmin' } }).select('name vendorCode email branches status').lean(),
    Invoice.aggregate([{ $match: { ...branchMatch, ...dateRange(query, 'invoiceDate') } }, { $group: { _id: { branch: '$branch', owner: '$partner' }, collections: { $sum: '$amountPaid' }, gain: { $sum: { $round: [{ $multiply: ['$amountPaid', { $divide: [{ $ifNull: ['$platformCommissionPercent', 0] }, 100] }] }, 2] } } } }]),
    Remittance.aggregate([{ $match: { ...branchMatch, ...dateRange(query, 'date') } }, { $group: { _id: { branch: '$branch', owner: '$partner' }, settled: { $sum: { $cond: [{ $eq: ['$status', 'cleared'] }, '$amount', 0] } }, directSettlements: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'cleared'] }, { $in: ['$paymentMode', ['Cash', 'Bank Transfer']] }] }, '$amount', 0] } }, recordedOutstanding: { $sum: { $cond: [{ $ne: ['$status', 'cleared'] }, '$amount', 0] } } } }]),
    Expense.aggregate([{ $match: { ...branchMatch, status: { $ne: 'deleted' }, ...dateRange(query, 'date') } }, { $group: { _id: { branch: '$branch', owner: '$partner' }, total: { $sum: '$amount' } } }]),
    PlatformExpense.aggregate([{ $match: { ...branchMatch, deletedAt: null, ...dateRange(query, 'date') } }, { $group: { _id: '$branch', total: { $sum: '$amount' } } }]),
  ]);
  const receiptMap = new Map(receipts.map((r) => [key(r._id.branch, r._id.owner), r]));
  const settlementMap = new Map(settlements.map((r) => [key(r._id.branch, r._id.owner), r]));
  const expenseMap = new Map(operatingExpenses.map((r) => [key(r._id.branch, r._id.owner), r.total]));
  const platformMap = new Map(platformExpenses.map((r) => [String(r._id), r.total]));
  const rows = [];
  for (const outlet of outlets) {
    const matches = owners.filter((owner) => owner.branches.some((id) => String(id) === String(outlet._id)));
    for (const owner of matches.length ? matches : [{ _id: null, name: 'Unassigned', vendorCode: '--' }]) {
      if (query.owner && String(owner._id) !== objectId(query.owner, 'owner')) continue;
      const k = key(outlet._id, owner._id); const receipt = receiptMap.get(k) || {}; const settlement = settlementMap.get(k) || {};
      const collected = round(receipt.collections); const gain = round(receipt.gain); const settled = round(settlement.settled);
      rows.push({ id: String(outlet._id), ownerId: String(owner._id || ''), outlet: outlet.name, outletCode: outlet.code, owner: owner.name, ownerCode: owner.vendorCode, percentageCut: outlet.commissionPercent || 0,
        collected, gain, settled, payable: round(collected - gain - settled), directSettlements: round(settlement.directSettlements), recordedOutstanding: round(settlement.recordedOutstanding), outletExpenses: round(expenseMap.get(k)), platformExpenses: matches.length === 1 ? round(platformMap.get(String(outlet._id))) : 0,
        profit: round(gain - (matches.length === 1 ? platformMap.get(String(outlet._id)) || 0 : 0)), status: outlet.status || 'approved' });
    }
  }
  return rows;
}
export async function platformDashboard(query) {
  const rows = await financialRows(query);
  const [owners, outlets, users, activeSessions, wallets, expenses, pendingOwners, pendingOutlets] = await Promise.all([
    Partner.countDocuments({ role: { $ne: 'superadmin' }, status: { $ne: 'deleted' }, ...dateRange(query) }),
    Branch.countDocuments({ status: { $ne: 'inactive' }, ...dateRange(query) }), Member.countDocuments(dateRange(query)),
    Session.countDocuments({ status: { $in: ['active', 'near-end', 'overtime'] }, endTime: { $gt: new Date() } }),
    Wallet.aggregate([{ $group: { _id: null, total: { $sum: '$balance' } } }]),
    PlatformExpense.aggregate([{ $match: { deletedAt: null, ...dateRange(query, 'date') } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    Partner.countDocuments({ role: { $ne: 'superadmin' }, status: 'pending' }), Branch.countDocuments({ status: 'pending' }),
  ]);
  const gain = sum(rows, 'gain'); const totalExpenses = round(expenses[0]?.total);
  return { collections: sum(rows, 'collected'), gain, totalExpenses, profit: round(gain - totalExpenses), payableToOutlets: sum(rows, 'payable'), directSettlements: sum(rows, 'directSettlements'), recordedOutstanding: sum(rows, 'recordedOutstanding'), totalWallet: round(wallets[0]?.total), owners, outlets, users, activeSessions, pendingOwners, pendingOutlets, topOutlets: [...rows].sort((a, b) => b.collected - a.collected).slice(0, 8) };
}
const columns = (entries) => entries.map(([key, label]) => ({ key, label }));
export async function buildReport(type, query) {
  let rows; let fields;
  if (type === 'outlets') {
    rows = await financialRows(query);
    fields = [['owner', 'Owner'], ['ownerCode', 'Owner code'], ['outlet', 'Outlet'], ['outletCode', 'Outlet code'], ['percentageCut', 'Current cut %'], ['collected', 'Recorded collections'], ['gain', 'Commission gain'], ['settled', 'Cleared remittances'], ['payable', 'Unsettled payable'], ['outletExpenses', 'Outlet expenses'], ['platformExpenses', 'Platform expenses'], ['profit', 'Platform profit']];
  } else if (type === 'owners') {
    const financial = await financialRows(query);
    const owners = await Partner.find({ role: { $ne: 'superadmin' }, ...(query.owner ? { _id: objectId(query.owner, 'owner') } : {}) }).select('name vendorCode email phone status branches').lean();
    rows = owners.map((owner) => { const entries = financial.filter((entry) => entry.ownerId === String(owner._id)); return { owner: owner.name, ownerCode: owner.vendorCode, email: owner.email || '', status: owner.status || 'active', outlets: entries.length, collected: sum(entries, 'collected'), gain: sum(entries, 'gain'), payable: sum(entries, 'payable'), settled: sum(entries, 'settled'), profit: sum(entries, 'profit') }; });
    fields = [['owner', 'Owner'], ['ownerCode', 'Owner code'], ['email', 'Email'], ['status', 'Status'], ['outlets', 'Outlets'], ['collected', 'Recorded collections'], ['gain', 'Commission gain'], ['payable', 'Unsettled payable'], ['settled', 'Cleared remittances'], ['profit', 'Platform profit']];
  } else if (type === 'users') {
    const filter = { ...dateRange(query), ...(query.outlet ? { branch: objectId(query.outlet, 'outlet') } : {}), ...(query.owner ? { partner: objectId(query.owner, 'owner') } : {}) };
    const users = await Member.find(filter).populate('partner', 'name vendorCode').populate('branch', 'name').lean();
    const usage = await Session.aggregate([{ $match: dateRange(query, 'startTime') }, { $group: { _id: '$member', count: { $sum: 1 } } }]);
    const counts = new Map(usage.map((r) => [String(r._id), r.count]));
    rows = users.map((user) => ({ memberCode: user.memberCode, name: `${user.name} ${user.surname}`.trim(), email: user.email, phone: user.phoneNumber, owner: user.partner?.name || '', outlet: user.branch?.name || '', registered: user.createdAt.toISOString().slice(0, 10), sessions: counts.get(String(user._id)) || 0, status: user.status || 'active' }));
    fields = [['memberCode', 'User code'], ['name', 'User'], ['email', 'Email'], ['phone', 'Phone'], ['owner', 'Owner'], ['outlet', 'Outlet'], ['registered', 'Registered'], ['sessions', 'Sessions in period'], ['status', 'Status']];
  } else if (type === 'remittances') {
    const records = await Remittance.find({ ...dateRange(query, 'date'), ...(query.outlet ? { branch: objectId(query.outlet, 'outlet') } : {}), ...(query.owner ? { partner: objectId(query.owner, 'owner') } : {}) }).populate('partner', 'name vendorCode').populate('branch', 'name code').sort({ date: -1 }).lean();
    rows = records.map((r) => ({ id: String(r._id), invoiceNo: r.invoiceNo, owner: r.partner?.name || '', ownerCode: r.partner?.vendorCode || '', outlet: r.branch?.name || '', memberName: r.memberName || '', amount: r.amount, paymentMode: r.paymentMode, date: r.date?.toISOString().slice(0, 10) || '', status: r.status, remarks: r.remarks || '' }));
    fields = [['invoiceNo', 'Reference'], ['owner', 'Owner'], ['ownerCode', 'Owner code'], ['outlet', 'Outlet'], ['memberName', 'Member'], ['amount', 'Amount'], ['paymentMode', 'Payment mode'], ['date', 'Date'], ['status', 'Status'], ['remarks', 'Remarks']];
  } else fail('Choose an outlet, owner, user or remittance report.');
  if (query.search) { const search = String(query.search).toLowerCase().trim(); rows = rows.filter((r) => Object.values(r).join(' ').toLowerCase().includes(search)); }
  if (query.status) rows = rows.filter((r) => r.status === query.status);
  return { columns: columns(fields), rows };
}
