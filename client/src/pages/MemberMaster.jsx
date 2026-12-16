import { useNavigate } from 'react-router-dom';
import { useBranch } from '../context/BranchContext';
import api from '../api/axios';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import { Loading } from '../components/MemberUI';

export default function MemberMaster() {
  const { selectedBranch } = useBranch();
  const navigate = useNavigate();
  if (!selectedBranch) return <Loading />;
  const handleRequest = async (action, payload) => {
    if (action === 'members.list') return (await api.get('/members', { params: { branch: selectedBranch._id } })).data;
    if (action === 'member.view') navigate(`/member-master/${payload.id}`);
    if (action === 'member.edit') navigate(`/member-master/${payload.id}/edit`);
    if (action === 'member.renew') navigate(`/member-master/billing?member=${payload.id}&action=renew`);
    return null;
  };
  return <UploadedMemberScreen key={selectedBranch._id} screen="list" onRequest={handleRequest} />;
}
