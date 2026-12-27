import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HiOutlinePlus, HiOutlineOfficeBuilding, HiOutlineClipboardCheck } from 'react-icons/hi';
import { useBranch } from '../context/BranchContext';
import { useAuth } from '../context/AuthContext';
import { canAct } from '../utils/portal';
import { PageHeading, FilterBar, EmptyState, matchesFilter } from '../components/WorkspaceUI';
import api from '../api/axios';
import GymOnboarding from '../components/GymOnboarding';
import ReviewForm from '../components/OnboardingReview';
export { ReviewForm };
export default function GymMaster({ admin = false }) {
  const { selectedBranch, branches } = useBranch(); const { partner, refresh } = useAuth(); const [gyms, setGyms] = useState([]); const [requests, setRequests] = useState([]); const [tab, setTab] = useState(admin ? 'requests' : 'gyms'); const [filters, setFilters] = useState({}); const [adding, setAdding] = useState(false); const [review, setReview] = useState(null); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const requestVersion = useRef(0); const branchId = selectedBranch?._id || (branches.length ? undefined : 'ALL');
  const load = useCallback(async () => {
    if (!admin && !branchId) return; const version = ++requestVersion.current;
    try {
      if (!admin) { const directory = await api.get('/account/branches', { params: { branch: branchId } }); if (version === requestVersion.current) setGyms(directory.data.branches); }
      const response = await api.get(admin ? '/gym-requests/admin' : '/gym-requests', { params: admin ? {} : { branch: branchId } }); if (version === requestVersion.current) setRequests(response.data);
    } catch (failure) { setError(failure.response?.data?.message || 'Unable to load gym records.'); }
  }, [admin, branchId]);
  useEffect(() => { setGyms([]); setRequests([]); load(); }, [load]);
  const visibleGyms = gyms.filter((gym) => matchesFilter(gym, filters, [gym.name, gym.code, gym.location, gym.manager]));
  const visibleRequests = requests.filter((request) => matchesFilter(request, filters, [request.gymName, request.location, request.contactName, request.partner?.name, request.requestedBy]) && (!filters.status || request.status === filters.status));
  return <div><PageHeading title={admin ? 'Gym request review' : 'Gyms & requests'} subtitle={admin ? `${requests.filter((entry) => entry.status === 'pending').length} requests awaiting Super Admin review` : `${selectedBranch?.name || 'Workspace'} · ${gyms.length} assigned gyms`} actions={!admin && canAct(partner, 'My Branch Master', 'create') && <button className="action-primary" onClick={() => setAdding(true)}><HiOutlinePlus />New Gym Onboarding</button>} />{error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="form-success" role="status">{notice}</div>}
    {!admin && <div className="workspace-tabs">{[['gyms', 'Gym list'], ['requests', 'Gym requests']].map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => { setTab(key); setFilters({}); }}>{label}</button>)}</div>}
    <FilterBar value={filters} onChange={setFilters} dates={tab === 'requests'} placeholder={tab === 'gyms' ? 'Search gyms' : 'Search gym requests'} fields={tab === 'requests' ? [{ key: 'status', label: 'All statuses', options: ['pending', 'approved', 'rejected'] }] : []} />
    <section className="workspace-section"><div className="workspace-section-header"><div className="section-toolbar"><h2>{tab === 'gyms' ? 'Assigned gyms' : 'Gym requests'}</h2><span className="record-count">{tab === 'gyms' ? visibleGyms.length : visibleRequests.length} records</span></div></div>{tab === 'gyms' ? !visibleGyms.length ? <EmptyState title="No matching gyms" /> : <div className="table-scroll"><table className="workspace-table"><thead><tr>{['Gym', 'Location', 'Branch manager', 'Created', 'Access'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{visibleGyms.map((gym) => <tr key={gym._id}><td><div className="dashboard-name"><span className="member-initial"><HiOutlineOfficeBuilding /></span><div><strong>{gym.name}</strong><small>{gym.code}</small></div></div></td><td>{gym.location || '--'}</td><td>{gym.manager || 'Not assigned'}</td><td>{gym.createdAt?.slice(0, 10) || '--'}</td><td><Link className="action-secondary" to={`/branch-master/${gym._id}`}>Manage outlet</Link></td></tr>)}</tbody></table></div> : !visibleRequests.length ? <EmptyState title="No matching gym requests" /> : <div className="table-scroll"><table className="workspace-table"><thead><tr>{['Requested gym', admin ? 'Partner / contact' : 'Contact', 'Date', 'Status', 'Review'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{visibleRequests.map((request) => <tr key={request._id}><td><strong>{request.gymName}</strong><small>{request.location}</small></td><td>{admin && <strong>{request.partner?.name}<br /></strong>}{request.contactName}<small>{request.contactPhone} · {request.email}</small></td><td className="whitespace-nowrap">{request.createdAt.slice(0, 10)}<small>{request.requestedBy}</small></td><td><span className={`status-pill ${request.status}`}>{request.status}</span></td><td>{admin && request.status === 'pending' ? <button className="action-secondary" aria-label={`Review ${request.gymName}`} onClick={() => setReview(request)}><HiOutlineClipboardCheck />Review</button> : <span className="text-xs">{request.reviewNote || (request.status === 'pending' ? 'Awaiting Super Admin' : request.reviewedBy)}</span>}</td></tr>)}</tbody></table></div>}</section>
    {adding && <GymOnboarding branches={branches} selected={selectedBranch?._id} onClose={() => setAdding(false)} onSave={async () => { setAdding(false); setTab('requests'); await load(); setNotice('Gym onboarding submitted to Super Admin for document verification.'); }} />}
    {review && <ReviewForm request={review} onClose={() => setReview(null)} onSave={async () => { setReview(null); await load(); await refresh(); setNotice('Request reviewed.'); }} />}
  </div>;
}
