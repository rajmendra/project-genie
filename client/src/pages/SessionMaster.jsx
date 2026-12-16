import { useBranch } from '../context/BranchContext';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import { Loading } from '../components/MemberUI';
import api from '../api/axios';

export default function SessionMaster() {
  const { selectedBranch } = useBranch();
  if (!selectedBranch) return <Loading />;
  const request = async (action, payload) => {
    if (action === 'sessions.panel') return (await api.get('/sessions/panel', { params: { branch: selectedBranch._id, ...payload } })).data;
    if (action === 'sessions.scan') return (await api.post('/sessions/scan', { ...payload, branch: selectedBranch._id })).data;
    if (action === 'sessions.settings') return (await api.patch('/sessions/settings', { ...payload, branch: selectedBranch._id })).data;
    throw new Error('Unknown session action.');
  };
  return <UploadedMemberScreen key={selectedBranch._id} screen="sessions" onRequest={request} />;
}
