import { useEffect, useRef, useState } from 'react';
import { HiOutlineSearch, HiOutlineX, HiOutlineFilter } from 'react-icons/hi';
import { useBranch } from '../context/BranchContext';

export function PageHeading({ title, subtitle, actions }) {
  return <div className="page-heading"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div><div className="page-actions">{actions}</div></div>;
}
export function EmptyState({ title = 'No records found', detail }) {
  return <div className="empty-state"><HiOutlineFilter aria-hidden="true" /><strong>{title}</strong>{detail && <p>{detail}</p>}</div>;
}
export function FilterBar({ value, onChange, fields = [], dates = false, placeholder = 'Search records' }) {
  const set = (key, next) => onChange({ ...value, [key]: next });
  const active = Object.values(value).filter(Boolean).length;
  return <div className="filter-bar" aria-label="Record filters">
    <label className="filter-search"><HiOutlineSearch aria-hidden="true" /><input type="search" aria-label={placeholder} placeholder={placeholder} value={value.search || ''} onChange={(event) => set('search', event.target.value)} /></label>
    {fields.map(({ key, label, options }) => <select key={key} aria-label={label} value={value[key] || ''} onChange={(event) => set(key, event.target.value)}><option value="">{label}</option>{options.map((option) => <option key={option.value ?? option} value={option.value ?? option}>{option.label ?? option}</option>)}</select>)}
    {dates && <><input type="date" aria-label="From date" value={value.from || ''} onChange={(event) => set('from', event.target.value)} /><input type="date" aria-label="To date" min={value.from || undefined} value={value.to || ''} onChange={(event) => set('to', event.target.value)} /></>}
    <button type="button" className="icon-button" title={`Reset filters${active ? ` (${active})` : ''}`} aria-label="Reset filters" onClick={() => onChange({})} disabled={!active}><HiOutlineX /></button>
    {value.from && value.to && value.from > value.to && <p role="alert" className="filter-error">From date must be on or before To date.</p>}
  </div>;
}
export function matchesFilter(record, filter, searchValues, date = record.createdAt) {
  const day = String(date || '').slice(0, 10);
  return (!filter.search || searchValues.join(' ').toLowerCase().includes(filter.search.trim().toLowerCase()))
    && (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to) && !(filter.from && filter.to && filter.from > filter.to);
}
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null); const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const before = document.activeElement; const previous = document.body.style.overflow; document.body.style.overflow = 'hidden';
    ref.current?.querySelector('input,select,textarea,button')?.focus();
    const key = (event) => {
      if (event.key === 'Escape') close.current();
      if (event.key === 'Tab') {
        const items = [...ref.current.querySelectorAll('button,input,select,textarea,a[href]')].filter((node) => !node.disabled && node.offsetParent !== null);
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', key); before?.focus(); };
  }, []);
  return <div className="workspace-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section ref={ref} className={`workspace-modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button type="button" className="icon-button" title="Close" aria-label="Close dialog" onClick={onClose}><HiOutlineX /></button></header><div className="workspace-modal-body">{children}</div></section></div>;
}
export function RecordGym({ children }) {
  const { selectedBranch, branches } = useBranch();
  const branch = selectedBranch?._id === 'ALL' ? null : selectedBranch;
  return branch ? children(branch) : <RecordGymChoice branches={branches}>{children}</RecordGymChoice>;
}
function RecordGymChoice({ branches, children }) {
  const [id, setId] = useState(''); const branch = branches.find((branch) => branch._id === id);
  return <div className="record-gym-choice"><label>Gym<select aria-label="Record gym" value={id} onChange={(event) => setId(event.target.value)}><option value="">Select gym</option>{branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label>{branch && children(branch)}</div>;
}
