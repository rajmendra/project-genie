import { createElement, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { canAccess, moduleForPath } from '../utils/portal';
import { HiOutlineHome, HiOutlineUsers, HiOutlineUserGroup, HiOutlineClipboardList, HiOutlineCurrencyRupee, HiOutlineClock, HiOutlineBell, HiOutlineChatAlt2, HiOutlineDocumentText, HiOutlineChevronDown, HiOutlineOfficeBuilding, HiOutlineShieldCheck, HiOutlineX, HiOutlineUserCircle, HiOutlineInbox, HiOutlineCheckCircle, HiOutlineXCircle, HiOutlineChartBar, HiOutlineUpload, HiOutlineCollection } from 'react-icons/hi';
const adminGroups = [
  { label: 'Platform', items: [['Overview', '/admin/dashboard', HiOutlineHome], ['Users', '/admin/users', HiOutlineUserGroup], ['Owners', '/admin/owners', HiOutlineUsers], ['Outlets', '/admin/outlets', HiOutlineOfficeBuilding], ['Gym requests', '/admin/gym-requests', HiOutlineInbox]] },
  { label: 'Business', items: [['Membership plans', '/admin/plans', HiOutlineCollection], ['Reports', '/admin/reports', HiOutlineChartBar], ['Platform expenses', '/admin/expenses', HiOutlineCurrencyRupee]] },
  { label: 'Operations', items: [['Support queries', '/admin/support', HiOutlineChatAlt2], ['Excel import', '/admin/import', HiOutlineUpload]] },
];
const groups = [
  { label: 'Workspace', items: [
    { label: 'Overview', path: '/dashboard', icon: HiOutlineHome },
    { label: 'Account', path: '/account-master', icon: HiOutlineUserCircle },
    { label: 'Gyms & requests', path: '/branch-master', icon: HiOutlineOfficeBuilding },
  ] },
  { label: 'Management', items: [
    { label: 'Members', path: '/member-master', icon: HiOutlineUserGroup, children: [['All members', '/member-master'], ['Add member', '/member-master/new'], ['Billing & invoices', '/member-master/billing'], ['Plans & packages', '/plan-master']] },
    { label: 'Leads', path: '/lead-master', icon: HiOutlineClipboardList },
    { label: 'Team & access', path: '/team-master', icon: HiOutlineUsers },
    { label: 'Sessions', path: '/session-master', icon: HiOutlineClock },
    { label: 'Expenses', path: '/expense-master', icon: HiOutlineCurrencyRupee },
    { label: 'Remittances', path: '/remittance-master', icon: HiOutlineDocumentText },
  ] },
  { label: 'Communication', items: [
    { label: 'Notifications', path: '/notifications', icon: HiOutlineBell },
    { label: 'Contact Genie', path: '/contact-genie', icon: HiOutlineChatAlt2 },
  ] },
];
export default function Sidebar({ isOpen, onClose }) {
  const { partner } = useAuth(); const { pathname, search } = useLocation(); const [expanded, setExpanded] = useState(null);
  const admin = partner.role === 'superadmin';
  const status = new URLSearchParams(search).get('status') || '';
  const visibleGroups = groups.map((group) => ({ ...group, items: group.items.filter((item) => item.children ? item.children.some(([, path]) => canAccess(partner, moduleForPath(path))) : canAccess(partner, moduleForPath(item.path))) })).filter((group) => group.items.length);
  const active = (path) => pathname === path || (path !== '/member-master' && pathname.startsWith(`${path}/`));
  return <>
    {isOpen && <div className="sidebar-scrim" onClick={onClose} />}
    <aside className={`workspace-sidebar${isOpen ? ' is-open' : ''}`}>
      <NavLink to={admin ? '/admin/dashboard' : '/dashboard'} className="workspace-brand" onClick={onClose}><span className="brand-mark">G</span><span><strong>Genie Fit<span className="brand-period">.</span></strong><small>{admin ? 'ADMIN CONSOLE' : 'PARTNER WORKSPACE'}</small></span></NavLink>
      <button className="icon-button sidebar-close" title="Close navigation" aria-label="Close navigation" onClick={onClose}><HiOutlineX /></button>
      <nav aria-label="Main navigation">{admin ? <>{adminGroups.map((group) => <section key={group.label}><h2>{group.label}</h2>{group.items.map(([label, path, Icon]) => <div key={path}><NavLink to={path} onClick={onClose} className={`workspace-nav-link${active(path) ? ' active' : ''}`}>{createElement(Icon)}<span>{label}</span></NavLink>{path === '/admin/gym-requests' && active(path) && <div className="workspace-subnav">{[
        ['', 'All requests', HiOutlineInbox], ['pending', 'Pending review', HiOutlineClock], ['approved', 'Approved gyms', HiOutlineCheckCircle], ['rejected', 'Rejected requests', HiOutlineXCircle],
      ].map(([key, label]) => <Link key={key} to={`/admin/gym-requests${key ? `?status=${key}` : ''}`} onClick={onClose} aria-current={status === key ? 'page' : undefined} className={status === key ? 'active' : ''}>{label}</Link>)}</div>}</div>)}</section>)}</> : visibleGroups.map((group) => <section key={group.label}><h2>{group.label}</h2>{group.items.map((item) => {
        const Icon = item.icon;
        if (!item.children) return <NavLink key={item.path} to={item.path} onClick={onClose} className={`workspace-nav-link${active(item.path) ? ' active' : ''}`}><Icon /><span>{item.label}</span></NavLink>;
        const open = expanded ?? (pathname.startsWith('/member-master') || pathname === '/plan-master');
        return <div key={item.path}><button className={`workspace-nav-link${pathname.startsWith('/member-master') || pathname === '/plan-master' ? ' active' : ''}`} aria-expanded={open} onClick={() => setExpanded(!open)}><Icon /><span>{item.label}</span><HiOutlineChevronDown className={open ? 'rotated' : ''} /></button>{open && <div className="workspace-subnav">{item.children.filter(([, path]) => canAccess(partner, moduleForPath(path))).map(([label, path]) => <NavLink key={path} to={path} end onClick={onClose} className={({ isActive }) => isActive ? 'active' : ''}>{label}</NavLink>)}</div>}</div>;
      })}</section>)}</nav>
      {admin && <div className="sidebar-access"><HiOutlineShieldCheck /><div><strong>Platform access</strong><small>Super Admin</small></div></div>}
      <div className="workspace-sidebar-footer"><span className="account-avatar">{partner.name?.slice(0, 1)}</span><div><strong>{partner.name}</strong><small>{partner.role === 'superadmin' ? 'Super Admin' : partner.role === 'team' ? partner.designation : 'Gym owner'}</small></div><span className="online-indicator" title="Signed in" /></div>
    </aside>
  </>;
}
