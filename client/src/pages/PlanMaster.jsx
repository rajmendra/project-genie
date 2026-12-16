import { useBranch } from '../context/BranchContext';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import { Loading } from '../components/MemberUI';
import api from '../api/axios';
import { RecordGym } from '../components/WorkspaceUI';
export default function PlanMaster() {
  const { selectedBranch } = useBranch();
  if (!selectedBranch) return <Loading />;
  return <RecordGym>{(branch) => <PlanMasterBody branch={branch} key={branch._id} />}</RecordGym>;
}
function PlanMasterBody({ branch: selectedBranch }) {
  const request = async (action, payload = {}) => {
    const branch = selectedBranch._id;
    if (action === 'plans.load') return (await api.get('/plans/panel', { params: { branch } })).data;
    if (action === 'plans.savePackage') {
      const { id, ...body } = payload;
      return (id ? await api.put(`/plans/packages/${id}`, { ...body, branch }) : await api.post('/plans/packages', { ...body, branch })).data;
    }
    if (action === 'plans.archive') return (await api.delete(`/plans/packages/${payload.id}`, { params: { branch } })).data;
    if (action === 'plans.subscription') return (await api.post('/plans/subscription', { ...payload, branch })).data;
    throw new Error('Unknown plan action.');
  };
  return <UploadedMemberScreen key={selectedBranch._id} screen="plans" onRequest={request} />;
}
