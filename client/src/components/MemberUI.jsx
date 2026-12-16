import { createElement } from 'react';
import { NavLink } from 'react-router-dom';
import { HiOutlineUserGroup, HiOutlinePlus, HiOutlineDocumentText } from 'react-icons/hi';

export const inputClass = 'w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-100 read-only:bg-gray-50 read-only:text-gray-500 disabled:bg-gray-50';
export const primaryClass = 'inline-flex items-center justify-center gap-2 rounded-md bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50';
export const secondaryClass = 'inline-flex items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50';
export const iconButtonClass = 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 disabled:opacity-50';

export function MemberNav() {
  return <nav aria-label="Member navigation" className="flex flex-wrap gap-1 border-b border-gray-200">
    {[
      ['/member-master', 'All Members', HiOutlineUserGroup],
      ['/member-master/new', 'Add Member', HiOutlinePlus],
      ['/member-master/billing', 'Billing & Invoices', HiOutlineDocumentText],
    ].map(([path, label, Icon]) => <NavLink key={path} to={path} end className={({ isActive }) => `inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium ${isActive ? 'border-orange-500 text-orange-600' : 'border-transparent text-gray-500 hover:text-gray-900'}`}>{createElement(Icon, { className: 'h-4 w-4 shrink-0' })}{label}</NavLink>)}
  </nav>;
}

export function Field({ label, children, required = false }) {
  return <label className="block min-w-0"><span className="mb-1.5 block text-sm font-medium text-gray-700">{label}{required && <span className="text-red-500"> *</span>}</span>{children}</label>;
}

export function ErrorNotice({ message }) {
  return message ? <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{message}</div> : null;
}

export function StatusBadge({ status }) {
  const colors = { Active: 'bg-green-50 text-green-700', Expired: 'bg-red-50 text-red-700', Upcoming: 'bg-blue-50 text-blue-700' };
  return <span className={`inline-flex whitespace-nowrap rounded px-2 py-1 text-xs font-medium ${colors[status] || 'bg-gray-100 text-gray-600'}`}>{status}</span>;
}

export function Loading() {
  return <div role="status" className="py-16 text-center text-sm text-gray-500">Loading members...</div>;
}
