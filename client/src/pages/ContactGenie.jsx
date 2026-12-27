import { useState } from 'react';
import { HiOutlinePlus, HiOutlineChatAlt2 } from 'react-icons/hi';
import { useBranch } from '../context/BranchContext';
import { PageHeading, FilterBar, matchesFilter } from '../components/WorkspaceUI';
import { useAdminData, DataError, DataTable, Status, IconAction, FormDialog, Field } from '../components/AdminUI';
import { TicketThread } from './AdminSupport';
import api from '../api/axios';

export default function ContactGenie() {
  const { selectedBranch, branches } = useBranch();
  const { data, error, loading, reload } = useAdminData('/messages', { branch: selectedBranch?._id || 'ALL' });
  const [filters, setFilters] = useState({}); const [adding, setAdding] = useState(false); const [ticket, setTicket] = useState(null); const [notice, setNotice] = useState('');
  const visible = (data || []).filter((entry) => matchesFilter(entry, filters, [entry.subject, entry.body, entry.createdBy, entry.actionByTeamGenie]) && (!filters.status || (entry.ticketStatus || 'open') === filters.status));
  return <div className="admin-module-page"><PageHeading title="Contact Genie" subtitle="Support queries & conversations" actions={<button className="action-primary" onClick={() => setAdding(true)}><HiOutlinePlus />New query</button>} /><DataError error={error} />{notice && <div className="form-success" role="status">{notice}</div>}<FilterBar value={filters} onChange={setFilters} dates placeholder="Search support history" fields={[{ key: 'status', label: 'All statuses', options: ['open', 'in-progress', 'resolved'] }]} /><DataTable rows={visible} loading={loading} caption="My support queries" columns={[{ key: 'subject', label: 'Query', render: (row) => <><strong>{row.subject}</strong><small>{row.branch?.name || 'Owner account'}</small></> }, { key: 'createdAt', label: 'Created', render: (row) => row.createdAt.slice(0, 10) }, { key: 'status', label: 'Status', render: (row) => <Status value={row.ticketStatus || 'open'} /> }, { key: 'actionByTeamGenie', label: 'Team Genie' }, { key: 'conversation', label: 'Conversation', render: (row) => <IconAction icon={HiOutlineChatAlt2} title={`Open query ${row.subject}`} onClick={() => setTicket(row)} /> }]} />
  {adding && <NewQuery branches={branches} selected={selectedBranch?._id} onClose={() => setAdding(false)} onSave={async (form) => { await api.post('/messages', form); setAdding(false); setNotice('Support query submitted.'); await reload(); }} />}
  {ticket && <ReplyQuery ticket={ticket} onClose={() => setTicket(null)} onSave={async (text) => { await api.post(`/messages/${ticket._id}/replies`, { text }); setTicket(null); setNotice('Reply submitted.'); await reload(); }} />}
  </div>;
}
function NewQuery({ branches, selected, onClose, onSave }) {
  const [form, setForm] = useState({ subject: '', body: '', branch: selected && selected !== 'ALL' ? selected : branches.length === 1 ? branches[0]._id : '' });
  return <FormDialog title="New support query" onClose={onClose} onSubmit={() => onSave(form)} submitLabel="Submit query" wide><div className="form-grid">{branches.length > 0 && <Field label="Outlet" full><select aria-label="Support outlet" required value={form.branch} onChange={(event) => setForm({ ...form, branch: event.target.value })}><option value="">Select outlet</option>{branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></Field>}<Field label="Subject" full><input required maxLength={200} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></Field><Field label="Message" full><textarea rows={5} required maxLength={4000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} /></Field></div></FormDialog>;
}
function ReplyQuery({ ticket, onClose, onSave }) {
  const [text, setText] = useState('');
  return <FormDialog title={ticket.subject} onClose={onClose} onSubmit={() => onSave(text)} submitLabel="Send reply" wide><TicketThread ticket={ticket} /><Field label="Reply"><textarea required maxLength={4000} rows={4} value={text} onChange={(event) => setText(event.target.value)} /></Field></FormDialog>;
}
