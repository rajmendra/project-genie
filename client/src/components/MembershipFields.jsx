import { Field, inputClass } from './MemberUI';
import { PLANS, PAYMENT_MODES, addMonths, money } from '../utils/membership';

export default function MembershipFields({ value, onChange, fullPaid, onFullPaidChange, minStart }) {
  const set = (key, next) => onChange({ ...value, [key]: next, ...(key === 'totalAmount' && fullPaid ? { paidAmount: next } : {}) });
  const balance = Math.max(0, Math.round((Number(value.totalAmount || 0) - Number(value.discount || 0) - Number(value.paidAmount || 0)) * 100) / 100);
  return <>
    <section className="space-y-4 border-t border-gray-200 pt-6">
      <h2 className="text-base font-semibold text-gray-900">Membership Details</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Field label="Plan Type" required><select value={value.planMonths} onChange={(e) => set('planMonths', Number(e.target.value))} className={inputClass}>{PLANS.map(([months, label]) => <option value={months} key={months}>{label}</option>)}</select></Field>
        <Field label="Start Date" required><input type="date" required min={minStart} value={value.startDate} onChange={(e) => set('startDate', e.target.value)} className={inputClass} /></Field>
        <Field label="End Date (Auto)"><input type="date" readOnly value={addMonths(value.startDate, value.planMonths)} className={inputClass} /></Field>
      </div>
    </section>
    <section className="space-y-4 border-t border-gray-200 pt-6">
      <h2 className="text-base font-semibold text-gray-900">Payment Details</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Total Amount (INR)" required><input type="number" min="0" max="100000000" step="0.01" required value={value.totalAmount} onChange={(e) => set('totalAmount', e.target.value)} className={inputClass} /></Field>
        <div className="space-y-2">
          <Field label="Paid Amount (INR)" required><input type="number" min="0" max={Math.max(0, Number(value.totalAmount) - Number(value.discount || 0))} step="0.01" required readOnly={fullPaid} value={value.paidAmount} onChange={(e) => set('paidAmount', e.target.value)} className={inputClass} /></Field>
          <label className="flex items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={fullPaid} onChange={(e) => onFullPaidChange(e.target.checked)} className="h-4 w-4 accent-orange-500" />Paid Full Amount</label>
        </div>
        <Field label="Balance Due Amount"><input readOnly value={money(balance)} className={`${inputClass} font-semibold`} /></Field>
        <Field label="Payment Estimated Date"><input type="date" value={balance ? value.paymentEstimatedDate : ''} disabled={!balance} onChange={(e) => set('paymentEstimatedDate', e.target.value)} className={inputClass} /></Field>
        <Field label="Payment Mode"><select value={value.paymentMode} onChange={(e) => set('paymentMode', e.target.value)} className={inputClass}>{PAYMENT_MODES.map((mode) => <option key={mode}>{mode}</option>)}</select></Field>
        <Field label="Payment Remark"><input maxLength={500} value={value.paymentRemark} onChange={(e) => set('paymentRemark', e.target.value)} className={inputClass} /></Field>
      </div>
    </section>
  </>;
}
