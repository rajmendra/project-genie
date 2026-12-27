import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { BranchProvider } from './context/BranchContext';
import AppLayout from './components/AppLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ExpenseMaster from './pages/ExpenseMaster';
import Notifications from './pages/Notifications';
import ContactGenie from './pages/ContactGenie';
import RemittanceMaster from './pages/RemittanceMaster';
import LeadMaster from './pages/LeadMaster';
import MemberMaster from './pages/MemberMaster';
import MemberForm from './pages/MemberForm';
import MemberBilling from './pages/MemberBilling';
import MemberDetail from './pages/MemberDetail';
import TeamMaster from './pages/TeamMaster';
import SessionMaster from './pages/SessionMaster';
import AccountMaster from './pages/AccountMaster';
import PlanMaster from './pages/PlanMaster';
import GymMaster from './pages/GymMaster';
import AdminGymRequests from './pages/AdminGymRequests';
import AdminDashboard from './pages/AdminDashboard';
import AdminDirectory from './pages/AdminDirectory';
import AdminOutlets from './pages/AdminOutlets';
import OutletDetails from './pages/OutletDetails';
import AdminPlans from './pages/AdminPlans';
import AdminReports from './pages/AdminReports';
import AdminSupport from './pages/AdminSupport';
import AdminExpenses from './pages/AdminExpenses';
import AdminImport from './pages/AdminImport';
import OutletCheckIn from './pages/OutletCheckIn';
import MemberApp from './pages/MemberApp';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BranchProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/member/*" element={<MemberApp />} />
            <Route element={<AppLayout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/wallet/*" element={<Navigate to="/account-master" replace />} />
              <Route path="/account-master" element={<AccountMaster />} />
              <Route path="/team-master" element={<TeamMaster />} />
              <Route path="/branch-master" element={<GymMaster />} />
              <Route path="/branch-master/:id" element={<OutletDetails />} />
              <Route path="/check-in" element={<OutletCheckIn />} />
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/owners" element={<AdminDirectory key="owners" entity="owners" />} />
              <Route path="/admin/users" element={<AdminDirectory key="users" entity="users" />} />
              <Route path="/admin/outlets" element={<AdminOutlets />} />
              <Route path="/admin/outlets/:id" element={<OutletDetails admin />} />
              <Route path="/admin/plans" element={<AdminPlans />} />
              <Route path="/admin/reports" element={<AdminReports />} />
              <Route path="/admin/support" element={<AdminSupport />} />
              <Route path="/admin/expenses" element={<AdminExpenses />} />
              <Route path="/admin/import" element={<AdminImport />} />
              <Route path="/admin/gym-requests" element={<AdminGymRequests />} />
              <Route path="/plan-master" element={<PlanMaster />} />
              <Route path="/member-master" element={<MemberMaster />} />
              <Route path="/member-master/new" element={<MemberForm />} />
              <Route path="/member-master/billing" element={<MemberBilling />} />
              <Route path="/member-master/:id/edit" element={<MemberForm />} />
              <Route path="/member-master/:id" element={<MemberDetail />} />
              <Route path="/lead-master" element={<LeadMaster />} />
              <Route path="/expense-master" element={<ExpenseMaster />} />
              <Route path="/session-master" element={<SessionMaster />} />
              <Route path="/notifications" element={<Notifications />} />
              <Route path="/contact-genie" element={<ContactGenie />} />
              <Route path="/remittance-master" element={<RemittanceMaster />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BranchProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
