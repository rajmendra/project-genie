import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HiOutlineMenu, HiOutlineBell, HiOutlineLogout, HiOutlineKey, HiOutlineOfficeBuilding, HiOutlineShieldCheck } from 'react-icons/hi';
import { canAccess } from '../utils/portal';
import ChangePasswordDialog from './ChangePasswordDialog';
import { useAuth } from '../context/AuthContext';
import { useBranch } from '../context/BranchContext';
import api from '../api/axios';
const titles = { dashboard: 'Overview', 'account-master': 'Account', 'branch-master': 'Gyms & requests', 'plan-master': 'Plans & packages', 'member-master': 'Members', 'lead-master': 'Leads', 'team-master': 'Team & access', 'session-master': 'Sessions', 'expense-master': 'Expenses', 'remittance-master': 'Remittances', notifications: 'Notifications', 'contact-genie': 'Contact Genie', admin: 'Super Admin' };
const adminTitles = { dashboard: 'Platform overview', owners: 'Owners', users: 'Users', outlets: 'Outlets', plans: 'Membership plans', reports: 'Reports', support: 'Support queries', expenses: 'Platform expenses', import: 'Excel import', 'gym-requests': 'Gym requests' };
export default function Header({ onMenuClick }) {
  const { partner, logout } = useAuth(); const { selectedBranch, setSelectedBranch, branches, allGyms } = useBranch();
  const [unreadCount, setUnreadCount] = useState(0); const [passwordOpen, setPasswordOpen] = useState(false);
  const notificationsAllowed = partner?.role !== 'superadmin' && canAccess(partner, 'Notification'); const navigate = useNavigate(); const location = useLocation();
  const title = location.pathname.startsWith('/admin/') ? adminTitles[location.pathname.split('/')[2]] || 'Super Admin' : location.pathname === '/check-in' ? 'Outlet check-in' : titles[location.pathname.split('/')[1]] || 'Genie Fit';
  useEffect(() => { document.title = `${title} | Genie Fit`; return () => { document.title = 'Genie Fit | Partner Workspace'; }; }, [title]);
  useEffect(() => {
    if (!selectedBranch?._id || !notificationsAllowed) return;
    const load = () => api.get('/notifications', { params: { branch: selectedBranch._id } }).then(({ data }) => setUnreadCount(data.filter((entry) => !entry.isRead).length)).catch(() => setUnreadCount(0));
    load(); window.addEventListener('notifications-updated', load); return () => window.removeEventListener('notifications-updated', load);
  }, [selectedBranch?._id, location.pathname, notificationsAllowed]);
  return <header className="workspace-header"><div className="header-context"><button className="icon-button mobile-menu" title="Open navigation" aria-label="Open navigation" onClick={onMenuClick}><HiOutlineMenu /></button><div className="workspace-crumb"><span>{partner.role === 'superadmin' ? 'Administration' : 'Partner workspace'}</span><strong>{title}</strong></div></div><div className="header-actions">{partner.role === 'superadmin' ? <span className="admin-role-badge"><HiOutlineShieldCheck />Super Admin</span> : <label className="gym-picker"><HiOutlineOfficeBuilding /><select aria-label="Selected branch" value={selectedBranch?._id || ''} onChange={(event) => setSelectedBranch(event.target.value === 'ALL' ? allGyms : branches.find((branch) => branch._id === event.target.value))}><option value="ALL">All gyms</option>{branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}</select></label>}<div className="header-divider" />{notificationsAllowed && <button className="icon-button notification-button" title="Notifications" aria-label="Notifications" onClick={() => navigate('/notifications')}><HiOutlineBell />{unreadCount > 0 && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>}<button className="icon-button" title="Change password" aria-label="Change password" onClick={() => setPasswordOpen(true)}><HiOutlineKey /></button><button className="icon-button" title="Sign out" aria-label="Logout" onClick={logout}><HiOutlineLogout /></button><span className="account-avatar header-avatar" title={partner.name}>{partner.name?.slice(0, 1)}</span></div>{passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}</header>;
}
