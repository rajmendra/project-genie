import { useBranch } from '../context/BranchContext';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import { Loading } from '../components/MemberUI';
import api from '../api/axios';

export default function TeamMaster() {
  const { selectedBranch } = useBranch();
  if (!selectedBranch) return <Loading />;
  const request = async (action, payload) => {
    if (action === 'team.list') return (await api.get('/team', { params: { branch: selectedBranch._id } })).data;
    if (action === 'team.save') {
      const { id, ...body } = payload;
      return (id ? await api.put(`/team/${id}`, body) : await api.post('/team', body)).data;
    }
    if (action === 'team.delete') return (await api.delete(`/team/${payload.id}`)).data;
    if (action === 'team.reset') return (await api.post(`/team/${payload.id}/reset-password`)).data;
    throw new Error('Unknown team action.');
  };
  return <UploadedMemberScreen key={selectedBranch._id} screen="team" onRequest={request} />;
}
