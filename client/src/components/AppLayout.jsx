import { useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { canAccess, moduleForPath, landingPath } from '../utils/portal';
import { useAuth } from '../context/AuthContext';
import Sidebar from './Sidebar';
import Header from './Header';

export default function AppLayout() {
  const { partner, loading } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!partner) return <Navigate to={`/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (partner.role === 'superadmin' && !location.pathname.startsWith('/admin/')) return <Navigate to="/admin/dashboard" replace />;
  if (partner.role === 'owner' && !partner.branches?.length && location.pathname === '/dashboard') return <Navigate to="/branch-master" replace />;
  if (location.pathname.startsWith('/admin/') && partner.role !== 'superadmin') return <Navigate to={landingPath(partner)} replace />;
  const module = moduleForPath(location.pathname);
  if (module && !canAccess(partner, module)) return <Navigate to={landingPath(partner)} replace />;

  return (
    <div className={`crm-app min-h-screen${partner.role === 'superadmin' ? ' superadmin-workspace' : ''}`}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="workspace-shell">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main className="workspace-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
