// Proposed catalogue from the supplied Plan Master, used only for review quotes.
export const CRM_PLANS = [
  { code: 'PKG-101', name: 'Suburban Starter Plan', tier: 'Starter', price: 1999, memberLimit: 250, features: ['Up to 250 Active Members', 'Member Attendance & Billing', 'Expiry Alerts', '1 Admin Login'] },
  { code: 'PKG-106', name: 'Suburban Growth Plus', tier: 'Growth', price: 2999, memberLimit: 600, features: ['Up to 600 Active Members', 'Automated WhatsApp Reminders', 'GST Invoicing & Reports', '3 Staff / Trainer Logins'] },
  { code: 'PKG-105', name: 'Pan-India Universal Pro', tier: 'Enterprise', price: 4499, memberLimit: 1500, features: ['Up to 1,500 Active Members', 'Biometric Device Sync', 'WhatsApp & SMS API', 'Custom Branded Member App', 'Priority Support'] },
];
export const CYCLES = { Monthly: { months: 1, multiplier: 1 }, Quarterly: { months: 3, multiplier: .95 }, Annual: { months: 12, multiplier: .85 } };
