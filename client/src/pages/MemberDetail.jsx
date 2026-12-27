import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { HiOutlineArrowLeft, HiOutlinePencilAlt, HiOutlineRefresh, HiOutlineDocumentText, HiOutlineCreditCard } from 'react-icons/hi';
import api from '../api/axios';
import { useBranch } from '../context/BranchContext';
import { MemberNav, ErrorNotice, Loading, primaryClass, secondaryClass } from '../components/MemberUI';
import InvoiceDialog from '../components/InvoiceDialog';
import { Credentials } from '../components/AdminUI';
import { useAuth } from '../context/AuthContext';
import { memberName, displayDate, money, errorMessage } from '../utils/membership';

export default function MemberDetail() {
  const { id } = useParams();
  const { partner } = useAuth();
  const [credentials, setCredentials] = useState(null);
  const [issuing, setIssuing] = useState(false);
  const { selectedBranch } = useBranch();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoice, setInvoice] = useState(location.state?.invoice || null);
  useEffect(() => {
    if (!selectedBranch?._id) return;
    let current = true;
    setLoading(true); setData(null); setError('');
    api.get(`/members/${id}`, { params: { branch: selectedBranch._id } })
      .then((response) => { if (current) setData(response.data); })
      .catch((err) => { if (current) setError(errorMessage(err)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [id, selectedBranch?._id]);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="min-w-0 break-words text-xl font-bold text-gray-900">{data ? memberName(data.member) : 'Member Details'}</h1><Link to="/member-master" className={secondaryClass}><HiOutlineArrowLeft className="h-4 w-4" />Members</Link></div><MemberNav /><ErrorNotice message={error} />
    {location.state?.message && <p role="status" className="text-sm text-green-700">{location.state.message}</p>}
    {partner?.role === 'owner' && data && <button type="button" className={secondaryClass} disabled={issuing} onClick={async () => {
      if (!window.confirm('Issue a new member app password? Any previous member app login will be signed out.')) return;
      setIssuing(true); setError('');
      try { const response = await api.post(`/members/${id}/app-access`, { branch: selectedBranch._id }); setCredentials(response.data); }
      catch (err) { setError(errorMessage(err)); } finally { setIssuing(false); }
    }}>{issuing ? 'Issuing access...' : 'Issue / reset member app access'}</button>}
    {credentials && <Credentials entries={[{ ...credentials, name: memberName(data.member) }]} onClose={() => setCredentials(null)} />}
    {loading ? <Loading /> : data && <>
      <div className="flex flex-wrap gap-2"><Link to={`/member-master/${id}/edit`} className={secondaryClass}><HiOutlinePencilAlt className="h-4 w-4" />Edit Details</Link><Link to={`/member-master/billing?member=${id}`} className={secondaryClass}><HiOutlineCreditCard className="h-4 w-4" />Record Payment</Link><Link to={`/member-master/billing?member=${id}&action=renew`} className={primaryClass}><HiOutlineRefresh className="h-4 w-4" />Renew</Link></div>
      <dl className="grid grid-cols-1 gap-5 border-y border-gray-200 py-5 sm:grid-cols-2 xl:grid-cols-4">{[
        ['Member ID', data.member.memberCode], ['Contact Number', data.member.phoneNumber], ['WhatsApp Number', data.member.whatsappNumber], ['Email Address', data.member.email],
        ['Document Ref. Number', data.member.documentRef], ['Address', data.member.address], ['Pin Code', data.member.pinCode], ['Total Balance Due', money(data.memberships.reduce((sum, membership) => sum + membership.balanceAmount, 0))],
      ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-gray-500">{label}</dt><dd className="mt-1 break-words text-sm font-medium text-gray-800">{value || '--'}</dd></div>)}</dl>
      <section className="space-y-3"><h2 className="text-base font-semibold text-gray-900">Membership History</h2><div className="overflow-x-auto border-y border-gray-200 bg-white"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Plan', 'Start Date', 'Expiry Date', 'Total', 'Paid', 'Balance Due', 'Expected Payment'].map((label) => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{data.memberships.map((membership) => <tr key={membership._id}><td className="px-4 py-3"><span className="font-medium">{membership.membershipDuration}</span><span className="mt-1 block text-xs capitalize text-gray-500">{membership.kind || 'initial'}</span></td><td className="whitespace-nowrap px-4 py-3">{displayDate(membership.startDate)}</td><td className="whitespace-nowrap px-4 py-3">{displayDate(membership.endDate)}</td><td className="px-4 py-3">{money(membership.totalAmount - (membership.discount || 0))}</td><td className="px-4 py-3">{money(membership.paidAmount)}</td><td className="px-4 py-3 text-red-600">{money(membership.balanceAmount)}</td><td className="whitespace-nowrap px-4 py-3">{displayDate(membership.paymentEstimatedDate)}</td></tr>)}</tbody></table></div></section>
      <section className="space-y-3"><h2 className="text-base font-semibold text-gray-900">Invoices & Payment Receipts</h2><div className="overflow-x-auto border-y border-gray-200 bg-white"><table className="w-full min-w-[660px] text-left text-sm"><thead className="bg-gray-50 text-xs text-gray-500"><tr>{['Invoice Number', 'Date', 'Type', 'Received', 'Payment Mode', 'Action'].map((label) => <th key={label} className="px-4 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-gray-100">{data.invoices.map((item) => <tr key={item._id}><td className="px-4 py-3 font-mono text-xs">{item.invoiceNo}</td><td className="whitespace-nowrap px-4 py-3">{displayDate(item.invoiceDate)}</td><td className="px-4 py-3 capitalize">{item.kind || 'initial'}</td><td className="px-4 py-3">{money(item.amountPaid)}</td><td className="px-4 py-3">{item.paymentMode}</td><td className="px-4 py-3"><button type="button" onClick={() => setInvoice(item)} title="View invoice" aria-label={`View invoice ${item.invoiceNo}`} className="flex h-9 w-9 items-center justify-center rounded text-gray-500 hover:bg-orange-50 hover:text-orange-600"><HiOutlineDocumentText className="h-5 w-5" /></button></td></tr>)}</tbody></table></div></section>
    </>}
    {invoice && <InvoiceDialog invoice={invoice} onClose={() => setInvoice(null)} />}
  </div>;
}
