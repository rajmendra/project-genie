import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Branch from './models/Branch.js';
import Partner from './models/Partner.js';
import Wallet from './models/Wallet.js';
import WalletTransaction from './models/WalletTransaction.js';
import Message from './models/Message.js';
import Lead from './models/Lead.js';
import Admission from './models/Admission.js';
import Invoice from './models/Invoice.js';

dotenv.config();

const seed = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB');

  await Branch.deleteMany({});
  await Partner.deleteMany({});
  await Wallet.deleteMany({});
  await WalletTransaction.deleteMany({});
  await Message.deleteMany({});
  await Lead.deleteMany({});
  await Admission.deleteMany({});
  await Invoice.deleteMany({});

  const branches = await Branch.insertMany([
    { code: 'BR001', name: 'Downtown Fitness Hub' },
    { code: 'BR002', name: 'Uptown Wellness Center' },
    { code: 'BR003', name: 'Eastside Gym' },
  ]);
  console.log('Branches seeded');

  const partner = await Partner.create({
    vendorCode: 'GF001',
    password: 'password123',
    name: 'Rajesh Kumar',
    branches: branches.map((b) => b._id),
  });
  console.log('Partner seeded:', partner.vendorCode);

  for (const branch of branches) {
    await Wallet.create({
      partner: partner._id,
      branch: branch._id,
      balance: Math.floor(Math.random() * 50000) + 10000,
    });
  }
  console.log('Wallets seeded');

  const [mainBranch] = branches;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  await Lead.insertMany([
    {
      partner: partner._id,
      branch: mainBranch._id,
      leadName: 'Amit Sharma',
      phoneNumber: '9876543210',
      whatsappNumber: '9876543210',
      email: 'amit@example.com',
      source: 'Instagram',
      remark: 'Interested in annual membership',
      followUpDate: new Date(),
      followUpTime: '18:00',
      stage: 'New Lead',
      status: 'active',
      lastRemark: 'Interested in annual membership',
    },
    {
      partner: partner._id,
      branch: mainBranch._id,
      leadName: 'Priya Mehta',
      phoneNumber: '9876543211',
      whatsappNumber: '9876543211',
      source: 'Walk-in',
      remark: 'Asked for PT package',
      followUpDate: tomorrow,
      followUpTime: '11:30',
      stage: 'Prospect - Follow-up Required',
      status: 'active',
      lastRemark: 'Asked for PT package',
    },
  ]);
  console.log('CRM leads seeded');

  console.log('\nLogin credentials:');
  console.log('Vendor Code: GF001');
  console.log('Password: password123');

  await mongoose.disconnect();
  process.exit(0);
};

seed().catch((err) => { console.error(err); process.exit(1); });
