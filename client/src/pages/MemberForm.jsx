import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useBranch } from '../context/BranchContext';
import api from '../api/axios';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import { ErrorNotice, Loading } from '../components/MemberUI';
import { errorMessage } from '../utils/membership';
import { RecordGym } from '../components/WorkspaceUI';

export default function MemberForm() {
  const { selectedBranch } = useBranch();
  const { id } = useParams();
  return selectedBranch ? id ? <MemberFormBody key={`${selectedBranch._id}:${id}`} branch={selectedBranch} id={id} /> : <RecordGym>{(branch) => <MemberFormBody key={branch._id} branch={branch} />}</RecordGym> : <Loading />;
}

function MemberFormBody({ branch, id }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState('');
  const [requestKey] = useState(() => crypto.randomUUID());
  useEffect(() => {
    if (!id) return;
    let current = true;
    api.get(`/members/${id}`, { params: { branch: branch._id } })
      .then((response) => { if (current) setData(response.data); })
      .catch((err) => { if (current) setError(errorMessage(err)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [branch._id, id]);
  if (loading) return <Loading />;
  if (error) return <ErrorNotice message={error} />;
  const save = async (action, payload) => {
    if (action === 'packages.list') return (await api.get('/members/packages', { params: { branch: branch._id } })).data;
    if (action !== 'member.save') return null;
    const body = { ...payload, branch: id && branch._id === 'ALL' ? data.member.branch?._id || data.member.branch : branch._id, requestKey };
    const response = id ? await api.put(`/members/${id}`, body) : await api.post('/members', body);
    navigate(`/member-master/${id || response.data.member._id}`, {
      state: { message: id ? 'Member details saved.' : 'Member added and invoice generated.', invoice: response.data.invoice },
    });
    return null;
  };
  return <UploadedMemberScreen screen="form" initialData={{ edit: Boolean(id), details: data?.member, membership: data?.member.currentAdmission }} onRequest={save} />;
}
