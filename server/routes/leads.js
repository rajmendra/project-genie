import { Router } from 'express';
import Lead from '../models/Lead.js';
import Admission from '../models/Admission.js';
import Invoice from '../models/Invoice.js';
import Message from '../models/Message.js';
import Wallet from '../models/Wallet.js';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { applyLedgerEntry } from '../services/walletLedger.js';
import protect from '../middleware/auth.js';
import { registerMember } from '../services/memberships.js';
import { availablePackages } from '../services/packageCatalog.js';
import { branchScope, assignedBranch } from '../services/branchScope.js';

const router = Router();

const SMS_CHARGE = Number(process.env.SMS_CHARGE || 1);
const WHATSAPP_CHARGE = Number(process.env.WHATSAPP_CHARGE || 2);
const CLOSED_STAGES = ['Not Interested', 'Closed and lost', 'Wrong number', 'Joined Another Gym'];
const ENROLLED_STAGES = ['Enrolled', 'Enrolled and proceeded'];
const BUSINESS_TIME_ZONE = process.env.BUSINESS_TIME_ZONE || 'Asia/Dubai';

const getFollowUpDayContext = (date = new Date()) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: BUSINESS_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date).filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, value]),
  );
  const todayStart = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
  return {
    todayStart,
    tomorrowStart: new Date(todayStart.getTime() + 24 * 60 * 60 * 1000),
    currentTime: `${parts.hour}:${parts.minute}`,
  };
};

const greetingTemplate = ({ leadName, gymName }) => (
  `Hello ${leadName}, thank you for your interest in ${gymName}. We have received your enquiry and our team will contact you shortly with the details.\n\nPowered by The Genie Fit App\n— Connecting your journey to the world’s finest fitness gyms, trainers, and wellness services.\n\nAvailable now on the Play Store & App Store`
);

const getFollowUpFilter = (bucket) => {
  const { todayStart, tomorrowStart, currentTime } = getFollowUpDayContext();

  if (bucket === 'today') return { status: 'active', followUpDate: { $gte: todayStart, $lt: tomorrowStart } };
  if (bucket === 'upcoming') return { status: 'active', followUpDate: { $gte: tomorrowStart } };
  if (bucket === 'overdue') {
    return {
      status: 'active',
      $or: [
        { followUpDate: { $lt: todayStart } },
        { followUpDate: { $gte: todayStart, $lt: tomorrowStart }, followUpTime: { $lt: currentTime } },
      ],
    };
  }
  if (bucket === 'closed') return { status: 'closed' };
  if (bucket === 'enrolled') return { status: 'enrolled' };
  return {};
};

async function debitGreetingWallet({ partner, branch, channels, leadName, gymName, phoneNumber, whatsappNumber }) {
  const charges = channels.map((channel) => ({
    channel,
    amount: channel === 'sms' ? SMS_CHARGE : WHATSAPP_CHARGE,
  }));
  const totalCharge = charges.reduce((sum, item) => sum + item.amount, 0);
  const message = greetingTemplate({ leadName, gymName });
  const reference = randomUUID();
  return mongoose.connection.transaction(async (session) => {
    const wallet = await Wallet.findOne({ partner, branch }).session(session);
    if (!wallet || wallet.balance < totalCharge) throw Object.assign(new Error(`Insufficient wallet balance. Required ₹${totalCharge}, available ₹${wallet?.balance || 0}.`), { statusCode: 400 });
    const greetings = [];
    for (const charge of charges) {
      if (charge.amount > 0) await applyLedgerEntry({ partner, branch, type: 'debit', amount: charge.amount,
        category: 'Paid Activity Deduction', actorName: gymName, operationKey: `${reference}-${charge.channel}`, session,
        description: `${charge.channel.toUpperCase()} greeting for ${leadName}`,
      });
      await Message.create([{ partner, branch, to: charge.channel === 'sms' ? phoneNumber : whatsappNumber,
        subject: 'Lead greeting', body: message, type: charge.channel, status: 'sent',
      }], { session });
      greetings.push({ ...charge, status: 'sent', message });
    }
    return greetings;
  });
}

