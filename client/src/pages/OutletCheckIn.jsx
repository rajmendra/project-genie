import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { HiOutlineCheckCircle } from 'react-icons/hi';
import { useBranch } from '../context/BranchContext';
import { PageHeading } from '../components/WorkspaceUI';
import { DataError, Field } from '../components/AdminUI';
import api from '../api/axios';

export default function OutletCheckIn() {
  const [params] = useSearchParams(); const { branches } = useBranch(); const outlet = branches.find((entry) => entry._id === params.get('outlet'));
  const [memberId, setMemberId] = useState(''); const [slotMinutes, setSlotMinutes] = useState(outlet?.defaultSlotMinutes || 90); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [saved, setSaved] = useState(null); const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const submit = async (event) => { event.preventDefault(); if (busy) return; setBusy(true); setError(''); try { const { data } = await api.post('/sessions/check-in', { branch: outlet._id, token: params.get('token'), memberId, memberType: 'Offline', slotMinutes, requestKey }); setSaved(data); setRequestKey(crypto.randomUUID()); setMemberId(''); } catch (failure) { setError(failure.response?.data?.message || 'Unable to check in.'); } finally { setBusy(false); } };
  return <div className="admin-module-page"><PageHeading title="Outlet check-in" subtitle={outlet?.name || 'Assigned outlet required'} /><DataError error={error || (!outlet ? 'This QR does not belong to an outlet assigned to your account.' : '')} />{outlet && <section className="check-in-surface"><div className="check-in-outlet"><HiOutlineCheckCircle /><div><strong>{outlet.name}</strong><small>{outlet.code}</small></div></div>{saved && <div className="form-success" role="status">{saved.session.memberName} {saved.alreadyActive ? 'is already checked in.' : 'checked in successfully.'}</div>}<form onSubmit={submit}><div className="form-grid"><Field label="Member ID" full><input required autoComplete="off" value={memberId} onChange={(event) => setMemberId(event.target.value)} /></Field><Field label="Session duration" full><select aria-label="Session duration" value={slotMinutes} onChange={(event) => setSlotMinutes(Number(event.target.value))}><option value={60}>60 minutes</option><option value={90}>90 minutes</option></select></Field></div><div className="form-actions"><Link className="action-secondary" to="/session-master">View sessions</Link><button className="action-primary" disabled={busy}>{busy ? 'Checking in...' : 'Check in member'}</button></div></form></section>}</div>;
}
