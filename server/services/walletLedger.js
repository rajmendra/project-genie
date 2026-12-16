import mongoose from 'mongoose';
import Wallet from '../models/Wallet.js';
import WalletTransaction from '../models/WalletTransaction.js';

export const reject = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
export function positiveAmount(value) {
  const amount = Number(value);
  if (!['string', 'number'].includes(typeof value) || !Number.isFinite(amount) || amount <= 0 || amount > 100000000 || Math.abs(amount * 100 - Math.round(amount * 100)) > .00001) reject('Enter a positive amount with up to two decimal places.');
  return Math.round(amount * 100) / 100;
}
export function operationReference(key) {
  if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,120}$/.test(key)) reject('A valid transaction reference is required.');
  return key;
}
export async function applyLedgerEntry({ partner, branch, type, amount, description, category, actorName, operationKey, recordedManually = false, session }) {
  if (!['credit', 'debit'].includes(type)) reject('Invalid wallet transaction type.');
  amount = positiveAmount(amount);
  operationReference(operationKey);
  const previous = await WalletTransaction.findOne({ operationKey }).session(session);
  if (previous) {
    if (String(previous.partner) !== String(partner) || String(previous.branch) !== String(branch) || previous.type !== type || previous.amount !== amount || previous.category !== category) reject('This reference was already used for another transaction.', 409);
    return { wallet: await Wallet.findById(previous.wallet).session(session), transaction: previous };
  }
  let wallet = await Wallet.findOne({ partner, branch }).session(session);
  if (!wallet) {
    if (type === 'debit') reject('Insufficient wallet balance.');
    [wallet] = await Wallet.create([{ partner, branch, balance: 0 }], { session });
  }
  if (type === 'debit' && wallet.balance < amount) reject('Insufficient wallet balance.');
  wallet.balance = Math.round((wallet.balance + (type === 'credit' ? amount : -amount)) * 100) / 100;
  await wallet.save({ session });
  const [transaction] = await WalletTransaction.create([{
    wallet: wallet._id, partner, branch, type, amount, description, category,
    actorName, operationKey, referenceId: operationKey, balanceAfter: wallet.balance, recordedManually,
  }], { session });
  return { wallet, transaction };
}
export async function recordLedgerEntry(options) {
  return mongoose.connection.transaction((session) => applyLedgerEntry({ ...options, session }));
}