router.get('/', protect, async (req, res) => {
  try {
    const { branch, bucket, stage, search } = req.query;
    const filter = { partner: req.partner._id, ...getFollowUpFilter(bucket) };
    filter.branch = branchScope(req, branch);
    if (stage) filter.stage = stage;
    if (search) {
      filter.$or = [
        { leadName: new RegExp(search, 'i') },
        { phoneNumber: new RegExp(search, 'i') },
        { whatsappNumber: new RegExp(search, 'i') },
      ];
    }
    const leads = await Lead.find(filter).populate('branch').sort({ followUpDate: 1, followUpTime: 1, createdAt: -1 });
    res.json(leads);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/stats', protect, async (req, res) => {
  try {
    const { branch } = req.query;
    const base = { partner: req.partner._id };
    base.branch = branchScope(req, branch);
    const today = { ...base, ...getFollowUpFilter('today') };
    const upcoming = { ...base, ...getFollowUpFilter('upcoming') };
    const { todayStart: followUpTodayStart, tomorrowStart: followUpTomorrowStart, currentTime } = getFollowUpDayContext();
    const todayOverdue = {
      ...base,
      status: 'active',
      followUpDate: { $gte: followUpTodayStart, $lt: followUpTomorrowStart },
      followUpTime: { $lt: currentTime },
    };
    const [totalLeads, todayFollowUps, upcomingFollowUps, overdueFollowUps, enrollments, disqualified, invoices] = await Promise.all([
      Lead.countDocuments(base),
      Lead.countDocuments(today),
      Lead.countDocuments(upcoming),
      Lead.countDocuments(todayOverdue),
      Lead.countDocuments({ ...base, status: 'enrolled' }),
      Lead.countDocuments({ ...base, stage: 'Disqualified' }),
      Invoice.find(base),
    ]);
    const collectionDate = new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
    const currentDay = collectionDate.format(new Date());
    const todayCollection = invoices
      .filter((item) => collectionDate.format(item.invoiceDate) === currentDay)
      .reduce((sum, item) => sum + item.amountPaid, 0);
    const monthlyCollection = invoices
      .filter((item) => collectionDate.format(item.invoiceDate).slice(0, 7) === currentDay.slice(0, 7))
      .reduce((sum, item) => sum + item.amountPaid, 0);
    res.json({
      totalLeads,
      todayFollowUps,
      upcomingFollowUps,
      overdueFollowUps,
      enrollments,
      disqualified,
      todayCollection,
      monthlyCollection,
      conversionRate: totalLeads ? Math.round((enrollments / totalLeads) * 100) : 0,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.get('/packages', protect, availablePackages);
router.get('/:id', protect, async (req, res) => {
  try {
    const lead = await Lead.findOne({ _id: req.params.id, partner: req.partner._id }).populate('branch');
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    const admission = await Admission.findOne({ lead: lead._id, partner: req.partner._id });
    const invoice = admission ? await Invoice.findOne({ admission: admission._id, partner: req.partner._id }) : null;
    res.json({ lead, admission, invoice });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

router.post('/', protect, async (req, res) => {
  try {
    const { greetingMode, ...payload } = req.body;
    assignedBranch(req, payload.branch);
    if (!payload.initialInterest) delete payload.initialInterest;
    const duplicate = await Lead.findOne({
      partner: req.partner._id,
      branch: payload.branch,
      phoneNumber: payload.phoneNumber,
      status: { $ne: 'closed' },
    });
    if (duplicate) return res.status(409).json({ message: 'An active lead already exists with this phone number.' });

    const channels = greetingMode === 'both' ? ['sms', 'whatsapp'] : greetingMode ? [greetingMode] : [];
    const greetings = channels.length
      ? await debitGreetingWallet({
          partner: req.partner._id,
          branch: payload.branch,
          channels,
          leadName: payload.leadName,
          gymName: req.partner.name,
          phoneNumber: payload.phoneNumber,
          whatsappNumber: payload.whatsappNumber,
        })
      : [];

    const lead = await Lead.create({
      ...payload,
      partner: req.partner._id,
      stage: 'New Lead',
      status: 'active',
      lastRemark: payload.remark,
      greetings,
    });
    res.status(201).json(lead);
  } catch (error) {
    res.status(error.statusCode || 400).json({ message: error.message });
  }
});

router.patch('/:id/follow-up', protect, async (req, res) => {
  try {
    const { stage, remark, comment, nextFollowUpDate, nextFollowUpTime } = req.body;
    const lead = await Lead.findOne({ _id: req.params.id, partner: req.partner._id });
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    lead.stage = stage;
    lead.lastRemark = remark;
    lead.followUps.push({ stage, remark, comment, nextFollowUpDate, nextFollowUpTime, createdBy: req.partner.name });

    if (ENROLLED_STAGES.includes(stage)) {
      lead.status = 'enrolled';
    } else if (CLOSED_STAGES.includes(stage)) {
      lead.status = 'closed';
    } else {
      lead.status = 'active';
      if (nextFollowUpDate && nextFollowUpTime) {
        lead.followUpDate = nextFollowUpDate;
        lead.followUpTime = nextFollowUpTime;
      }
    }

    await lead.save();
    res.json(lead);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

router.post('/:id/admission', protect, async (req, res) => {
  try {
    const lead = await Lead.findOne({ _id: req.params.id, partner: req.partner._id });
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    const branch = req.partner.branches.find((item) => String(item._id) === String(lead.branch));
    if (!branch) return res.status(403).json({ message: 'Branch not accessible.' });
    res.status(201).json(await registerMember({
      payload: { ...req.body, name: req.body.memberName || lead.leadName, phoneNumber: req.body.phoneNumber || lead.phoneNumber, whatsappNumber: lead.whatsappNumber, email: lead.email },
      partner: req.partner, branch, lead, legacy: true,
    }));
  } catch (error) {
    res.status(error.code === 11000 ? 409 : error.status || 400).json({ message: error.code === 11000 ? 'This member is already registered.' : error.message });
  }
});

export default router;
