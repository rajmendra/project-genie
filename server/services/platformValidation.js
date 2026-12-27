import mongoose from 'mongoose';
import { fail, dateOnly } from './memberships.js';

export const text = (value, label, max = 2000, required = false) => {
  if (value != null && typeof value !== 'string') fail(`Enter a valid ${label}.`);
  const result = (value || '').trim();
  if ((required && !result) || result.length > max) fail(`Enter ${label}${required ? '' : ' of'} up to ${max} characters.`);
  return result;
};
export const email = (value, required = true) => {
  const result = text(value, 'email', 250, required).toLowerCase();
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail('Enter a valid email address.');
  return result;
};
export const phone = (value, required = true) => {
  const result = text(value, 'phone', 25, required);
  if (result && (!/^\+?[\d\s()-]{7,25}$/.test(result) || !/^\d{7,15}$/.test(result.replace(/\D/g, '')))) fail('Enter a valid phone number.');
  return result;
};
export const amount = (value, label = 'amount', min = 0) => {
  if (value === '' || value == null || typeof value === 'boolean') fail(`Enter a valid ${label}.`);
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > 100000000 || Math.abs(n * 100 - Math.round(n * 100)) > .00001) fail(`Enter a valid ${label} with up to two decimal places.`);
  return Math.round(n * 100) / 100;
};
export const objectId = (value, label = 'record') => {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) fail(`Invalid ${label}.`);
  return value;
};
export function dateRange(query, key = 'createdAt') {
  const range = {};
  if (query.from) range.$gte = new Date(`${dateOnly(query.from, 'From date')}T00:00:00Z`);
  if (query.to) range.$lt = new Date(new Date(`${dateOnly(query.to, 'To date')}T00:00:00Z`).getTime() + 86400000);
  if (query.from && query.to && query.from > query.to) fail('From date must be on or before To date.');
  return Object.keys(range).length ? { [key]: range } : {};
}
export function csv(columns, rows) {
  const cell = (value) => `"${String(value ?? '').replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""')}"`;
  return '\uFEFF' + [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}
export const adminOnly = (req, res, next) => req.actor.role === 'superadmin' ? next() : res.status(403).json({ message: 'Super Admin access required.' });
export const handle = (operation) => async (req, res) => {
  try { await operation(req, res); }
  catch (error) { res.status(error.code === 11000 ? 409 : error.status || 400).json({ message: error.code === 11000 ? 'A matching record already exists. Refresh and check for duplicates.' : error.message }); }
};
