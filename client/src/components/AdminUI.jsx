import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { HiOutlineChevronLeft, HiOutlineChevronRight, HiOutlineDownload, HiOutlineX } from 'react-icons/hi';
import api from '../api/axios';
import { EmptyState, Modal } from './WorkspaceUI';

export function useAdminData(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value != null)).toString();
  const [data, setData] = useState(null); const [error, setError] = useState(''); const [loading, setLoading] = useState(true); const version = useRef(0);
  const load = useCallback(async () => {
    if (!path) { setLoading(false); return; }
    const current = ++version.current; setLoading(true); setError('');
    try { const response = await api.get(`${path}${query ? `?${query}` : ''}`); if (current === version.current) setData(response.data); }
    catch (failure) { if (current === version.current) setError(failure.response?.data?.message || 'Unable to load records.'); }
    finally { if (current === version.current) setLoading(false); }
  }, [path, query]);
  useEffect(() => { const counter = version; setData(null); load(); return () => { counter.current++; }; }, [load]);
  return { data, error, loading, reload: load };
}
export function DataError({ error }) { return error ? <div className="form-error" role="alert">{error}</div> : null; }
export function DataTable({ columns, rows = [], loading = false, empty = 'No records found', caption }) {
  return <section className="workspace-section admin-data-table" aria-label={caption}>{!rows.length ? <EmptyState title={loading ? 'Loading records...' : empty} /> : <div className="table-scroll"><table className="workspace-table"><thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row._id || row.id || index}>{columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : String(row[column.key] ?? '--')}</td>)}</tr>)}</tbody></table></div>}</section>;
}
export function Pagination({ data, page, onChange }) {
  if (!data) return null;
  const total = Math.ceil(data.total / data.pageSize);
  return <div className="admin-pagination"><span>{data.total} records{total > 1 ? ` / Page ${page} of ${total}` : ''}</span><div><button className="icon-button" title="Previous page" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><HiOutlineChevronLeft /></button><button className="icon-button" title="Next page" aria-label="Next page" disabled={page >= total} onClick={() => onChange(page + 1)}><HiOutlineChevronRight /></button></div></div>;
}
export function Field({ label, children, full = false }) { return <label className={`form-field${full ? ' full' : ''}`}>{label}{children}</label>; }
export function Status({ value = 'active' }) { return <span className={`status-pill ${value}`}>{value.replaceAll('-', ' ')}</span>; }
export function IconAction({ icon: Icon, title, onClick, disabled = false }) { return <button type="button" className="icon-button" title={title} aria-label={title} onClick={onClick} disabled={disabled}>{createElement(Icon)}</button>; }
export function DateRange({ value, onChange }) {
  return <div className="admin-date-range"><label>From<input type="date" aria-label="From date" value={value.from || ''} onChange={(event) => onChange({ ...value, from: event.target.value })} /></label><label>To<input type="date" aria-label="To date" min={value.from || undefined} value={value.to || ''} onChange={(event) => onChange({ ...value, to: event.target.value })} /></label><IconAction icon={HiOutlineX} title="Reset dates" disabled={!value.from && !value.to} onClick={() => onChange({ ...value, from: '', to: '' })} /></div>;
}
export function FormDialog({ title, onClose, onSubmit, children, submitLabel = 'Save changes', wide = false }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async (event) => { event.preventDefault(); if (busy) return; setBusy(true); setError(''); try { await onSubmit(); } catch (failure) { setError(failure.response?.data?.message || failure.message || 'Unable to save.'); } finally { setBusy(false); } };
  return <Modal title={title} onClose={() => { if (!busy) onClose(); }} wide={wide}><form onSubmit={save}><DataError error={error} />{children}<div className="form-actions"><button type="button" className="action-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="action-primary" disabled={busy}>{busy ? 'Saving...' : submitLabel}</button></div></form></Modal>;
}
export function DecisionDialog({ title, initialStatus, options, onClose, onSave, requireReason = (status) => !['active', 'approved'].includes(status) }) {
  const [status, setStatus] = useState(initialStatus || options[0].value); const [reason, setReason] = useState('');
  return <FormDialog title={title} onClose={onClose} onSubmit={() => onSave(status, reason)} submitLabel="Confirm decision"><div className="form-grid"><Field label="Decision" full><select aria-label="Decision" value={status} onChange={(event) => setStatus(event.target.value)}>{options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></Field><Field label="Reason / remark" full><textarea rows={3} maxLength={1000} required={requireReason(status)} value={reason} onChange={(event) => setReason(event.target.value)} /></Field></div></FormDialog>;
}
export async function download(path, params, filename) {
  const { data } = await api.get(path, { params, responseType: 'blob' });
  saveBlob(data, filename);
}
export function saveBlob(blob, filename) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export function DownloadButton({ path, params = {}, filename, label = 'Export CSV' }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  return <><button className="action-secondary" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await download(path, params, filename); } catch { setError('Download failed. Please try again.'); } finally { setBusy(false); } }}><HiOutlineDownload />{busy ? 'Exporting...' : label}</button>{error && <span className="download-error" role="alert">{error}</span>}</>;
}
export function Credentials({ entries, onClose }) {
  return <Modal title="New login details" onClose={onClose} wide><section role="region" aria-label="New account credentials"><div className="table-scroll"><table className="workspace-table"><thead><tr><th>Account</th><th>Login</th><th>Initial password</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.loginCode}><td>{entry.name || entry.email}</td><td><strong>{entry.loginCode}</strong><small>{entry.email}</small></td><td><code>{entry.password}</code></td></tr>)}</tbody></table></div><div className="form-actions"><button className="action-secondary" onClick={() => saveBlob(new Blob([entries.map((entry) => `${entry.name || ''}\nEmail: ${entry.email || ''}\nLogin: ${entry.loginCode}\nInitial password: ${entry.password}`).join('\n\n')], { type: 'text/plain' }), 'genie-new-account-access.txt')}><HiOutlineDownload />Download access details</button><button className="action-primary" onClick={onClose}>Done</button></div></section></Modal>;
}
export async function filePayload(file) {
  if (!file || file.size > 1024 * 1024) throw new Error('Choose a file up to 1 MB.');
  const base64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Unable to read this file.')); reader.readAsDataURL(file); });
  return { name: file.name, mime: file.type, base64 };
}
