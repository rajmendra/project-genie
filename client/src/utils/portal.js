export const moduleRoutes = [
  ['Dashboard', '/dashboard'], ['My Member Master', '/member-master'], ['My Session Master', '/session-master'],
  ['My Team Master', '/team-master'], ['My Expense Master', '/expense-master'], ['My Records & Remittance', '/remittance-master'],
  ['My Lead Master', '/lead-master'], ['Notification', '/notifications'],
  ['Contact Genie', '/contact-genie'], ['My Account Master', '/account-master'],
  ['My Branch Master', '/branch-master'], ['My Plan / Package Master', '/plan-master'],
  ['My Session Master', '/check-in'],
];
export const canAccess = (account, module) => account?.role !== 'team' || account.modules?.includes(module);
export const moduleForPath = (path) => moduleRoutes.find(([, route]) => path === route || path.startsWith(`${route}/`))?.[0];
export const landingPath = (account) => account?.role === 'superadmin' ? '/admin/dashboard' : account?.role === 'owner' && !account.branches?.length ? '/branch-master' : moduleRoutes.find(([module]) => canAccess(account, module))?.[1] || '/login';
export const canAct = (account, module, action) => {
  if (!canAccess(account, module)) return false;
  const permission = account?.modulePermissions?.find((item) => item.module === module);
  return account?.role !== 'team' || !permission || permission[action] === true;
};
