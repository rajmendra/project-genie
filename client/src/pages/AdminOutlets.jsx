import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { HiOutlinePlus, HiOutlineExternalLink, HiOutlineOfficeBuilding } from 'react-icons/hi';
import { PageHeading, FilterBar } from '../components/WorkspaceUI';
import { useAdminData, DataError, DataTable, Status, Pagination, Field, FormDialog } from '../components/AdminUI';
import api from '../api/axios';

export default function AdminOutlets() {
  const [params] = useSearchParams(); const [filters, setFilters] = useState({ owner: params.get('owner') || '', status: params.get('status') || '' }); const [page, setPage] = useState(1); const [adding, setAdding] = useState(false); const [notice, setNotice] = useState('');
  const { data, error, loading, reload } = useAdminData('/admin/outlets', { ...filters, page }); const options = useAdminData('/admin/options');
  const columns = [
    { key: 'outlet', label: 'Outlet', render: (row) => <div className="dashboard-name"><span className="member-initial"><HiOutlineOfficeBuilding /></span><div><Link to={`/admin/outlets/${row._id}`}><strong>{row.name}</strong></Link><small>{row.code}</small></div></div> },
    { key: 'owner', label: 'Owner', render: (row) => <>{row.owner?.name || 'Unassigned'}<small>{row.owner?.vendorCode}</small></> },
    { key: 'location', label: 'Location' }, { key: 'commissionPercent', label: 'Platform cut', render: (row) => `${row.commissionPercent || 0}%` },
    { key: 'status', label: 'Status', render: (row) => <Status value={row.status || 'approved'} /> },
    { key: 'manage', label: 'Details', render: (row) => <Link className="icon-button" title={`Manage ${row.name}`} aria-label={`Manage ${row.name}`} to={`/admin/outlets/${row._id}`}><HiOutlineExternalLink /></Link> },
  ];
  return <div className="admin-module-page"><PageHeading title="Outlets" subtitle="Onboarding, verification & operations" actions={<button className="action-primary" onClick={() => setAdding(true)}><HiOutlinePlus />Add outlet</button>} /><DataError error={error || options.error} />{notice && <div className="form-success" role="status">{notice}</div>}<FilterBar value={filters} onChange={(next) => { setPage(1); setFilters(next); }} dates placeholder="Search outlet or location" fields={[{ key: 'status', label: 'All statuses', options: ['pending', 'approved', 'rejected', 'inactive'] }, { key: 'owner', label: 'All owners', options: options.data?.owners.map((owner) => ({ value: owner._id, label: owner.name })) || [] }]} /><DataTable columns={columns} rows={data?.rows} loading={loading} caption="Outlet directory" /><Pagination data={data} page={page} onChange={setPage} />{adding && <OutletForm options={options.data} onClose={() => setAdding(false)} onSave={async (form) => { await api.post('/admin/outlets', form); setAdding(false); setNotice('Outlet created. Verification documents are required before approval.'); await reload(); }} />}</div>;
}
export function OutletForm({ value = {}, options, onClose, onSave, admin = true }) {
  const [form, setForm] = useState({ owner: '', name: '', location: '', contactName: '', contactPhone: '', email: '', commissionPercent: 0, ...value }); const set = (key, next) => setForm({ ...form, [key]: next });
  return <FormDialog title={value._id ? 'Edit outlet' : 'Create outlet'} wide onClose={onClose} onSubmit={() => onSave(form)} submitLabel={value._id ? 'Save outlet' : 'Create pending outlet'}><div className="form-grid">{!value._id && <Field label="Owner" full><select aria-label="Outlet owner" required value={form.owner} onChange={(event) => set('owner', event.target.value)}><option value="">Select owner</option>{options?.owners.map((owner) => <option key={owner._id} value={owner._id}>{owner.name} / {owner.vendorCode}</option>)}</select></Field>}{[['name', 'Outlet name', 'text'], ['contactName', 'Contact name', 'text'], ['contactPhone', 'Contact phone', 'tel'], ['email', 'Contact email', 'email']].map(([key, label, type]) => <Field key={key} label={label}><input type={type} required maxLength={key === 'name' ? 150 : 250} value={form[key]} onChange={(event) => set(key, event.target.value)} /></Field>)}<Field label="Address / location" full><textarea required maxLength={500} rows={3} value={form.location} onChange={(event) => set('location', event.target.value)} /></Field>{admin && <Field label="Platform percentage cut"><input type="number" min={0} max={100} step="0.01" required value={form.commissionPercent} onChange={(event) => set('commissionPercent', event.target.value)} /></Field>}</div></FormDialog>;
}
