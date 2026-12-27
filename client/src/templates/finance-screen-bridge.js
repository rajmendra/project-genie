export function mountFinanceScreen() {
  const config = JSON.parse(document.getElementById('genie-screen-config').textContent);
  const byId = (id) => document.getElementById(id);
  const el = (tag, text, attrs = {}) => {
    const node = document.createElement(tag); if (text !== undefined) node.textContent = text;
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value)); return node;
  };
  const pending = new Map(); let sequence = 0; let initialized = false;
  const post = (type, payload, extra = {}) => parent.postMessage({ channel: config.channel, frameId: config.frameId, type, payload, ...extra }, config.origin);
  const request = (action, payload = {}) => new Promise((resolve, reject) => { const requestId = ++sequence; pending.set(requestId, { resolve, reject }); post('request', payload, { action, requestId }); });
  const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
  const signed = (value) => `${value < 0 ? '-' : '+'}${money(Math.abs(value))}`;
  const dateOnly = (value) => value ? String(value).slice(0, 10) : '--';
  const errorBox = el('div', '', { class: 'genie-error', role: 'alert', hidden: '' });
  const notice = el('div', '', { class: 'genie-operations-notice', role: 'status', hidden: '' });
  document.body.prepend(errorBox, notice);
  const error = (message) => {
    errorBox.textContent = message || ''; errorBox.hidden = !message;
    document.querySelectorAll('.genie-dialog-error').forEach((node) => node.remove());
    if (message && openDialog) byId(openDialog).querySelector('.modal').prepend(el('div', message, { class: 'genie-error genie-dialog-error', role: 'alert' }));
  };
  const success = (message) => { notice.textContent = message || ''; notice.hidden = !message; };
  let openDialog;
  const modal = (id, open = true) => {
    const node = byId(id); node.classList.toggle('open', open);
    node.setAttribute('role', 'dialog'); node.setAttribute('aria-modal', 'true');
    if (open) { error(''); success(''); openDialog = id; post('modal', true); setTimeout(() => node.querySelector('input:not([type="hidden"]),select,button')?.focus(), 50); }
    else { openDialog = null; post('modal', false); }
  };
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && openDialog) modal(openDialog, false); });
  document.querySelectorAll('.modal-backdrop').forEach((node) => node.addEventListener('click', (event) => { if (event.target === node) modal(node.id, false); }));
  const emptyRow = (body, count, message) => { body.replaceChildren(); const td = body.insertRow().insertCell(); td.colSpan = count; td.textContent = message; td.style.cssText = 'text-align:center;padding:24px;color:#64748b'; };
  const csv = (filename, headers, rows) => {
    const cell = (value) => `"${String(value ?? '').replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""')}"`;
    const url = URL.createObjectURL(new Blob(['\uFEFF' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    el('a', '', { href: url, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const bindOriginal = (handler) => document.querySelectorAll('[data-genie-action]').forEach((node) => {
    node.addEventListener('click', () => handler(node.dataset.genieAction, node));
    if (node.tagName !== 'BUTTON') { node.setAttribute('role', 'button'); node.tabIndex = 0; node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); node.click(); } }); }
  });
  const height = () => { const css = getComputedStyle(document.body); post('height', Math.max(300, Math.ceil(document.body.getBoundingClientRect().height + parseFloat(css.marginTop || 0) + parseFloat(css.marginBottom || 0) + 2))); };
  new ResizeObserver(height).observe(document.body);
  window.addEventListener('message', (event) => {
    const message = event.data;
    if (event.source !== parent || event.origin !== config.origin || message?.channel !== config.channel || message.frameId !== config.frameId) return;
    if (message.type === 'response') {
      const task = pending.get(message.requestId); if (!task) return; pending.delete(message.requestId);
      if (message.payload.error) task.reject(new Error(message.payload.error)); else task.resolve(message.payload.data);
    }
    if (message.type === 'init' && !initialized) { initialized = true; if (config.screen === 'plans') mountPlans(message.payload || {}); else mountAccount(message.payload || {}); }
  });

  function mountPlans(options) {
    let data; let busy = false; let selectedPlan; let reviewAction = 'switch'; let requestKey = crypto.randomUUID();
    const filters = el('div', undefined, { class: 'genie-toolbar' });
    const packageSearch = el('input', undefined, { type: 'search', placeholder: 'Search packages', 'aria-label': 'Search packages' });
    const packageCategory = el('select', undefined, { 'aria-label': 'Package category filter' }); ['All categories', 'General Fitness', 'Personal Training', 'Transformation', 'Couple / Group'].forEach((value) => packageCategory.append(el('option', value)));
    const packageDuration = el('select', undefined, { 'aria-label': 'Package duration filter' }); packageDuration.append(el('option', 'All durations', { value: '' })); [1, 2, 3, 6, 12].forEach((months) => packageDuration.append(el('option', `${months} month(s)`, { value: months })));
    filters.append(packageSearch, packageCategory, packageDuration); byId('memberPackagesGrid').before(filters);
    const historyFilters = el('div', undefined, { class: 'genie-toolbar' }); const historySearch = el('input', undefined, { type: 'search', placeholder: 'Search review history', 'aria-label': 'Search review history' }); const historyFrom = el('input', undefined, { type: 'date', 'aria-label': 'Review from date' }); const historyTo = el('input', undefined, { type: 'date', 'aria-label': 'Review to date' }); historyFilters.append(historySearch, historyFrom, historyTo); byId('billingTableBody').closest('.table-responsive').before(historyFilters);
    const tab = (id) => {
      document.querySelectorAll('.section-view').forEach((node) => node.classList.toggle('active', node.id === id));
      document.querySelectorAll('.nav-item').forEach((node) => node.classList.toggle('active', node.dataset.genieAction?.includes(`'${id}'`)));
      byId('pageTitle').textContent = { 'my-plan': 'My CRM Subscription Plan', 'member-packages': 'My Gym Member Packages', 'billing-history': 'Subscription Review History' }[id];
    };
    const quote = () => {
      const cycles = { Monthly: [1, 1], Quarterly: [3, .95], Annual: [12, .85] };
      const cycle = cycles[byId('upgradeBillingCycle').value];
      byId('upgradePayableAmount').textContent = money(Math.round((selectedPlan?.price || 0) * cycle[0] * cycle[1]));
    };
    const openUpgrade = (plan, action = 'switch') => {
      if (!plan || busy) return; selectedPlan = plan; reviewAction = action; requestKey = crypto.randomUUID();
      byId('selectedUpgradePlanId').value = plan.code; byId('upgradeSummaryBox').textContent = `${plan.name} | ${plan.tier} | Up to ${plan.memberLimit} members | ${money(plan.price)} / month`;
      quote(); modal('upgradeModal');
    };
    const editPackage = (plan) => {
      if (busy || options.permissions?.[plan ? 'edit' : 'create'] === false) return;
      byId('memberPkgModalTitle').textContent = plan ? 'Edit Gym Member Package' : 'Create Gym Membership Package';
      byId('mPkgId').value = plan?._id || ''; byId('mPkgName').value = plan?.name || '';
      byId('mPkgDuration').value = `${plan?.planMonths || 1} Month${(plan?.planMonths || 1) > 1 ? 's' : ''}`;
      byId('mPkgPrice').value = plan?.price ?? ''; byId('mPkgCategory').value = plan?.category || 'General Fitness'; byId('mPkgFeatures').value = plan?.features.join(', ') || '';
      modal('memberPkgModal');
    };
    const savePackage = async () => {
      if (busy) return;
      for (const id of ['mPkgName', 'mPkgPrice']) { byId(id).required = true; if (!byId(id).reportValidity()) return; }
      busy = true; error('');
      try {
        await request('plans.savePackage', { id: byId('mPkgId').value, name: byId('mPkgName').value, price: Number(byId('mPkgPrice').value), planMonths: parseInt(byId('mPkgDuration').value, 10), category: byId('mPkgCategory').value, features: byId('mPkgFeatures').value.split(',').map((value) => value.trim()).filter(Boolean) });
        modal('memberPkgModal', false); await load(); success('Gym package saved. It is available for member enrollment and renewal.');
      } catch (failure) { error(failure.message); } finally { busy = false; }
    };
    const saveSubscription = async () => {
      if (busy || !selectedPlan) return; busy = true; error('');
      try {
        await request('plans.subscription', { planCode: selectedPlan.code, billingCycle: byId('upgradeBillingCycle').value, action: reviewAction, requestKey });
        modal('upgradeModal', false); await load(); success('Review subscription saved. No payment was taken.');
      } catch (failure) { error(failure.message); } finally { busy = false; }
    };
    const card = (plan, gymPackage = false) => {
      const node = el('div', undefined, { class: `pkg-card${!gymPackage && data.subscription?.planCode === plan.code ? ' current-plan' : ''}` });
      const top = el('div', undefined, { class: 'pkg-top' }); const title = el('div');
      title.append(el('div', plan.name, { class: 'pkg-title' }), el('div', gymPackage ? `${plan.planMonths} month(s) | ${plan.activeEnrolled} active member(s)` : `Up to ${plan.memberLimit} members`, { class: 'pkg-loc' }));
      top.append(title, el('span', gymPackage ? plan.category : plan.tier, { class: 'badge badge-tier' }));
      node.append(top, el('div', `${money(plan.price)} / ${gymPackage ? `${plan.planMonths} month(s)` : 'month'}`, { class: 'pkg-price' }));
      const features = el('ul', undefined, { class: 'pkg-features' }); plan.features.forEach((value) => features.append(el('li', value))); node.append(features);
      const actions = el('div', undefined, { class: 'pkg-actions' }); node.append(actions);
      if (gymPackage) {
        const edit = el('button', 'Edit Package', { type: 'button', class: 'btn btn-outline btn-sm', 'aria-label': `Edit Package: ${plan.name}` }); edit.addEventListener('click', () => editPackage(plan));
        const archive = el('button', 'Archive', { type: 'button', class: 'btn btn-danger btn-sm', 'aria-label': `Archive Package: ${plan.name}` });
        edit.disabled = options.permissions?.edit === false || Boolean(plan.platformPlan); archive.disabled = options.permissions?.delete === false || Boolean(plan.platformPlan);
        if (plan.platformPlan) { edit.title = 'Managed by Super Admin'; archive.title = 'Managed by Super Admin'; }
        archive.addEventListener('click', async () => {
          if (busy || !confirm(`Archive ${plan.name}? Existing memberships and invoices will be retained.`)) return;
          busy = true; error('');
          try { await request('plans.archive', { id: plan._id }); await load(); success('Package archived. Membership and invoice history retained.'); }
          catch (failure) { error(failure.message); } finally { busy = false; }
        }); actions.append(edit, archive);
      } else {
        const current = data.subscription?.planCode === plan.code;
        const button = el('button', current ? 'Renew Review Plan' : `Review ${plan.name}`, { type: 'button', class: 'btn btn-primary btn-sm' });
        button.disabled = options.permissions?.create === false;
        button.addEventListener('click', () => openUpgrade(plan, current ? 'renew' : 'switch')); actions.append(button);
      }
      return node;
    };
    const render = () => {
      const current = data.subscription; const plan = data.catalogue.find((plan) => plan.code === current?.planCode);
      byId('statPlanName').textContent = plan?.name || 'No review plan selected'; byId('statPlanStatus').textContent = current ? 'Review only - no payment taken' : 'Choose a plan to review';
      byId('statMonthlyFee').textContent = plan ? money(plan.price) : '--'; byId('statBillingCycle').textContent = current?.billingCycle || 'Review catalogue';
      byId('statMemberUsage').textContent = `${data.activeMembers} / ${plan?.memberLimit ?? '--'}`;
      byId('statRemainingSlots').textContent = plan ? `${Math.max(0, plan.memberLimit - data.activeMembers)} member slots in review plan` : `${data.activeMembers} active members`;
      byId('statRenewalDate').textContent = dateOnly(current?.endDate);
      document.querySelector('[data-genie-action="renewCurrentPlan()"]').disabled = !current || options.permissions?.create === false;
      document.querySelector('.stats-grid .stat-card:last-child .stat-sub').textContent = 'Review schedule; no automatic charge';
      document.querySelector('.gym-admin-badge').textContent = `Branch: ${data.branch.code}`;
      byId('activePlanOverview').replaceChildren();
      const information = el('div'); information.append(el('h2', plan?.name || 'Select a CRM plan for review'), el('p', `${data.gymName} | ${data.branch.name}`, { class: 'pkg-loc' }));
      const features = el('ul', undefined, { class: 'pkg-features' }); (plan?.features || []).forEach((value) => features.append(el('li', value))); information.append(features);
      const highlight = el('div', undefined, { class: 'plan-highlight' }); highlight.append(el('strong', 'Active Member Capacity'), el('p', `${data.activeMembers} enrolled / ${plan?.memberLimit ?? '--'} proposed capacity`));
      const track = el('div', undefined, { class: 'progress-bar-bg' }); const fill = el('div', undefined, { class: 'progress-bar-fill' }); fill.style.width = `${plan ? Math.min(100, Math.round(data.activeMembers / plan.memberLimit * 100)) : 0}%`; track.append(fill); highlight.append(track, el('p', `Review expiry: ${dateOnly(current?.endDate)}`));
      byId('activePlanOverview').append(information, highlight);
      document.querySelector('#availablePlansSection .panel-title h3').textContent = 'CRM Plans for Review';
      document.querySelector('#availablePlansSection .panel-title p').textContent = `Proposed catalogue supplied for review at ${data.branch.name}.`;
      document.querySelector('#member-packages .panel-title p').textContent = `Membership packages offered at ${data.gymName} - ${data.branch.name}.`;
      byId('crmPlansGrid').replaceChildren(...data.catalogue.map((plan) => card(plan)));
      byId('memberPackagesGrid').replaceChildren(...data.packages.filter((plan) => [plan.name, plan.category, ...plan.features].join(' ').toLowerCase().includes(packageSearch.value.trim().toLowerCase()) && (packageCategory.value === 'All categories' || plan.category === packageCategory.value) && (!packageDuration.value || plan.planMonths === Number(packageDuration.value))).map((plan) => card(plan, true)));
      if (!data.packages.length) byId('memberPackagesGrid').append(el('p', 'No gym membership packages yet.'));
      else if (!byId('memberPackagesGrid').children.length) byId('memberPackagesGrid').append(el('p', 'No packages match the selected filters.'));
      const history = byId('billingTableBody'); history.replaceChildren();
      if (!data.history.length) emptyRow(history, 6, 'No CRM subscription review changes yet.');
      data.history.filter((entry) => [entry.reference, entry.planName, entry.billingCycle].join(' ').toLowerCase().includes(historySearch.value.trim().toLowerCase()) && (!historyFrom.value || dateOnly(entry.createdAt) >= historyFrom.value) && (!historyTo.value || dateOnly(entry.createdAt) <= historyTo.value)).forEach((entry) => { const row = history.insertRow(); [entry.reference, dateOnly(entry.createdAt), entry.planName, entry.billingCycle, money(entry.quotedAmount), 'Review - no payment'].forEach((value) => { row.insertCell().textContent = value; }); });
    };
    async function load() { data = await request('plans.load'); render(); }
    const review = el('div', 'CRM pricing and features are a review catalogue from the uploaded screen. No payment is taken and no paid invoice is issued.', { class: 'genie-operations-notice' }); notice.after(review);
    byId('upgradeModal').querySelector('.modal-header h3').textContent = 'Confirm Review Subscription';
    byId('upgradePayableAmount').previousElementSibling.textContent = 'Review Quote (tax not configured)';
    byId('upgradeModal').querySelector('.btn-success').textContent = 'Confirm Review Plan';
    document.querySelectorAll('#billing-history th')[4].textContent = 'Review Quote';
    document.querySelectorAll('#billing-history th')[0].textContent = 'Review ID';
    document.querySelectorAll('.nav-item')[2].textContent = 'Subscription Review History';
    document.querySelector('#my-plan .panel-title h3').textContent = 'Current Review Subscription';
    document.querySelector('#my-plan .panel-title p').textContent = 'Proposed subscription, member capacity and review schedule.';
    document.querySelector('#billing-history .panel-title h3').textContent = 'Subscription Review History'; document.querySelector('#billing-history .panel-title p').textContent = 'Saved review renewals and plan changes.';
    byId('mPkgName').maxLength = 150; byId('mPkgPrice').min = '0'; byId('mPkgPrice').step = '0.01'; byId('mPkgFeatures').maxLength = 6000;
    byId('mPkgDuration').append(el('option', '2 Months', { value: '2 Months' }));
    byId('upgradeBillingCycle').addEventListener('change', quote);
    document.querySelector('[data-genie-action="openMemberPkgModal()"]').disabled = options.permissions?.create === false;
    [packageSearch, packageCategory, packageDuration, historySearch, historyFrom, historyTo].forEach((input) => input.addEventListener(input.type === 'search' ? 'input' : 'change', () => { if (data) render(); }));
    bindOriginal((action) => {
      const target = action.match(/^switchTab\('([^']+)'/); if (target) { tab(target[1]); return; }
      if (action.startsWith('closeModal')) { modal(action.includes('upgradeModal') ? 'upgradeModal' : 'memberPkgModal', false); return; }
      if (action.startsWith('openMemberPkgModal')) { editPackage(); return; }
      if (action === 'saveMemberPackage()') { savePackage(); return; }
      if (action === 'confirmPlanUpgrade()') { saveSubscription(); return; }
      if (action === 'renewCurrentPlan()') { openUpgrade(data?.catalogue.find((plan) => plan.code === data.subscription?.planCode), 'renew'); return; }
      if (action.includes('availablePlansSection')) byId('availablePlansSection').scrollIntoView({ behavior: 'smooth' });
    });
    load().catch((failure) => error(failure.message));
  }

  function mountAccount(options) {
    let data; let busy = false; let requestKey = crypto.randomUUID(); let transactions = []; let reportRows = [];
    const tab = (name) => {
      ['wallets', 'branches', 'transactions', 'reports'].forEach((id) => byId(`tab-${id}`).classList.toggle('hidden', id !== name));
      document.querySelectorAll('.tab-btn').forEach((button) => button.classList.toggle('active', button.dataset.tab === name));
    };
    const selectedBranches = () => data.branches.filter((branch) => byId('branchFilter').value === 'ALL' || String(branch._id) === byId('branchFilter').value);
    const rowsInPeriod = (rows, from, to) => {
      if (from && to && from > to) { error('From date must be on or before To date.'); return []; }
      return rows.filter((entry) => (!from || entry.day >= from) && (!to || entry.day <= to));
    };
    const selectedTransactions = () => { const ids = selectedBranches().map((branch) => String(branch._id)); return data.transactions.filter((entry) => ids.includes(String(entry.branch))); };
    const branchName = (id) => data.branches.find((branch) => String(branch._id) === String(id))?.name || '--';
    const stat = (title, value, detail = '') => { const node = el('div', undefined, { class: 'stat-box' }); node.append(el('div', title, { class: 'stat-title' }), el('div', value, { class: 'stat-val' }), el('div', detail, { class: 'stat-sub' })); return node; };
    const openTransaction = (category, branch) => {
      if (!data?.canOperate || options.permissions?.create === false || busy) return; requestKey = crypto.randomUUID();
      byId('modalBranch').replaceChildren(...data.branches.map((branch) => el('option', `${branch.name} (${money(branch.balance)})`, { value: branch._id })));
      if (branch) byId('modalBranch').value = branch;
      byId('modalType').value = category; byId('modalAmount').value = ''; byId('modalNote').value = '';
      byId('modalTitle').textContent = category === 'Prepaid Recharge' ? 'Record Confirmed Wallet Recharge' : 'Record Paid Gym Activity';
      byId('modalDesc').textContent = 'Manual ledger record. No external payment is processed. Enter the received-payment or activity reference.';
      modal('actionModal');
    };
    const record = async () => {
      if (busy) return; for (const id of ['modalAmount', 'modalNote']) { byId(id).required = true; if (!byId(id).reportValidity()) return; }
      busy = true; error(''); const button = byId('actionModal').querySelector('.btn-primary'); button.disabled = true;
      try {
        await request('account.record', { branch: byId('modalBranch').value, amount: Number(byId('modalAmount').value), category: byId('modalType').value, description: byId('modalNote').value, requestKey });
        modal('actionModal', false); await load(); success('Manual wallet entry recorded. No external payment was processed.');
      } catch (failure) { error(failure.message); } finally { busy = false; button.disabled = false; }
    };
    const history = (branch) => { byId('branchFilter').value = branch; tab('transactions'); render(); };
    const renderWallets = () => {
      const branches = selectedBranches(); const entries = selectedTransactions();
      const sum = (category) => entries.filter((entry) => entry.category === category).reduce((sum, entry) => sum + entry.amount, 0);
      byId('summaryStats').replaceChildren(stat('Total Prepaid Balance', money(branches.reduce((sum, branch) => sum + Number(branch.balance || 0), 0)), `${branches.length} assigned branch(es)`), stat('Recorded Recharges', money(sum('Prepaid Recharge'))), stat('Paid Activity Deductions', money(sum('Paid Activity Deduction'))), stat('Admin Credits & Refunds', money(sum('Super Admin Bonus') + sum('Refund'))));
      byId('walletCards').replaceChildren();
      branches.forEach((branch, index) => {
        const card = el('div', undefined, { class: `wallet-card${index === 0 ? ' featured' : ''}` });
        const top = el('div', undefined, { class: 'wallet-top' }); const title = el('div'); title.append(el('strong', branch.name), el('p', `Manager: ${branch.manager || 'Not assigned'}`, { class: 'muted' })); top.append(title, el('span', branch.code, { class: 'branch-pill' }));
        card.append(top, el('div', 'Available Prepaid Wallet', { class: 'balance-label muted' }), el('div', money(branch.balance), { class: 'balance-amount' }));
        const actions = el('div', undefined, { class: 'wallet-actions' });
        const recharge = el('button', '+ Record Recharge', { type: 'button', class: 'btn btn-success', 'aria-label': `Recharge ${branch.name}` }); recharge.addEventListener('click', () => openTransaction('Prepaid Recharge', branch._id));
        recharge.disabled = options.permissions?.create === false;
        const ledger = el('button', 'Ledger History', { type: 'button', class: 'btn btn-outline', 'aria-label': `Ledger ${branch.name}` }); ledger.addEventListener('click', () => history(branch._id));
        actions.append(recharge, ledger); card.append(actions); byId('walletCards').append(card);
      });
    };
    const renderBranches = () => {
      const body = byId('branchTableBody'); body.replaceChildren();
      selectedBranches().forEach((branch) => {
        const row = body.insertRow(); [branch.code, branch.name, branch.location || '--', branch.manager || 'Not assigned', dateOnly(branch.createdAt), 'Assigned', branch.balance == null ? '--' : money(branch.balance)].forEach((value) => { row.insertCell().textContent = value; });
        const actions = row.insertCell();
        if (data.canOperate) for (const [label, action] of [['Recharge', () => openTransaction('Prepaid Recharge', branch._id)], ['Ledger', () => history(branch._id)]]) { const button = el('button', label, { type: 'button', class: 'btn btn-outline' }); button.addEventListener('click', action); actions.append(button); }
      });
    };
    const renderTransactions = () => {
      const query = byId('searchTx').value.toLowerCase().trim(); const type = byId('typeFilter').value;
      transactions = rowsInPeriod(selectedTransactions(), byId('dateFrom').value, byId('dateTo').value).filter((entry) => (type === 'ALL' || entry.category === type) && [entry.referenceId, entry.description, entry.actorName, entry.category].join(' ').toLowerCase().includes(query));
      const body = byId('txTableBody'); body.replaceChildren();
      if (!transactions.length) emptyRow(body, 8, 'No matching wallet transactions found.');
      transactions.forEach((entry) => { const row = body.insertRow(); [entry.day, entry.referenceId || entry._id, branchName(entry.branch), entry.category, entry.description || '--', entry.actorName || 'Not recorded', signed(entry.signedAmount), money(entry.balanceAfter)].forEach((value) => { row.insertCell().textContent = value; }); });
    };
    const renderReports = () => {
      const entries = rowsInPeriod(selectedTransactions(), byId('repFrom').value, byId('repTo').value); const groups = new Map(); const daily = new Map();
      entries.forEach((entry) => {
        const key = `${entry.day}:${entry.branch}`; const row = groups.get(key) || { day: entry.day, branch: entry.branch, recharge: 0, debit: 0, adjustment: 0, count: 0 };
        if (entry.category === 'Prepaid Recharge') row.recharge += entry.amount; else if (entry.type === 'debit') row.debit += entry.amount; else row.adjustment += entry.amount;
        row.count++; groups.set(key, row); daily.set(entry.day, (daily.get(entry.day) || 0) + entry.signedAmount);
      });
      reportRows = [...groups.values()].sort((a, b) => b.day.localeCompare(a.day)); const net = entries.reduce((sum, entry) => sum + entry.signedAmount, 0);
      byId('reportKpis').replaceChildren(stat('Report Days Covered', `${daily.size} Days`), stat('Total Ledger Entries', entries.length), stat('Net Period Wallet Flow', signed(net)));
      const chart = byId('dailyChart'); chart.replaceChildren(); const maximum = Math.max(1, ...[...daily.values()].map(Math.abs));
      [...daily.entries()].sort(([a], [b]) => a.localeCompare(b)).forEach(([day, value]) => {
        const column = el('div', undefined, { class: 'bar-col' }); const bar = el('div', undefined, { class: 'bar-fill' }); bar.style.height = `${Math.max(2, Math.abs(value) / maximum * 100)}px`; bar.style.background = value < 0 ? '#dc2626' : '#16a34a';
        column.append(el('div', signed(value), { class: 'bar-val' }), bar, el('div', day.slice(5), { class: 'bar-lbl' })); chart.append(column);
      });
      if (!daily.size) chart.append(el('p', 'No activity in selected date range.'));
      const body = byId('reportTableBody'); body.replaceChildren();
      if (!reportRows.length) emptyRow(body, 7, 'No report rows for selected filters.');
      reportRows.forEach((entry) => { const row = body.insertRow(); [entry.day, branchName(entry.branch), money(entry.recharge), money(entry.debit), money(entry.adjustment), signed(entry.recharge + entry.adjustment - entry.debit), entry.count].forEach((value) => { row.insertCell().textContent = value; }); });
    };
    function render() { if (!data) return; error(''); renderWallets(); renderBranches(); renderTransactions(); renderReports(); }
    async function load() {
      const previous = byId('branchFilter').value; data = await request('account.load');
      const filter = byId('branchFilter'); filter.replaceChildren(el('option', 'All Assigned Branches', { value: 'ALL' }), ...data.branches.map((branch) => el('option', branch.name, { value: branch._id })));
      if ([...filter.options].some((option) => option.value === previous)) filter.value = previous;
      byId('roleSelector').replaceChildren(el('option', `${data.role === 'owner' ? 'Owner' : 'Team'}: ${data.actorName}`, { value: data.role })); byId('roleSelector').disabled = true; byId('roleSelector').title = 'Authenticated account';
      document.querySelector('.role-pill').textContent = data.role === 'owner' ? 'Gym Owner Console' : 'Team Console';
      document.querySelectorAll('[data-genie-action^="openModal"]').forEach((button) => { button.disabled = options.permissions?.create === false; });
      document.querySelector('.policy-banner > span').textContent = `${data.role === 'owner' ? 'Owner' : 'Team'} access: ${data.branches.length} assigned branch(es). ${data.canOperate ? 'Wallet records are manual; no external payment is processed.' : 'Branch directory access only.'}`;
      const subtitles = document.querySelectorAll('.link-card > div > div:last-child');
      if (subtitles.length >= 3) { subtitles[0].textContent = `${data.branches.length} assigned branches`; subtitles[1].textContent = `${data.teamCount} active team accounts`; subtitles[2].textContent = `${data.memberCount} registered members`; }
      if (options.directoryOnly || !data.canOperate) {
        document.querySelectorAll('.tab-btn').forEach((button) => { button.hidden = button.dataset.tab !== 'branches'; });
        document.querySelectorAll('[data-genie-action^="openModal"]').forEach((button) => { button.hidden = true; }); tab('branches');
      }
      render();
    }
    byId('modalAmount').step = '0.01'; byId('modalAmount').min = '0.01'; byId('modalNote').maxLength = 500;
    byId('modalBranch').setAttribute('aria-label', 'Assigned Gym Branch'); byId('branchFilter').setAttribute('aria-label', 'Account Branch Filter');
    ['searchTx', 'typeFilter', 'dateFrom', 'dateTo', 'repFrom', 'repTo'].forEach((id) => byId(id).addEventListener(id === 'searchTx' ? 'input' : 'change', render)); byId('branchFilter').addEventListener('change', render);
    bindOriginal((action) => {
      const target = action.match(/^switchTab\('([^']+)'/); if (target) { tab(target[1]); render(); return; }
      if (action.startsWith('openModal')) { openTransaction(action.includes('deduct') ? 'Paid Activity Deduction' : 'Prepaid Recharge'); return; }
      if (action === 'closeModal()') { modal('actionModal', false); return; }
      if (action === 'submitTransaction()') { record(); return; }
      if (action.startsWith('navigateModule')) { request('navigate', { module: action.includes('Employee Master') ? 'team' : 'members' }).catch((failure) => error(failure.message)); return; }
      if (action === 'resetFilters()') { byId('searchTx').value = ''; byId('typeFilter').value = 'ALL'; byId('dateFrom').value = ''; byId('dateTo').value = ''; render(); return; }
      if (action.startsWith('exportCSV')) {
        if (action.includes('transactions')) csv('gym-wallet-history.csv', ['Date', 'Reference', 'Branch', 'Type', 'Description', 'Recorded By', 'Amount', 'Balance'], transactions.map((entry) => [entry.day, entry.referenceId || entry._id, branchName(entry.branch), entry.category, entry.description, entry.actorName, entry.signedAmount, entry.balanceAfter]));
        else csv('gym-wallet-daywise.csv', ['Date', 'Branch', 'Recharges', 'Deductions', 'Admin Credits / Refunds', 'Net', 'Transactions'], reportRows.map((entry) => [entry.day, branchName(entry.branch), entry.recharge, entry.debit, entry.adjustment, entry.recharge + entry.adjustment - entry.debit, entry.count]));
      }
    });
    document.querySelector('[data-genie-action="openModal(\'deduct\')"]').textContent = 'Record Paid Activity Deduction';
    document.querySelector('[data-genie-action="openModal(\'recharge\')"]').textContent = '+ Record Recharge';
    load().catch((failure) => error(failure.message));
  }
  post('ready');
}
