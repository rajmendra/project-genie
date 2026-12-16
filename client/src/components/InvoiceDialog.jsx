import { useEffect, useRef } from 'react';
import { HiOutlineX, HiOutlinePrinter, HiOutlineDownload } from 'react-icons/hi';
import { money, displayDate } from '../utils/membership';
import { primaryClass, secondaryClass } from './MemberUI';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

export function invoiceHtml(invoice) {
  const rows = [
    ['Invoice Number', invoice.invoiceNo], ['Date', displayDate(invoice.invoiceDate || invoice.createdAt)],
    ['Member', invoice.memberName], ['Member ID', invoice.memberCode || '--'], ['Phone', invoice.phoneNumber || '--'],
    ['Membership', invoice.membershipType], ['Period', `${displayDate(invoice.startDate)} to ${displayDate(invoice.endDate)}`],
    ['Total Amount', money(invoice.totalAmount ?? (invoice.paidTotal ?? invoice.amountPaid) + invoice.balanceAmount)],
    ['Discount', money(invoice.discount)], ['Received This Payment', money(invoice.amountPaid)],
    ['Total Paid', money(invoice.paidTotal ?? invoice.amountPaid)], ['Balance Due', money(invoice.balanceAmount)],
    ['Expected Payment Date', displayDate(invoice.paymentEstimatedDate)], ['Payment Mode', invoice.paymentMode],
    ...(invoice.paymentRemark ? [['Remark', invoice.paymentRemark]] : []),
  ];
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(invoice.invoiceNo)}</title><style>body{font:14px Arial,sans-serif;color:#17202a;margin:0;padding:32px}h1{font-size:22px;margin:0 0 8px}p{color:#566573;margin:6px 0}h2{font-size:16px;margin:28px 0 14px}table{width:100%;border-collapse:collapse}td{padding:11px 0;border-bottom:1px solid #e5e7eb;overflow-wrap:anywhere}td:first-child{color:#566573;width:48%}td:last-child{text-align:right;font-weight:600}@media print{body{padding:10mm}tr{break-inside:avoid}}</style></head><body><h1>${escape(invoice.gymName)}</h1><p>${escape(invoice.branchName || '')}</p><h2>${invoice.kind === 'payment' ? 'Payment Receipt' : 'Membership Invoice'}</h2><table>${rows.map(([label, value]) => `<tr><td>${escape(label)}</td><td>${escape(value)}</td></tr>`).join('')}</table></body></html>`;
}

export default function InvoiceDialog({ invoice, onClose }) {
  const frame = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKey); previousFocus?.focus(); };
  }, [onClose]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([invoiceHtml(invoice)], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${invoice.invoiceNo}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-3 sm:p-6" onClick={onClose}>
    <section role="dialog" aria-modal="true" aria-labelledby="invoice-title" className="flex h-[90dvh] max-h-[900px] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl" onClick={(event) => event.stopPropagation()}>
      <header className="flex items-center justify-between gap-3 border-b border-gray-200 p-4"><h2 id="invoice-title" className="min-w-0 break-all text-base font-semibold">{invoice.invoiceNo}</h2><button ref={closeButton} type="button" onClick={onClose} title="Close invoice" aria-label="Close invoice" className="shrink-0 rounded p-2 hover:bg-gray-100"><HiOutlineX className="h-5 w-5" /></button></header>
      <iframe ref={frame} title="Invoice preview" srcDoc={invoiceHtml(invoice)} className="min-h-0 w-full flex-1 border-0 bg-white" />
      <footer className="flex flex-wrap justify-end gap-2 border-t border-gray-200 p-4"><button type="button" onClick={download} className={secondaryClass}><HiOutlineDownload className="h-4 w-4" />Download</button><button type="button" onClick={() => frame.current?.contentWindow?.print()} className={primaryClass}><HiOutlinePrinter className="h-4 w-4" />Print</button></footer>
    </section>
  </div>;
}
