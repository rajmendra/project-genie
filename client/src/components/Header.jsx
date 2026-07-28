import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HiOutlineMenu, HiOutlineBell, HiOutlineLogout } from 'react-icons/hi';
import { useAuth } from '../context/AuthContext';
import { useBranch } from '../context/BranchContext';
import api from '../api/axios';

export default function Header({ onMenuClick }) {
  const { partner, logout } = useAuth();
  const { selectedBranch, setSelectedBranch, branches } = useBranch();
  const [unreadCount, setUnreadCount] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!selectedBranch?._id) {
      setUnreadCount(0);
      return;
    }

    const fetchUnreadCount = () => {
      api.get('/notifications', { params: { branch: selectedBranch._id } })
        .then(({ data }) => setUnreadCount(data.filter((notification) => !notification.isRead).length))
        .catch(() => setUnreadCount(0));
    };

    fetchUnreadCount();
    window.addEventListener('notifications-updated', fetchUnreadCount);
    return () => window.removeEventListener('notifications-updated', fetchUnreadCount);
  }, [selectedBranch?._id, location.pathname]);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-gray-200 px-4 sm:px-6 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={onMenuClick} className="lg:hidden p-1.5 rounded-lg hover:bg-gray-100">
            <HiOutlineMenu className="w-6 h-6 text-gray-600" />
          </button>
          <div>
            <h2 className="text-sm font-semibold text-gray-900">
              {getGreeting()}, {partner?.name || 'Partner'}
            </h2>
            <p className="text-xs text-gray-400">Welcome to your dashboard</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedBranch?._id || ''}
            onChange={(e) => {
              const branch = branches.find((b) => b._id === e.target.value);
              setSelectedBranch(branch);
            }}
            className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {branches.map((b) => (
              <option key={b._id} value={b._id}>{b.name}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => navigate('/notifications')}
            className="relative p-2 rounded-lg hover:bg-gray-100"
            aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
            title="Notifications"
          >
            <HiOutlineBell className="w-5 h-5 text-gray-500" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-5 text-white">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          <button onClick={logout} className="p-2 rounded-lg hover:bg-gray-100" title="Logout" aria-label="Logout">
            <HiOutlineLogout className="w-5 h-5 text-gray-500" />
          </button>
        </div>
      </div>
    </header>
  );
}
