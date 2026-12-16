import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useBranch } from '../context/BranchContext';
import api from '../api/axios';
import UploadedMemberScreen from '../components/UploadedMemberScreen';
import InvoiceDialog from '../components/InvoiceDialog';
import { Loading } from '../components/MemberUI';

export default function MemberBilling() {
  const { selectedBranch } = useBranch();
  const [params] = useSearchParams();
  const memberId = params.get('member') || '';
  const renew = params.get('action') === 'renew';
  return selectedBranch ? <BillingBody key={`${selectedBranch._id}:${memberId}:${renew}`} branch={selectedBranch} memberId={memberId} renew={renew} /> : <Loading />;
}

function BillingBody({ branch, memberId, renew }) {
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const loadMember = async (id) => (await api.get(`/members/${id}`, { params: { branch: branch._id } })).data;
  const handleRequest = async (action, payload) => {
    if (action === 'packages.list') return (await api.get('/members/packages', { params: { branch: branch._id } })).data;
    if (action === 'member.view') { navigate(`/member-master/${payload.id}`); return null; }
    if (action === 'member.load') return loadMember(payload.id);
    if (action === 'billing.lookup') return (await api.get('/members', { params: { branch: branch._id, ...payload } })).data;
    if (action === 'billing.pay' || action === 'billing.renew') {
      const { id, ...body } = payload;
      const selected = branch._id === 'ALL' ? (await loadMember(id)).member.branch : branch._id;
      const response = await api.post(`/members/${id}/${action === 'billing.renew' ? 'renew' : 'payments'}`, { ...body, branch: selected?._id || selected });
      setInvoice(response.data.invoice);
      return loadMember(id);
    }
    throw new Error('Unknown member action.');
  };
  return <>
    <UploadedMemberScreen screen="billing" initialData={{ memberId, renew }} onRequest={handleRequest} />
    {invoice && <InvoiceDialog invoice={invoice} onClose={() => setInvoice(null)} />}
  </>;
}
