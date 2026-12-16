import { useNavigate } from 'react-router-dom';
import { useBranch } from '../context/BranchContext';
import { useAuth } from '../context/AuthContext';
import { canAccess } from '../utils/portal';
import { Loading } from '../components/MemberUI';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import api from '../api/axios';
export default function AccountMaster({ directoryOnly = false }) {
  const { selectedBranch } = useBranch(); const { partner } = useAuth(); const navigate = useNavigate();
  if (!selectedBranch) return <Loading />;
  const request = async (action, payload = {}) => {
    if (action === 'account.load') return (await api.get(directoryOnly ? '/account/branches' : '/account/panel', { params: { branch: selectedBranch._id } })).data;
    if (action === 'account.record') return (await api.post('/account/transactions', payload)).data;
    if (action === 'navigate') {
      const routes = { team: ['/team-master', 'My Team Master'], members: ['/member-master', 'My Member Master'], plans: ['/plan-master', 'My Plan / Package Master'] };
      const route = routes[payload.module];
      if (!route || !canAccess(partner, route[1])) throw new Error('This module is not assigned to your account.');
      navigate(route[0]); return null;
    }
    throw new Error('Unknown account action.');
  };
  return <UploadedMemberScreen key={`${selectedBranch._id}:${directoryOnly}`} screen="account" initialData={{ directoryOnly }} onRequest={request} />;
}
