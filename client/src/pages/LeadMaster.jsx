import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBranch } from '../context/BranchContext';
import { useAuth } from '../context/AuthContext';
import api from '../api/axios';
import { addMonths as membershipEndDate } from '../utils/membership';
import { RecordGym, FilterBar, matchesFilter } from '../components/WorkspaceUI';
import {
  HiOutlinePhone,
  HiOutlineChatAlt2,
  HiOutlineClipboardCheck,
  HiOutlineUserAdd,
  HiOutlineDocumentText,
  HiOutlineSearch,
  HiOutlineDownload,
  HiOutlineArrowRight,
} from 'react-icons/hi';

const STAGES = [
  'New Lead',
  'Follow-Up',
  'Interested',
  'Not Interested',
  'Enrolled',
  'Closed and lost',
  'Call Back Later',
  'Ringing but No Answer',
  'Call Busy',
  'Switched Off',
  'Wrong number',
  'Joined Another Gym',
  'Enrolled and proceeded',
  'Need time to think',
  'Budget Issue',
];

const BUCKETS = [
  { key: 'today', label: "Today's Follow-up" },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'enrolled', label: 'Enrolled' },
  { key: 'closed', label: 'Closed' },
];

const needsNextFollowUp = new Set([
  'Follow-Up',
  'Interested',
  'Call Back Later',
  'Ringing but No Answer',
  'Call Busy',
  'Switched Off',
  'Need time to think',
  'Budget Issue',
]);

const INITIAL_INTEREST_OPTIONS = [
  { value: 'Potential', label: 'Potential – Lead has shown interest and may become a customer.' },
  { value: 'Interested', label: 'Interested – Positive interest shown and actively discussing requirements.' },
  { value: 'Hot', label: 'Hot – High probability of closing soon.' },
  { value: 'Not Interested', label: 'Not Interested – No current interest, just inquired.' },
];

const MESSAGE_SIGNATURE = 'Powered by The Genie Fit App\n— Connecting your journey to the world’s finest fitness gyms, trainers, and wellness services.\n\nAvailable now on the Play Store & App Store';

const MESSAGE_TEMPLATES = [
  {
    key: 'new-lead',
    label: 'New Lead',
    body: 'Hello {ClientName}, thank you for your interest in {GymName}. We have received your enquiry and our team will contact you shortly with the details.',
  },
  {
    key: 'no-response-follow-up',
    label: 'No Response Follow-Up',
    body: 'Hello {ClientName}, we tried reaching you regarding your enquiry at {GymName}. Please let us know a convenient time to connect, or reply to this message.',
  },
  {
    key: 'follow-up-response',
    label: 'Follow-Up (with response)',
    body: 'Hello {ClientName}, thank you for your response. As discussed, we are here to assist you with all details regarding membership and facilities at {GymName}. Please feel free to reach out for any clarification.',
  },
  {
    key: 'membership-offer',
    label: 'Membership Offer',
    body: 'Hello {ClientName}, we have a special membership option currently available at {GymName}. Kindly let us know if you would like us to share the details or schedule a visit.',
  },
  {
    key: 'free-trial-invitation',
    label: 'Free Trial Invitation',
    body: 'Hello {ClientName}, we would like to invite you for a complimentary trial session at {GymName}. Please confirm your preferred date and time so we can schedule it for you.',
  },
  {
    key: 'interested',
    label: 'Interested',
    body: 'Hello {ClientName}, thank you for your interest in {GymName}. We will guide you through the next steps and help you choose the best suitable membership option.',
  },
  {
    key: 'not-interested',
    label: 'Not Interested',
    body: 'Hello {ClientName}, thank you for your time and consideration. We respect your decision and remain available should you need fitness services in the future at {GymName}.',
  },
  {
    key: 'welcome-after-joining',
    label: 'Welcome After Joining',
    body: '🎉 Welcome {ClientName} to {GymName}. We are glad to have you with us and look forward to supporting you in achieving your fitness goals.',
  },
];

// Keep the data filter identical to the Action menu. "All Leads" is rendered
// separately above these options.
const FOLLOW_UP_FILTERS = STAGES;

const LEGACY_STAGE_MAP = {
  Contacted: 'Follow-Up',
  'Prospect - Follow-up Required': 'Follow-Up',
  'Did Not Pick': 'Ringing but No Answer',
  'Switched Off / Out of Network': 'Switched Off',
  Disqualified: 'Closed and lost',
  'Admission Discussion': 'Interested',
  'Successful Enrolled': 'Enrolled and proceeded',
};

const currentStage = (stage) => LEGACY_STAGE_MAP[stage] || stage || 'New Lead';

const buildMessage = ({ templateKey = 'new-lead', clientName = '{ClientName}', gymName = '{GymName}' } = {}) => {
  const template = MESSAGE_TEMPLATES.find((item) => item.key === templateKey) || MESSAGE_TEMPLATES[0];
  return `${template.body.replaceAll('{ClientName}', clientName).replaceAll('{GymName}', gymName)}\n\n${MESSAGE_SIGNATURE}`;
};

const localDateValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const today = () => localDateValue(new Date());
const addDays = (days) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return localDateValue(date);
};

function Badge({ children, tone = 'gray' }) {
  const tones = {
    gray: 'bg-gray-100 text-gray-600',
    red: 'bg-red-50 text-red-600',
    green: 'bg-green-50 text-green-600',
    orange: 'bg-orange-50 text-orange-600',
    blue: 'bg-blue-50 text-blue-600',
  };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export default function LeadMaster() {
  const { partner } = useAuth();
  const { selectedBranch } = useBranch();
  const [activeTab, setActiveTab] = useState('add');
  const [bucket, setBucket] = useState('today');
  const [leads, setLeads] = useState([]);
  const [stats, setStats] = useState(null);
  const [selectedLead, setSelectedLead] = useState(null);
  const [historyLead, setHistoryLead] = useState(null);
  const [admissionLead, setAdmissionLead] = useState(null);
  const [manageFilters, setManageFilters] = useState({});

  const fetchLeads = useCallback(() => {
    if (!selectedBranch) return;
    const params = { branch: selectedBranch._id };
    if (activeTab === 'manage') params.bucket = bucket;
    api.get('/leads', { params })
      .then(({ data }) => setLeads(data))
      .catch(() => setLeads([]));
  }, [selectedBranch, activeTab, bucket]);

  const fetchStats = useCallback(() => {
    if (!selectedBranch) return;
    api.get('/leads/stats', { params: { branch: selectedBranch._id } })
      .then(({ data }) => setStats(data))
      .catch(() => setStats(null));
  }, [selectedBranch]);

  useEffect(() => {
    fetchLeads();
    fetchStats();
  }, [fetchLeads, fetchStats]);

  const tabs = [
    { key: 'add', label: 'Add Lead' },
    { key: 'manage', label: 'Manage Lead' },
    { key: 'data', label: 'Leads Data & More' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">My Lead Master</h1>
          <p className="text-sm text-gray-500 mt-1">{selectedBranch?.name || 'Select a branch'} lead CRM</p>
        </div>
        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
            <Metric label="T. Leads Counts" value={stats.totalLeads} />
            <Metric label="Today’s Followup" value={stats.todayFollowUps} />
            <Metric label="Today’s Overdue" value={stats.overdueFollowUps} tone="red" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 bg-gray-100 rounded-lg p-1 max-w-2xl sm:flex-row">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition ${
              activeTab === tab.key ? 'bg-white text-orange-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'add' && (
        <RecordGym>{(branch) => <AddLeadForm
          branchId={branch._id}
          onSuccess={() => {
            setActiveTab('manage');
            fetchLeads();
            fetchStats();
          }}
        />}</RecordGym>
      )}

      {activeTab === 'manage' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {BUCKETS.map((item) => (
              <button
                key={item.key}
                onClick={() => setBucket(item.key)}
                className={`px-3 py-2 rounded-lg text-sm font-medium transition ${
                  bucket === item.key ? 'bg-orange-500 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:border-orange-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <FilterBar value={manageFilters} onChange={setManageFilters} dates placeholder="Search leads" fields={[{ key: 'stage', label: 'All stages', options: STAGES }]} />
          <LeadTable leads={leads.filter((lead) => matchesFilter(lead, manageFilters, [lead.leadName, lead.phoneNumber, lead.whatsappNumber, lead.email], lead.followUpDate) && (!manageFilters.stage || lead.stage === manageFilters.stage))} bucket={bucket} onAction={setSelectedLead} onHistory={setHistoryLead} onAdmission={setAdmissionLead} />
        </div>
      )}

      {activeTab === 'data' && (
        <LeadsDataMore
          leads={leads}
          partner={partner}
          gymName={selectedBranch?.name || partner?.name || '{GymName}'}
          branchId={selectedBranch?._id}
        />
      )}

      {selectedLead && (
        <FollowUpModal
          lead={selectedLead}
          createdBy={partner?.vendorCode || partner?.name || '--'}
          onClose={() => setSelectedLead(null)}
          onSuccess={(lead) => {
            setSelectedLead(null);
            if (['Enrolled', 'Enrolled and proceeded'].includes(lead.stage)) setAdmissionLead(lead);
            fetchLeads();
            fetchStats();
          }}
        />
      )}

      {historyLead && (
        <HistoryModal
          lead={historyLead}
          createdBy={partner?.vendorCode || partner?.name || '--'}
          onClose={() => setHistoryLead(null)}
        />
      )}

      {admissionLead && (
        <AdmissionModal
          lead={admissionLead}
          onClose={() => setAdmissionLead(null)}
          onSuccess={() => {
            fetchLeads();
            fetchStats();
          }}
        />
      )}
    </div>
  );
}

function Metric({ label, value, tone = 'gray' }) {
  const color = tone === 'red' ? 'text-red-600' : tone === 'green' ? 'text-green-600' : 'text-gray-900';
  return (
    <div className="bg-white border border-gray-100 rounded-lg px-3 py-2 min-w-24">
      <p className="text-[11px] text-gray-500">{label}</p>
      <p className={`text-base font-bold ${color}`}>{value}</p>
    </div>
  );
}

function AddLeadForm({ branchId, onSuccess }) {
  const [sameWhatsapp, setSameWhatsapp] = useState(true);
  const [showGreetingPreview, setShowGreetingPreview] = useState(false);
  const [form, setForm] = useState({
    leadName: '',
    phoneNumber: '',
    whatsappNumber: '',
    email: '',
    followUpDate: today(),
    followUpTime: '10:00',
    source: '',
    remark: '',
    initialInterest: '',
    greetingMode: '',
  });
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const updateForm = (patch) => {
    setForm((prev) => {
      const next = { ...prev, ...patch };
      if (sameWhatsapp && patch.phoneNumber !== undefined) next.whatsappNumber = patch.phoneNumber;
      return next;
    });
  };

  const handleSameWhatsapp = (checked) => {
    setSameWhatsapp(checked);
    if (checked) setForm((prev) => ({ ...prev, whatsappNumber: prev.phoneNumber }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMsg({ type: '', text: '' });
    try {
      await api.post('/leads', { ...form, branch: branchId });
      setMsg({ type: 'success', text: 'Lead added successfully' });
      setForm({
        leadName: '',
        phoneNumber: '',
        whatsappNumber: '',
        email: '',
        followUpDate: today(),
        followUpTime: '10:00',
        source: '',
        remark: '',
        initialInterest: '',
        greetingMode: '',
      });
      onSuccess();
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.message || 'Failed to add lead' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 max-w-4xl">
      {msg.text && (
        <div className={`text-sm px-4 py-3 rounded-lg mb-4 ${msg.type === 'success' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-600'}`}>
          {msg.text}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Lead Name">
            <input value={form.leadName} onChange={(e) => updateForm({ leadName: e.target.value })} required className={inputClass} />
          </Field>
          <Field label="Email ID (optional field)">
            <input type="email" value={form.email} onChange={(e) => updateForm({ email: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Phone Number">
            <input value={form.phoneNumber} onChange={(e) => updateForm({ phoneNumber: e.target.value })} required className={inputClass} />
          </Field>
          <Field label="WhatsApp Number">
            <input value={form.whatsappNumber} onChange={(e) => updateForm({ whatsappNumber: e.target.value })} required disabled={sameWhatsapp} className={`${inputClass} disabled:bg-gray-50`} />
            <label className="flex items-center gap-2 mt-2 text-xs text-gray-500">
              <input type="checkbox" checked={sameWhatsapp} onChange={(e) => handleSameWhatsapp(e.target.checked)} className="rounded border-gray-300 text-orange-500 focus:ring-orange-500" />
              Same as Phone Number
            </label>
          </Field>
          <Field label="Follow-up Date">
            <input type="date" value={form.followUpDate} onChange={(e) => updateForm({ followUpDate: e.target.value })} required className={inputClass} />
          </Field>
          <Field label="Follow-up Time">
            <input type="time" value={form.followUpTime} onChange={(e) => updateForm({ followUpTime: e.target.value })} required className={inputClass} />
          </Field>
          <Field label="Lead Source">
            <input value={form.source} onChange={(e) => updateForm({ source: e.target.value })} placeholder="Walk-in, Instagram, Referral" className={inputClass} />
          </Field>
          <Field label="Greeting Message">
            <select value={form.greetingMode} onChange={(e) => updateForm({ greetingMode: e.target.value })} className={inputClass}>
              <option value="">Do not send</option>
              <option value="sms">Send via SMS</option>
              <option value="whatsapp">Send via WhatsApp</option>
              <option value="both">Send via Both</option>
            </select>
            <p className="mt-2 text-xs text-gray-500">
              <button type="button" onClick={() => setShowGreetingPreview(true)} className="underline text-orange-600 hover:text-orange-700">
                Click Here
              </button>{' '}
              to preview greeting message
            </p>
          </Field>
        </div>
        <Field label="Remark (if any)">
          <textarea value={form.remark} onChange={(e) => updateForm({ remark: e.target.value })} rows={3} className={`${inputClass} resize-none`} />
        </Field>
        <Field label="Initial Interest">
          <select value={form.initialInterest} onChange={(e) => updateForm({ initialInterest: e.target.value })} className={inputClass}>
            <option value="">Select initial interest</option>
            {INITIAL_INTEREST_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </Field>
        <button type="submit" disabled={loading || !branchId} className="inline-flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-medium px-5 py-2.5 rounded-lg transition disabled:opacity-50">
          <HiOutlineUserAdd className="w-5 h-5" />
          {loading ? 'Saving...' : form.greetingMode ? 'Add Lead With Greeting' : 'Add Lead'}
        </button>
      </form>
      {showGreetingPreview && (
        <Modal title="Greeting Message Preview" onClose={() => setShowGreetingPreview(false)}>
          <p className="whitespace-pre-line text-sm leading-6 text-gray-700">
            {buildMessage({
              clientName: form.leadName || '{ClientName}',
              gymName: '{GymName}',
            })}
          </p>
        </Modal>
      )}
    </div>
  );
}

function LeadTable({ leads, bucket, onAction, onHistory, onAdmission }) {
  if (leads.length === 0) {
    return <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-8 text-center text-sm text-gray-400">No leads found</div>;
  }

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 text-left text-gray-500">
              <th className="px-4 py-3 font-medium">History</th>
              <th className="px-4 py-3 font-medium">Followup Date</th>
              <th className="px-4 py-3 font-medium">Followup Time</th>
              <th className="px-4 py-3 font-medium">Lead Name</th>
              <th className="px-4 py-3 font-medium">Lead Number</th>
              <th className="px-4 py-3 font-medium">Lead Whatspp Number</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {leads.map((lead) => (
              <tr key={lead._id} className={bucket === 'overdue' ? 'bg-red-50/40' : ''}>
                <td className="px-4 py-3">
                  <button onClick={() => onHistory(lead)} className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-600 hover:bg-orange-100" aria-label={`View history for ${lead.leadName}`}>
                    <HiOutlineDocumentText className="h-4 w-4" />
                  </button>
                </td>
                <td className="px-4 py-3">
                  {new Date(lead.followUpDate).toLocaleDateString()}
                  {bucket === 'overdue' && <p className="text-xs text-red-500">{overdueText(lead)}</p>}
                </td>
                <td className="px-4 py-3">{lead.followUpTime || '--'}</td>
                <td className="px-4 py-3">
                  <p className="font-medium text-gray-900">{lead.leadName}</p>
                  <p className="text-xs text-gray-400">{lead.source || 'No lead source'}</p>
                </td>
                <td className="px-4 py-3">
                  <a href={`tel:${lead.phoneNumber}`} className="inline-flex items-center gap-1 text-gray-700 hover:text-orange-600">
                    <HiOutlinePhone className="w-4 h-4" /> {lead.phoneNumber}
                  </a>
                </td>
                <td className="px-4 py-3">
                  <a href={`https://wa.me/${lead.whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-gray-500 hover:text-green-600">
                    <HiOutlineChatAlt2 className="w-4 h-4" /> {lead.whatsappNumber}
                  </a>
                </td>
                <td className="px-4 py-3 text-gray-500">{lead.email || '--'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <button onClick={() => onAction(lead)} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100" aria-label={`Action for ${lead.leadName}`}>
                      Action <HiOutlineArrowRight className="h-4 w-4" />
                    </button>
                    {lead.status === 'enrolled' && (
                      <button onClick={() => onAdmission(lead)} className="inline-flex items-center gap-1 rounded-lg bg-green-50 px-2.5 py-1.5 text-xs font-medium text-green-600 hover:bg-green-100" aria-label={`Admission for ${lead.leadName}`}>
                        Admission <HiOutlineArrowRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LeadsDataMore({ leads, partner, gymName, branchId }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [search, setSearch] = useState('');
  const [messageMode, setMessageMode] = useState('');
  const [messageType, setMessageType] = useState('');
  const [showTemplatePreview, setShowTemplatePreview] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [customMessage, setCustomMessage] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [sending, setSending] = useState(false);

  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesSearch = !query || [
        lead.leadName,
        lead.phoneNumber,
        lead.whatsappNumber,
        lead.email,
        lead.source,
        currentStage(lead.stage),
        lead.lastRemark,
      ].some((value) => String(value || '').toLowerCase().includes(query));
      const matchesStage = !filterStage || currentStage(lead.stage) === filterStage || lead.status === filterStage.toLowerCase();
      return matchesSearch && matchesStage;
    });
  }, [leads, search, filterStage]);

  const selectedLeads = useMemo(
    () => filteredLeads.filter((lead) => selectedIds.includes(lead._id)),
    [filteredLeads, selectedIds],
  );

  const allVisibleSelected = filteredLeads.length > 0 && filteredLeads.every((lead) => selectedIds.includes(lead._id));
  const selectedTemplate = MESSAGE_TEMPLATES.find((item) => item.key === messageType);
  const canSendTemplate = selectedLeads.length > 0 && messageMode && messageType && !customMode;
  const canSendCustom = selectedLeads.length > 0 && messageMode && customMode && customMessage.trim();

  const toggleAllVisible = (checked) => {
    setSelectedIds((prev) => {
      const visibleIds = filteredLeads.map((lead) => lead._id);
      if (checked) return Array.from(new Set([...prev, ...visibleIds]));
      return prev.filter((id) => !visibleIds.includes(id));
    });
  };

  const toggleLead = (id, checked) => {
    setSelectedIds((prev) => (checked ? Array.from(new Set([...prev, id])) : prev.filter((item) => item !== id)));
  };

  const getRecipient = (lead) => {
    if (messageMode === 'email') return lead.email;
    if (messageMode === 'whatsapp') return lead.whatsappNumber;
    return lead.phoneNumber;
  };

  const sendMessages = async (bodyBuilder, subject) => {
    setSending(true);
    setStatusMsg('');
    try {
      const messages = selectedLeads
        .map((lead) => ({
          branch: branchId,
          to: getRecipient(lead),
          subject,
          body: bodyBuilder(lead),
          type: messageMode,
        }))
        .filter((message) => message.to);
      if (!messages.length) {
        setStatusMsg('No valid recipient found for selected message mode.');
        return;
      }
      await Promise.all(messages.map((message) => api.post('/messages', message)));
      setStatusMsg(`${messages.length} message${messages.length === 1 ? '' : 's'} queued for selected leads.`);
    } catch (err) {
      setStatusMsg(err.response?.data?.message || 'Failed to send selected messages.');
    } finally {
      setSending(false);
    }
  };

  const handleTemplateSend = () => {
    if (!canSendTemplate) return;
    sendMessages(
      (lead) => buildMessage({ templateKey: messageType, clientName: lead.leadName, gymName }),
      selectedTemplate?.label || 'Lead message',
    );
  };

  const handleCustomSend = () => {
    if (!canSendCustom) return;
    sendMessages(() => customMessage.trim(), 'Custom lead message');
  };

  const exportCsv = () => {
    const headers = ['Lead Created Date & Time', 'Created By (ID)', 'Lead Source', 'Lead Name', 'Lead Contact No', 'Lead Whatsapp No', 'Lead Email', 'Current Followup Stage', 'Current Followup Remark'];
    const rows = filteredLeads.map((lead) => [
      formatDateTime(lead.createdAt),
      partner?.vendorCode || partner?.name || '',
      lead.source || '',
      lead.leadName || '',
      lead.phoneNumber || '',
      lead.whatsappNumber || '',
      lead.email || '',
      currentStage(lead.stage),
      lead.lastRemark || lead.remark || '',
    ]);
    const csv = [headers, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'leads-data.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <h2 className="text-base font-bold text-rose-600">Leads Database & More</h2>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_260px]">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_auto_320px] lg:items-start">
            <div className="space-y-2">
              <Field label="Message Mode">
                <select value={messageMode} onChange={(e) => setMessageMode(e.target.value)} className={inputClass}>
                  <option value="">Select mode</option>
                  <option value="sms">SMS</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="email">Email</option>
                </select>
              </Field>
              <Field label="Message Type">
                <select value={messageType} onChange={(e) => setMessageType(e.target.value)} disabled={customMode} className={inputClass}>
                  <option value="">Select template</option>
                  {MESSAGE_TEMPLATES.map((template) => (
                    <option key={template.key} value={template.key}>{template.label}</option>
                  ))}
                </select>
              </Field>
              <button
                type="button"
                disabled={!messageType || customMode}
                onClick={() => setShowTemplatePreview(true)}
                className="text-left text-sm font-medium text-blue-600 underline underline-offset-2 disabled:cursor-not-allowed disabled:text-gray-400"
              >
                Click here for preview
              </button>
              <button type="button" disabled={!canSendTemplate || sending} onClick={handleTemplateSend} className="w-full bg-yellow-300 px-4 py-2 text-sm font-semibold text-gray-900 disabled:cursor-not-allowed disabled:opacity-50">
                Send to Selected
              </button>
            </div>

            <div className="hidden pt-20 text-center text-sm font-semibold text-gray-500 lg:block">OR</div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
                <input type="checkbox" checked={customMode} onChange={(e) => setCustomMode(e.target.checked)} className="h-5 w-5 rounded border-gray-300 text-orange-500 focus:ring-orange-500" />
                Select to make custom Typing mode
              </label>
              <textarea value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} disabled={!customMode} placeholder="Type your message here" rows={4} className={`${inputClass} resize-none disabled:bg-gray-50 disabled:text-gray-400`} />
              <button type="button" disabled={!canSendCustom || sending} onClick={handleCustomSend} className="w-full bg-yellow-300 px-4 py-2 text-sm font-semibold text-gray-900 disabled:cursor-not-allowed disabled:opacity-50">
                Send to Selected
              </button>
            </div>
          </div>

          {statusMsg && <div className="rounded-lg bg-blue-50 px-4 py-3 text-sm text-blue-700">{statusMsg}</div>}

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative max-w-md flex-1">
              <HiOutlineSearch className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search here" className={`${inputClass} pl-10`} />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={exportCsv} className="inline-flex items-center gap-2 border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:border-green-300 hover:text-green-600">
                <HiOutlineDownload className="h-5 w-5" /> CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-gray-200 bg-white">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-gray-600">
                  <th className="px-3 py-3">
                    <input type="checkbox" checked={allVisibleSelected} onChange={(e) => toggleAllVisible(e.target.checked)} className="h-5 w-5 rounded border-red-400 text-red-500 focus:ring-red-500" />
                  </th>
                  <th className="px-3 py-3 font-medium">Lead Created Date & Time</th>
                  <th className="px-3 py-3 font-medium">Created By (ID)</th>
                  <th className="px-3 py-3 font-medium">Lead Source</th>
                  <th className="px-3 py-3 font-medium">Lead Name</th>
                  <th className="px-3 py-3 font-medium">Lead Contact No</th>
                  <th className="px-3 py-3 font-medium">Lead Whatsapp No</th>
                  <th className="px-3 py-3 font-medium">Lead Email</th>
                  <th className="px-3 py-3 font-medium">Current Followup Stage</th>
                  <th className="px-3 py-3 font-medium">Current Followup Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredLeads.map((lead) => (
                  <tr key={lead._id}>
                    <td className="px-3 py-3">
                      <input type="checkbox" checked={selectedIds.includes(lead._id)} onChange={(e) => toggleLead(lead._id, e.target.checked)} className="h-5 w-5 rounded border-blue-400 text-blue-500 focus:ring-blue-500" />
                    </td>
                    <td className="px-3 py-3">{formatDateTime(lead.createdAt)}</td>
                    <td className="px-3 py-3">{partner?.vendorCode || partner?.name || '--'}</td>
                    <td className="px-3 py-3">{lead.source || '--'}</td>
                    <td className="px-3 py-3 font-medium text-gray-900">{lead.leadName}</td>
                    <td className="px-3 py-3">{lead.phoneNumber}</td>
                    <td className="px-3 py-3">{lead.whatsappNumber}</td>
                    <td className="px-3 py-3">{lead.email || '--'}</td>
                    <td className="px-3 py-3"><Badge tone={lead.status === 'enrolled' ? 'green' : lead.status === 'closed' ? 'red' : 'orange'}>{currentStage(lead.stage)}</Badge></td>
                    <td className="px-3 py-3 max-w-56 truncate text-gray-500">{lead.lastRemark || lead.remark || '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredLeads.length === 0 && <div className="p-6 text-center text-sm text-gray-400">No leads found</div>}
          </div>
        </div>

        <div className="relative self-start">
          <button
            type="button"
            onClick={() => setShowFilters((open) => !open)}
            aria-expanded={showFilters}
            className="flex w-full items-center justify-between border border-gray-200 bg-white px-4 py-3 text-sm font-bold text-gray-900 hover:border-orange-300"
          >
            <span>{filterStage || 'Filter'}</span>
            <span className={`text-gray-400 transition-transform ${showFilters ? 'rotate-180' : ''}`}>⌄</span>
          </button>
          {showFilters && (
            <div className="absolute right-0 z-20 mt-1 max-h-[420px] w-full min-w-[260px] overflow-y-auto border border-gray-200 bg-white shadow-lg">
              <button type="button" onClick={() => { setFilterStage(''); setShowFilters(false); }} className={`block w-full border-b border-gray-100 px-4 py-3 text-left text-sm ${!filterStage ? 'bg-orange-50 text-orange-600' : 'text-gray-600 hover:bg-gray-50'}`}>
                All Leads
              </button>
              {FOLLOW_UP_FILTERS.map((item, index) => (
                <button key={`${item}-${index}`} type="button" onClick={() => { setFilterStage(item); setShowFilters(false); }} className={`block w-full border-b border-gray-100 px-4 py-3 text-left text-sm ${filterStage === item ? 'bg-orange-50 text-orange-600' : 'text-gray-600 hover:bg-gray-50'}`}>
                  {item}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {showTemplatePreview && selectedTemplate && (
        <Modal title={`${selectedTemplate.label} Preview`} onClose={() => setShowTemplatePreview(false)}>
          <div className="whitespace-pre-wrap rounded-lg bg-gray-50 p-4 text-sm leading-6 text-gray-700">
            {buildMessage({
              templateKey: messageType,
              clientName: selectedLeads[0]?.leadName || '{ClientName}',
              gymName,
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}

function FollowUpModal({ lead, createdBy, onClose, onSuccess }) {
  const [form, setForm] = useState({
    stage: currentStage(lead.stage),
    remark: '',
    nextFollowUpDate: addDays(1),
    nextFollowUpTime: lead.followUpTime || '10:00',
    comment: '',
  });
  const [loading, setLoading] = useState(false);
  const requiresNext = useMemo(() => needsNextFollowUp.has(form.stage), [form.stage]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { ...form };
      if (!requiresNext) {
        payload.nextFollowUpDate = '';
        payload.nextFollowUpTime = '';
      }
      const { data } = await api.patch(`/leads/${lead._id}/follow-up`, payload);
      onSuccess(data);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Follow-up Action: ${lead.leadName}`} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-x-8 gap-y-2 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm md:grid-cols-2">
          <HistoryValue label="Created By" value={createdBy} />
          <HistoryValue label="Created Date & Time" value={formatDateTime(lead.createdAt)} />
          <HistoryValue label="Lead Source" value={lead.source || '--'} />
          <HistoryValue label="Initial Interest" value={lead.initialInterest || '--'} />
          <div className="md:col-span-2"><HistoryValue label="Remarks" value={lead.remark || '--'} /></div>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="Follow-up Stage">
            <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className={inputClass}>
              <option value="" disabled>Select follow-up stage</option>
              {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
            </select>
          </Field>
          <Field label="Follow-up Remark">
            <input value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} required className={inputClass} />
          </Field>
        </div>
        {requiresNext && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Next Follow-up Date">
              <input type="date" value={form.nextFollowUpDate} onChange={(e) => setForm({ ...form, nextFollowUpDate: e.target.value })} required className={inputClass} />
            </Field>
            <Field label="Next Follow-up Time">
              <input type="time" value={form.nextFollowUpTime} onChange={(e) => setForm({ ...form, nextFollowUpTime: e.target.value })} required className={inputClass} />
            </Field>
          </div>
        )}
        <Field label="Comment">
          <textarea value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} rows={2} className={`${inputClass} resize-none`} />
        </Field>
        <button disabled={loading} className="w-full inline-flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50">
          <HiOutlineClipboardCheck className="w-5 h-5" />
          {['Enrolled', 'Enrolled and proceeded'].includes(form.stage) ? 'Next' : 'Submit'}
        </button>
      </form>
    </Modal>
  );
}

function HistoryModal({ lead, createdBy, onClose }) {
  const history = [...(lead.followUps || [])]
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  return (
    <Modal title={`Lead History: ${lead.leadName}`} onClose={onClose} wide>
      <div className="overflow-hidden rounded-lg border border-gray-200 text-sm">
        <div className="grid grid-cols-1 gap-x-8 gap-y-2 bg-gray-50 px-5 py-4 md:grid-cols-2">
          <HistoryValue label="Created By" value={createdBy} />
          <HistoryValue label="Created Date & Time" value={formatDateTime(lead.createdAt)} />
          <HistoryValue label="Lead Source" value={lead.source || '--'} />
          <HistoryValue label="Initial Interest" value={lead.initialInterest || '--'} />
          <div className="md:col-span-2">
            <HistoryValue label="Remarks" value={lead.remark || '--'} />
          </div>
        </div>

        <h4 className="border-y border-gray-200 bg-white px-5 py-3 text-center text-lg font-bold text-gray-900">History</h4>

        {history.length > 0 ? history.map((item, index) => (
          <div key={item._id || `${item.createdAt}-${index}`} className="border-b border-gray-200 px-5 py-4 last:border-b-0">
            <div className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
              <HistoryValue label="Follow-up Stage" value={item.stage || '--'} />
              <HistoryValue label="Follow-up Remark" value={item.remark || '--'} />
              <HistoryValue label="Next Follow-up Date" value={formatDate(item.nextFollowUpDate)} />
              <HistoryValue label="Next Follow-up Time" value={item.nextFollowUpTime || '--'} />
              <div className="md:col-span-2">
                <HistoryValue label="Comment" value={item.comment || '--'} />
              </div>
            </div>
            <p className="mt-3 text-right text-xs italic text-gray-500">
              {item.createdBy || '--'} / {formatDateTime(item.createdAt)}
            </p>
          </div>
        )) : (
          <div className="px-5 py-8 text-center text-sm text-gray-400">No follow-up history yet</div>
        )}
      </div>
    </Modal>
  );
}

function HistoryValue({ label, value }) {
  return (
    <p className="flex min-w-0 gap-2">
      <span className="shrink-0 font-medium text-gray-600">{label}:</span>
      <span className="min-w-0 break-words text-gray-900">{value}</span>
    </p>
  );
}

function AdmissionModal({ lead, onClose, onSuccess }) {
  const [packages, setPackages] = useState([]);
  const [invoice, setInvoice] = useState(null);
  const [memberId, setMemberId] = useState(null);
  const [error, setError] = useState('');
  const [requestKey] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({
    memberName: lead.leadName,
    phoneNumber: lead.phoneNumber,
    membershipType: 'General',
    packageName: '',
    packageId: '',
    membershipDuration: '1 Month',
    startDate: today(),
    endDate: addDays(30),
    totalAmount: '',
    discount: 0,
    paidAmount: '',
    paymentMode: 'Cash',
    paymentRemark: '',
  });
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    api.get('/leads/packages', { params: { branch: lead.branch?._id || lead.branch } })
      .then(({ data }) => { if (active) setPackages(data); })
      .catch(() => { if (active) setError('Unable to load gym packages. Close and reopen admission to retry.'); });
    return () => { active = false; };
  }, [lead.branch]);
  const choosePackage = (id) => {
    const plan = packages.find((item) => item._id === id);
    setForm((current) => plan ? { ...current, packageId: id, packageName: plan.name, membershipType: plan.category,
      membershipDuration: `${plan.planMonths} Month${plan.planMonths > 1 ? 's' : ''}`, totalAmount: plan.price,
      endDate: membershipEndDate(current.startDate, plan.planMonths), discount: 0, paidAmount: '',
    } : { ...current, packageId: '' });
  };
  const balance = Math.max(Number(form.totalAmount || 0) - Number(form.discount || 0) - Number(form.paidAmount || 0), 0);

  const submitAdmission = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post(`/leads/${lead._id}/admission`, {
        ...form,
        requestKey,
        totalAmount: Number(form.totalAmount),
        discount: Number(form.discount || 0),
        paidAmount: Number(form.paidAmount),
      });
      setInvoice(data.invoice);
      setMemberId(data.member._id);
      onSuccess();
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to save admission. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Admission: ${lead.leadName}`} onClose={onClose} wide>
      {invoice ? (
        <div className="space-y-4">
          <div className="bg-green-50 text-green-700 rounded-lg p-4 text-sm">
            Invoice generated successfully: <span className="font-semibold">{invoice.invoiceNo}</span>
          </div>
          <div className="border border-gray-100 rounded-lg p-4 text-sm space-y-2">
            <p><span className="text-gray-500">Member:</span> {invoice.memberName}</p>
            <p><span className="text-gray-500">Paid:</span> ₹{invoice.amountPaid.toLocaleString()}</p>
            <p><span className="text-gray-500">Balance:</span> ₹{invoice.balanceAmount.toLocaleString()}</p>
            <p><span className="text-gray-500">Payment:</span> {invoice.paymentMode}</p>
          </div>
          <button onClick={onClose} className="w-full bg-orange-500 hover:bg-orange-600 text-white font-medium py-2.5 rounded-lg transition">Close</button>
          <Link to={`/member-master/${memberId}`} className="block text-center text-sm font-medium text-orange-600">View Member & Invoices</Link>
        </div>
      ) : (
        <form onSubmit={submitAdmission} className="space-y-4">
          {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
          {packages.length > 0 && <Field label="Gym Membership Package"><select aria-label="Gym Membership Package" value={form.packageId} onChange={(event) => choosePackage(event.target.value)} className={inputClass}>
            <option value="">Custom membership</option>
            {packages.map((plan) => <option key={plan._id} value={plan._id}>{plan.name} | {plan.planMonths} month(s) | ₹{plan.price.toLocaleString('en-IN')}</option>)}
          </select></Field>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Member Name"><input value={form.memberName} onChange={(e) => setForm({ ...form, memberName: e.target.value })} required className={inputClass} /></Field>
            <Field label="Phone Number"><input value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} required className={inputClass} /></Field>
            <Field label="Membership Type"><input value={form.membershipType} readOnly={Boolean(form.packageId)} onChange={(e) => setForm({ ...form, membershipType: e.target.value })} required className={inputClass} /></Field>
            <Field label="Package Name"><input value={form.packageName} readOnly={Boolean(form.packageId)} onChange={(e) => setForm({ ...form, packageName: e.target.value })} required className={inputClass} /></Field>
            <Field label="Membership Duration"><input value={form.membershipDuration} readOnly={Boolean(form.packageId)} onChange={(e) => setForm({ ...form, membershipDuration: e.target.value })} required className={inputClass} /></Field>
            <Field label="Payment Mode">
              <select value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })} className={inputClass}>
                {['Cash', 'UPI', 'Card', 'Bank Transfer'].map((mode) => <option key={mode}>{mode}</option>)}
              </select>
            </Field>
            <Field label="Start Date"><input type="date" value={form.startDate} onChange={(e) => {
              const plan = packages.find((item) => item._id === form.packageId);
              setForm({ ...form, startDate: e.target.value, ...(plan ? { endDate: membershipEndDate(e.target.value, plan.planMonths) } : {}) });
            }} required className={inputClass} /></Field>
            <Field label="End Date"><input type="date" value={form.endDate} readOnly={Boolean(form.packageId)} onChange={(e) => setForm({ ...form, endDate: e.target.value })} required className={inputClass} /></Field>
            <Field label="Total Amount"><input type="number" min="0" step="0.01" value={form.totalAmount} readOnly={Boolean(form.packageId)} onChange={(e) => setForm({ ...form, totalAmount: e.target.value })} required className={inputClass} /></Field>
            <Field label="Discount"><input type="number" min="0" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} className={inputClass} /></Field>
            <Field label="Paid Amount"><input type="number" min="0" value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: e.target.value })} required className={inputClass} /></Field>
            <Field label="Balance Amount"><input value={`₹${balance.toLocaleString()}`} disabled className={`${inputClass} bg-gray-50`} /></Field>
          </div>
          <Field label="Payment Remark"><textarea value={form.paymentRemark} onChange={(e) => setForm({ ...form, paymentRemark: e.target.value })} rows={2} className={`${inputClass} resize-none`} /></Field>
          <button disabled={loading} className="w-full inline-flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white font-medium py-2.5 rounded-lg transition disabled:opacity-50">
            <HiOutlineDocumentText className="w-5 h-5" />
            {loading ? 'Generating...' : 'Submit Admission & Generate Invoice'}
          </button>
        </form>
      )}
    </Modal>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700 mb-1">{label}</span>
      {children}
    </label>
  );
}

function Modal({ title, children, onClose, wide = false }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className={`bg-white rounded-xl shadow-xl w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">x</button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

const inputClass = 'w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-orange-500 outline-none';

function formatDateTime(value) {
  if (!value) return '--';
  return new Date(value).toLocaleString();
}

function formatDate(value) {
  if (!value) return '--';
  return new Date(value).toLocaleDateString('en-GB');
}

function overdueText(lead) {
  const followUp = new Date(`${new Date(lead.followUpDate).toISOString().slice(0, 10)}T${lead.followUpTime || '00:00'}`);
  const minutes = Math.max(Math.floor((Date.now() - followUp.getTime()) / 60000), 0);
  if (minutes < 60) return `Overdue ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `Overdue ${hours}h`;
}
