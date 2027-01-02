import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HiOutlineOfficeBuilding, HiOutlineClock, HiOutlineCheckCircle, HiOutlineXCircle, HiOutlineInbox, HiOutlineRefresh, HiOutlineArrowRight, HiOutlineLocationMarker, HiOutlineMail, HiOutlinePhone, HiOutlineClipboardCheck } from 'react-icons/hi';
import { PageHeading, FilterBar, EmptyState, matchesFilter } from '../components/WorkspaceUI';
import { ReviewForm } from './GymMaster';
import api from '../api/axios';
import GymOnboarding from '../components/GymOnboarding';
import { useAdminData } from '../components/AdminUI';

const views = [
  { key: '', label: 'All requests', icon: HiOutlineInbox },
  { key: 'pending', label: 'Pending review', icon: HiOutlineClock },
  { key: 'approved', label: 'Approved', icon: HiOutlineCheckCircle },
  { key: 'rejected', label: 'Rejected', icon: HiOutlineXCircle },
];
const date = (value) => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '--';

export default function AdminGymRequests() {
  const [params, setParams] = useSearchParams();
  const status = views.some((view) => view.key === params.get('status')) ? params.get('status') : '';
  const [adding, setAdding] = useState(false);
  const { data: options } = useAdminData('/admin/options');
  const [requests, setRequests] = useState([]);
  const [filters, setFilters] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const version = useRef(0);
  const inspector = useRef(null);
  const load = useCallback(async () => {
    const current = ++version.current;
    setLoading(true); setError('');
    try {
      const { data } = await api.get('/gym-requests/admin');
      if (current === version.current) setRequests(data);
    } catch (failure) {
      if (current === version.current) setError(failure.response?.data?.message || 'Unable to load gym requests.');
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, []);
  useEffect(() => { const counter = version; load(); return () => { counter.current++; }; }, [load]);
  const visible = requests.filter((request) => (!status || request.status === status) && matchesFilter(request, filters, [request.gymName, request.location, request.partner?.name, request.partner?.vendorCode, request.contactName, request.contactPhone, request.email]));
  const selected = visible.find((request) => request._id === selectedId) || visible.find((request) => request.status === 'pending') || visible[0];
  const count = (key) => requests.filter((request) => !key || request.status === key).length;
  const changeView = (key) => { setParams(key ? { status: key } : {}); setSelectedId(null); };
  const selectRequest = (id) => {
    setSelectedId(id);
    if (window.matchMedia('(max-width: 767px)').matches) inspector.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const moveTab = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = views.findIndex((view) => view.key === status);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? views.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length;
    changeView(views[next].key);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  };

  return <div className="admin-page">
    <PageHeading title="Gym request review" subtitle="Partner network / Gym onboarding" actions={<><button className="action-primary" onClick={() => setAdding(true)}>New Gym Onboarding</button><button className="action-secondary" disabled={loading} onClick={load}><HiOutlineRefresh className={loading ? 'is-spinning' : ''} />Refresh</button></>} />
    {error && <div className="form-error" role="alert">{error}</div>}
    {notice && <div className="form-success" role="status">{notice}</div>}
    <div className="admin-summary" aria-label="Request summary">{views.map(({ key, label, icon: Icon }) => <button key={key} className={`admin-metric ${key || 'total'}${status === key ? ' selected' : ''}`} aria-pressed={status === key} onClick={() => changeView(key)}><span className="admin-metric-icon">{createElement(Icon)}</span><span className="admin-metric-content"><span>{label}</span><strong>{loading && !requests.length ? '--' : count(key)}</strong></span><HiOutlineArrowRight className="metric-arrow" /></button>)}</div>
    <div className="admin-review-layout">
      <section className="request-inbox" aria-label="Gym request inbox">
        <div className="inbox-heading"><div><span className="section-eyebrow">PARTNER NETWORK</span><h2>Request inbox <span>{visible.length}</span></h2></div><span className="inbox-updated">{loading ? 'Updating...' : `${count('pending')} pending`}</span></div>
        <div className="admin-inbox-tabs" role="tablist" aria-label="Request status" onKeyDown={moveTab}>{views.map(({ key, label }) => <button key={key} role="tab" tabIndex={status === key ? 0 : -1} aria-selected={status === key} className={status === key ? 'active' : ''} onClick={() => changeView(key)}>{key ? label.replace(' review', '') : 'All'}<span>{count(key)}</span></button>)}</div>
        <div className="inbox-filters"><FilterBar value={filters} onChange={setFilters} dates placeholder="Search gym, partner or contact" /></div>
        {!visible.length ? <EmptyState title={loading ? 'Loading requests...' : 'No matching requests'} detail={requests.length ? 'No requests match the selected filters.' : 'New gym requests will appear here.'} /> : <div className="request-list"><div className="request-list-labels"><span>Gym / partner</span><span>Submitted</span><span>Status</span><span /></div>{visible.map((request) => <div className={`request-row${selected?._id === request._id ? ' selected' : ''}`} key={request._id}>
          <button className="request-select" aria-label={`View ${request.gymName}`} aria-pressed={selected?._id === request._id} onClick={() => selectRequest(request._id)}><span className="request-gym-mark"><HiOutlineOfficeBuilding /></span><span><strong>{request.gymName}</strong><small>{request.partner?.name || request.contactName}</small><span className="request-mobile-date">{date(request.createdAt)}</span></span></button>
          <span className="request-date">{date(request.createdAt)}</span><span className={`status-pill ${request.status}`}>{request.status}</span>
          {request.status === 'pending' ? <button className="icon-button request-review" title={`Review ${request.gymName}`} aria-label={`Review ${request.gymName}`} onClick={() => { setSelectedId(request._id); setReview(request); }}><HiOutlineArrowRight /></button> : <button className="icon-button" title={`View ${request.gymName} details`} aria-label={`View ${request.gymName} details`} onClick={() => selectRequest(request._id)}><HiOutlineArrowRight /></button>}
        </div>)}</div>}
        <div className="inbox-footer"><span>{visible.length} of {requests.length} requests</span><span>All partners</span></div>
      </section>
      <aside ref={inspector} className="request-inspector" aria-label="Request details">{selected ? <>
        <div className="inspector-heading"><div className="inspector-gym-icon"><HiOutlineOfficeBuilding /></div><span className={`status-pill ${selected.status}`}>{selected.status}</span><h2>{selected.gymName}</h2><p><HiOutlineLocationMarker />{selected.location}</p></div>
        <div className="inspector-section"><h3>Partner details</h3><div className="inspector-partner"><span className="account-avatar">{(selected.partner?.name || selected.contactName).slice(0, 1)}</span><div><strong>{selected.partner?.name || selected.contactName}</strong><small>{selected.partner?.vendorCode || selected.requestedBy}</small></div></div><dl><div><dt>Contact</dt><dd>{selected.contactName}</dd></div><div><dt>Requested</dt><dd>{date(selected.createdAt)}</dd></div></dl><a className="inspector-contact" href={`mailto:${selected.email}`}><HiOutlineMail /><span>{selected.email}</span></a><a className="inspector-contact" href={`tel:${selected.contactPhone}`}><HiOutlinePhone />{selected.contactPhone}</a></div>
        <div className="inspector-section"><h3>Request note</h3><p className="inspector-note">{selected.note || 'No additional notes provided.'}</p></div>
        {selected.status !== 'pending' && <div className="inspector-section"><h3>Review outcome</h3><dl><div><dt>Reviewed by</dt><dd>{selected.reviewedBy || '--'}</dd></div><div><dt>Reviewed on</dt><dd>{date(selected.reviewedAt)}</dd></div>{selected.approvedBranch?.code && <div><dt>Gym code</dt><dd>{selected.approvedBranch.code}</dd></div>}</dl>{selected.reviewNote && <p className="inspector-note">{selected.reviewNote}</p>}</div>}
        {selected.status === 'pending' && <div className="inspector-actions"><button className="action-primary" onClick={() => setReview(selected)}><HiOutlineClipboardCheck />Review request<HiOutlineArrowRight /></button></div>}
      </> : <div className="inspector-empty"><HiOutlineClipboardCheck /><h2>Request details</h2><p>{loading ? 'Loading partner requests...' : 'No request selected'}</p></div>}</aside>
    </div>
    {adding && <GymOnboarding owners={options?.owners || []} onClose={() => setAdding(false)} onSave={async () => { setAdding(false); await load(); setNotice('Gym onboarding submitted for verification.'); }} />}
    {review && <ReviewForm request={review} onClose={() => setReview(null)} onSave={async () => { setReview(null); await load(); setNotice('Request reviewed.'); }} />}
  </div>;
}
