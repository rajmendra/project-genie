export function branchScope(req, value = req.query.branch) {
  const branches = req.partner.branches.map((branch) => branch._id);
  if (!value || value === 'ALL') return { $in: branches };
  if (!branches.some((id) => String(id) === String(value))) throw Object.assign(new Error('Branch access denied.'), { status: 403 });
  return value;
}

export function assignedBranch(req, value = req.body.branch) {
  const branch = req.partner.branches.find((branch) => String(branch._id) === value);
  if (!branch) throw Object.assign(new Error('Choose one assigned gym for this operation.'), { status: 403 });
  return branch;
}
