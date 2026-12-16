export const PLANS = [[1, '1 Month'], [2, '2 Months'], [3, 'Quarter (3 Months)'], [6, 'Half Year (6 Months)'], [12, 'Annual (12 Months)']];
export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank Transfer'];
export const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
export const dateValue = (value) => value ? String(value).slice(0, 10) : '';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const displayDate = (value) => value ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value)) : '--';
export const memberName = (member) => `${member?.name || ''} ${member?.surname || ''}`.trim();

export function addMonths(value, months) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return '';
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + Number(months));
  date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
  return date.toISOString().slice(0, 10);
}

export function statusOf(member) {
  if (member.membershipStatus) return member.membershipStatus;
  const admission = member.currentAdmission;
  if (!admission) return 'No membership';
  if (dateValue(admission.startDate) > today()) return 'Upcoming';
  if (dateValue(admission.endDate) <= today()) return 'Expired';
  return 'Active';
}

export function newMembership(member) {
  const last = member?.currentAdmission;
  return {
    planMonths: last?.planMonths || 1,
    startDate: last && dateValue(last.endDate) > today() ? dateValue(last.endDate) : today(),
    totalAmount: last?.totalAmount ?? '', discount: 0, paidAmount: '',
    paymentEstimatedDate: '', paymentMode: 'Cash', paymentRemark: '',
  };
}

export const errorMessage = (error) => error.response?.data?.message || 'Unable to connect. Please try again.';
