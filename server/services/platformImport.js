import ExcelJS from 'exceljs';
import yauzl from 'yauzl';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import Partner from '../models/Partner.js';
import Member from '../models/Member.js';
import Branch from '../models/Branch.js';
import ImportBatch from '../models/ImportBatch.js';
import { email, phone, text } from './platformValidation.js';
import { fail } from './memberships.js';

export const IMPORT_COLUMNS = {
  owners: ['name', 'email', 'phone', 'remark'],
  users: ['owner_code', 'outlet_code', 'name', 'surname', 'email', 'phone'],
};
export async function importTemplate(entity) {
  if (!IMPORT_COLUMNS[entity]) fail('Choose owners or users.');
  const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet(entity, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = IMPORT_COLUMNS[entity].map((key) => ({ header: key, key, width: key === 'remark' ? 50 : 28, style: { numFmt: '@' } }));
  sheet.getRow(1).height = 26; sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF30343A' } };
  sheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + sheet.columnCount)}1` };
  const guide = workbook.addWorksheet('Guide');
  guide.columns = [{ width: 110 }];
  guide.addRows([['Genie Fit bulk import'], ['Fill the first worksheet with up to 100 records. Do not change its header names.'], ['Keep phone numbers and owner/outlet codes as text. Formula cells are not accepted.'], ['Owners are created pending approval. Login details are generated only on successful import.'], ['Users require an existing owner code and an outlet code assigned to that owner.'], ['Duplicate emails or phone numbers must be resolved before any records are committed.']]);
  return workbook.xlsx.writeBuffer();
}
async function checkZip(buffer) {
  await new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
    if (error) return reject(new Error('Choose a valid .xlsx workbook.'));
    let entries = 0; let size = 0;
    zip.on('error', () => reject(new Error('Unable to read this workbook.')));
    zip.on('entry', (entry) => {
      size += entry.uncompressedSize;
      if (++entries > 1000 || size > 5 * 1024 * 1024 || (entry.generalPurposeBitFlag & 1)) { zip.close(); reject(new Error('The workbook is encrypted or exceeds the 5 MB expanded limit.')); return; }
      if (entry.fileName.endsWith('/')) { zip.readEntry(); return; }
      zip.openReadStream(entry, (failure, stream) => {
        if (failure) { zip.close(); reject(new Error('Unable to read this workbook.')); return; }
        let expanded = 0;
        stream.on('data', (chunk) => { expanded += chunk.length; if (expanded > 5 * 1024 * 1024) { stream.destroy(); zip.close(); reject(new Error('A workbook entry exceeds the expanded size limit.')); } });
        stream.on('error', () => { zip.close(); reject(new Error('Invalid workbook entry size or contents.')); });
        stream.on('end', () => zip.readEntry());
      });
    });
    zip.on('end', resolve); zip.readEntry();
  }));
}
export async function validateImport(entity, rows, session = null) {
  if (!IMPORT_COLUMNS[entity]) fail('Choose owners or users.');
  const owners = await Partner.find({ role: { $ne: 'superadmin' } }).select('vendorCode email phone branches status').session(session).lean();
  const contacts = entity === 'users' ? await Member.find({ $or: [{ email: { $in: rows.map((row) => String(row.values.email || '').toLowerCase()) } }, { phoneDigits: { $in: rows.map((row) => String(row.values.phone || '').replace(/\D/g, '')) } }] }).select('email phoneDigits').session(session).lean() : owners;
  const outlets = entity === 'users' ? await Branch.find({ code: { $in: rows.map((row) => row.values.outlet_code) } }).session(session).lean() : [];
  const seenEmails = new Set(); const seenPhones = new Set();
  return rows.map((row) => {
    const errors = []; let values;
    try {
      values = { name: text(row.values.name, 'name', 120, true), email: email(row.values.email), phone: phone(row.values.phone).replace(/\D/g, '') };
      if (seenEmails.has(values.email) || contacts.some((entry) => entry.email?.toLowerCase() === values.email)) errors.push('Duplicate email.');
      if (seenPhones.has(values.phone) || contacts.some((entry) => (entry.phoneDigits || entry.phone || '').replace(/\D/g, '') === values.phone)) errors.push('Duplicate phone.');
      seenEmails.add(values.email); seenPhones.add(values.phone);
      if (entity === 'owners') values.remark = text(row.values.remark, 'remark', 2000);
      else {
        values.surname = text(row.values.surname, 'surname', 120);
        values.owner_code = text(row.values.owner_code, 'owner code', 100, true); values.outlet_code = text(row.values.outlet_code, 'outlet code', 100, true);
        const owner = owners.find((entry) => entry.vendorCode === values.owner_code && !['denied', 'blocked', 'deleted'].includes(entry.status));
        const outlet = outlets.find((entry) => entry.code === values.outlet_code);
        if (!owner || !outlet || !owner.branches.some((id) => String(id) === String(outlet._id))) errors.push('Owner and assigned outlet codes do not match.');
        else { values.partner = String(owner._id); values.branch = String(outlet._id); }
      }
    } catch (error) { errors.push(error.message); }
    return { row: row.row, values: values || row.values, errors: [...(row.errors || []).filter((entry) => entry === 'Formula or structured cell values are not allowed.'), ...errors] };
  });
}
export async function previewImport(req) {
  const { entity, base64 } = req.body;
  if (!IMPORT_COLUMNS[entity] || typeof base64 !== 'string' || base64.length > 1400000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) fail('Choose an owners or users .xlsx workbook up to 1 MB.');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > 1024 * 1024) fail('The workbook must be no larger than 1 MB.');
  await checkZip(buffer);
  const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 101) fail('Add between 1 and 100 records to the first worksheet.');
  const keys = IMPORT_COLUMNS[entity];
  if (keys.some((key, index) => sheet.getRow(1).getCell(index + 1).value !== key)) fail('The header columns do not match the downloadable template.');
  const rows = [];
  for (let number = 2; number <= sheet.rowCount; number++) {
    const row = sheet.getRow(number); if (!row.hasValues) continue;
    const errors = []; const values = {};
    keys.forEach((key, index) => {
      const value = row.getCell(index + 1).value;
      if (value && typeof value === 'object') { errors.push('Formula or structured cell values are not allowed.'); values[key] = ''; }
      else values[key] = value == null ? '' : String(value);
    });
    rows.push({ row: number, values, errors });
  }
  if (!rows.length) fail('The workbook contains no records.');
  const validated = await validateImport(entity, rows);
  return ImportBatch.create({ createdBy: req.actor._id, entity, rows: validated, expiresAt: new Date(Date.now() + 3600000) });
}
export async function commitImport(req, id) {
  return mongoose.connection.transaction(async (session) => {
    const batch = await ImportBatch.findOne({ _id: id, createdBy: req.actor._id, expiresAt: { $gt: new Date() } }).session(session);
    if (!batch) fail('Import preview expired or not found. Upload the workbook again.', 404);
    if (batch.status === 'committed') return { ...batch.result, repeated: true };
    if (batch.rows.some((row) => row.errors.length)) fail('Resolve all row errors before importing.');
    const rows = await validateImport(batch.entity, batch.rows.map((row) => ({ row: row.row, values: row.values, errors: [] })), session);
    if (rows.some((row) => row.errors.length)) fail('The data changed after preview. Upload again to review duplicate or ownership errors.', 409);
    const created = []; const credentials = [];
    for (const row of rows) {
      const v = row.values;
      if (batch.entity === 'owners') {
        const password = randomUUID();
        const [owner] = await Partner.create([{ name: v.name, email: v.email, phone: v.phone, remark: v.remark, vendorCode: `OWN-${randomUUID().slice(0, 8).toUpperCase()}`, password, role: 'partner', status: 'pending', branches: [] }], { session });
        created.push({ id: String(owner._id), name: owner.name, code: owner.vendorCode }); credentials.push({ name: owner.name, email: owner.email, loginCode: owner.vendorCode, password });
      } else {
        const [user] = await Member.create([{ partner: v.partner, branch: v.branch, name: v.name, surname: v.surname, email: v.email, phoneNumber: v.phone, phoneDigits: v.phone, whatsappNumber: v.phone }], { session });
        created.push({ id: String(user._id), name: user.name, code: user.memberCode });
      }
    }
    batch.status = 'committed'; batch.result = { entity: batch.entity, count: created.length, created }; await batch.save({ session });
    return { ...batch.result, credentials };
  });
}
