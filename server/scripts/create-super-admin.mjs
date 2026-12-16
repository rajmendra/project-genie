import { randomBytes, randomUUID } from 'node:crypto';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Partner from '../models/Partner.js';

const production = process.argv.includes('--production');
dotenv.config({ path: fileURLToPath(new URL(production ? '../../.vercel/.env.production.local' : '../.env', import.meta.url)), quiet: true });
const output = fileURLToPath(new URL('../../artifacts/genie-super-admin-access.txt', import.meta.url));
try { await access(output); throw new Error('The credential file already exists. Refusing to create another administrator.'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
let account;
try {
  await mongoose.connect(process.env.MONGO_URI);
  const vendorCode = `GENIE-ADMIN-${randomUUID().slice(0, 8).toUpperCase()}`;
  const password = randomBytes(24).toString('base64url');
  account = await Partner.create({ vendorCode, password, name: 'Genie Super Admin', role: 'superadmin', branches: [] });
  await mkdir(fileURLToPath(new URL('../../artifacts/', import.meta.url)), { recursive: true });
  try {
    await writeFile(output, [
      'Genie Fit - Super Admin Access',
      `Environment: ${production ? 'Production' : 'Local'}`,
      'Login: https://project-genie-kappa.vercel.app/login',
      'Review queue: https://project-genie-kappa.vercel.app/admin/gym-requests',
      `Vendor code: ${vendorCode}`,
      `Password: ${password}`,
      '', 'Change the generated password after first sign-in using the key icon.',
      'Keep this file private. It is excluded from source control and deployment.',
    ].join('\n') + '\n', { mode: 0o600, flag: 'wx' });
  } catch (error) { await Partner.deleteOne({ _id: account._id, vendorCode }); throw error; }
  console.log(JSON.stringify({ created: true, vendorCode, credentialFile: output }));
} finally { await mongoose.disconnect(); }
