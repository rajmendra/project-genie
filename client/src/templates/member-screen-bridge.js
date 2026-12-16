export function mountUploadedScreen() {
  const config = JSON.parse(document.getElementById('genie-screen-config').textContent);
  const pending = new Map();
  let requestNumber = 0;
  let initialized = false;
  const byId = (id) => document.getElementById(id);
  const send = (type, payload, extra = {}) => window.parent.postMessage({ channel: config.channel, frameId: config.frameId, type, payload, ...extra }, config.origin);
  const request = (action, payload = {}) => new Promise((resolve, reject) => {
    const requestId = ++requestNumber;
    pending.set(requestId, { resolve, reject });
    send('request', payload, { action, requestId });
  });
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dateOnly = (value) => value ? String(value).slice(0, 10) : '';
  const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0));
  const nameOf = (member) => `${member.name} ${member.surname || ''}`.trim();
  const addMonths = (value, months) => {
    if (!value) return '';
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(date.getTime())) return '';
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + Number(months));
    date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
    return date.toISOString().slice(0, 10);
  };
  const element = (tag, text, attributes = {}) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  };
  const errorBox = element('div', '', { class: 'genie-error', role: 'alert', hidden: '' });
  const errorAt = (container, message) => {
    if (!errorBox.parentNode) container.prepend(errorBox);
    errorBox.textContent = message || '';
    errorBox.hidden = !message;
    if (message) errorBox.scrollIntoView({ block: 'nearest' });
  };
  const height = () => {
    const style = getComputedStyle(document.body);
    send('height', Math.max(260, Math.ceil(document.body.getBoundingClientRect().height + parseFloat(style.marginTop || 0) + parseFloat(style.marginBottom || 0) + 2)));
  };
  new ResizeObserver(height).observe(document.body);
  window.addEventListener('load', height);
  window.addEventListener('message', (event) => {
    const message = event.data;
    if (event.source !== window.parent || event.origin !== config.origin || message?.channel !== config.channel || message.frameId !== config.frameId) return;
    if (message.type === 'response') {
      const operation = pending.get(message.requestId);
      if (!operation) return;
      pending.delete(message.requestId);
      if (message.payload.error) operation.reject(new Error(message.payload.error));
      else operation.resolve(message.payload.data);
    }
    if (message.type === 'init' && !initialized) {
      initialized = true;
      if (config.screen === 'form') mountForm(message.payload || {});
      if (config.screen === 'list') mountList(message.payload || {});
      if (config.screen === 'billing') mountBilling(message.payload || {});
      height();
    }
  });

  function packagePicker(container, onSelect) {
    const group = element('div'); group.style.cssText = 'margin:0 0 16px;grid-column:1/-1'; group.hidden = true;
    const label = element('label', 'Gym Membership Package', { for: 'gymPackage' }); label.style.cssText = 'display:block;margin-bottom:6px;font-size:14px;font-weight:600';
    const select = element('select', undefined, { id: 'gymPackage' }); select.style.cssText = 'width:100%;padding:10px;border:1px solid #d1d5db;border-radius:6px;background:white';
    select.append(element('option', 'Custom membership', { value: '' })); group.append(label, select);
    if (container.firstElementChild?.tagName === 'H3') container.firstElementChild.after(group); else container.prepend(group);
    let packages = [];
    let branchFilter = '';
    const renderPackages = () => {
      const choices = packages.filter((plan) => !branchFilter || String(plan.branch?._id || plan.branch) === branchFilter);
      select.replaceChildren(element('option', 'Custom membership', { value: '' }));
      for (const plan of choices) select.append(element('option', `${plan.name} | ${plan.planMonths} month(s) | ${money(plan.price)}`, { value: plan._id }));
      group.hidden = !choices.length;
    };
    select.filterBranch = (id) => { branchFilter = String(id?._id || id || ''); renderPackages(); };
    select.addEventListener('change', () => onSelect(packages.find((plan) => plan._id === select.value)));
    request('packages.list').then((data) => {
      packages = data;
      renderPackages();
    }).catch(() => {});
    return select;
  }

  function mountForm(options) {
    const form = byId('addMemberForm');
    const membership = options.membership || {};
    const details = options.details || {};
    const submit = form.querySelector('button[type="submit"]');
    const canSave = options.permissions?.[options.edit ? 'edit' : 'create'] !== false; submit.disabled = !canSave;
    byId('planType').append(element('option', 'Custom dates', { value: 'custom' }));
    const paymentGroup = element('div'); const paymentLabel = element('label', 'Payment Mode', { for: 'paymentMode' }); paymentLabel.className = 'block text-sm font-medium text-gray-700 mb-1';
    const paymentMode = element('select', undefined, { id: 'paymentMode', class: 'w-full border border-gray-300 rounded-md p-2.5 bg-white' });
    ['Cash', 'UPI', 'Card', 'Bank Transfer'].forEach((mode) => paymentMode.append(element('option', mode))); paymentMode.value = membership.paymentMode || 'Cash'; paymentGroup.append(paymentLabel, paymentMode); form.querySelectorAll('section')[2].querySelector('.grid').append(paymentGroup);
    Object.keys(details).forEach((key) => { if (byId(key)) byId(key).value = details[key] || ''; });
    byId('startDate').value = dateOnly(membership.startDate) || today();
    byId('planType').value = membership.planType === 'custom' ? 'custom' : membership.planMonths || 1;
    byId('totalAmount').value = membership.totalAmount ?? '';
    byId('paidAmount').value = membership.paidAmount ?? '';
    byId('paymentEstimatedDate').value = dateOnly(membership.paymentEstimatedDate);
    byId('startDate').required = true;
    for (const id of ['totalAmount', 'paidAmount']) byId(id).step = '0.01';
    for (const id of ['name', 'surname', 'documentRef']) byId(id).maxLength = 120;
    byId('address').maxLength = 1000;
    byId('pinCode').maxLength = 20;
    const balance = () => {
      const total = Number(byId('totalAmount').value || 0);
      const paid = Number(byId('paidAmount').value || 0);
      byId('paidAmount').max = total;
      byId('paidAmount').setCustomValidity(paid > total ? 'Paid amount cannot exceed the total amount.' : '');
      byId('balanceDue').value = Math.max(total - Number(options.edit ? membership.discount || 0 : 0) - paid, 0).toFixed(2);
    };
    const dates = () => {
      const custom = byId('planType').value === 'custom'; byId('endDate').readOnly = !custom; byId('endDate').required = custom; byId('endDate').min = byId('startDate').value;
      document.querySelector('label[for="endDate"]').textContent = custom ? 'End Date' : 'End Date (Auto)';
      if (!custom) byId('endDate').value = addMonths(byId('startDate').value, byId('planType').value);
    };
    const same = byId('isWhatsAppSame');
    same.checked = Boolean(details.phoneNumber) && details.phoneNumber === details.whatsappNumber;
    byId('whatsappNumber').readOnly = same.checked;
    byId('whatsappNumber').classList.toggle('bg-gray-100', same.checked);
    same.addEventListener('change', () => {
      byId('whatsappNumber').value = same.checked ? byId('phoneNumber').value : '';
      byId('whatsappNumber').readOnly = same.checked;
      byId('whatsappNumber').classList.toggle('bg-gray-100', same.checked);
    });
    byId('phoneNumber').addEventListener('input', () => { if (same.checked) byId('whatsappNumber').value = byId('phoneNumber').value; });
    for (const id of ['startDate', 'planType']) byId(id).addEventListener('change', dates);
    byId('isPaidFull').addEventListener('change', () => {
      const checked = byId('isPaidFull').checked;
      if (checked) byId('paidAmount').value = byId('totalAmount').value;
      byId('paidAmount').readOnly = checked;
      byId('paidAmount').classList.toggle('bg-gray-100', checked);
      balance();
    });
    byId('totalAmount').addEventListener('input', () => {
      if (byId('isPaidFull').checked) byId('paidAmount').value = byId('totalAmount').value;
      balance();
    });
    byId('paidAmount').addEventListener('input', balance);
    let selectedPackage;
    if (!options.edit) packagePicker(form.querySelectorAll('section')[1].querySelector('.grid'), (plan) => {
      selectedPackage = plan;
      byId('planType').disabled = Boolean(plan); byId('totalAmount').readOnly = Boolean(plan);
      if (plan) { byId('planType').value = plan.planMonths; byId('totalAmount').value = plan.price; if (byId('isPaidFull').checked) byId('paidAmount').value = plan.price; }
      dates(); balance();
    });
    if (options.edit) {
      document.querySelector('h2').textContent = 'Edit Member Details';
      document.querySelector('h2 + p').textContent = '';
      submit.textContent = 'Save Changes';
      form.querySelectorAll('section').forEach((section, index) => {
        if (index > 0) section.querySelectorAll('input,select').forEach((input) => { input.disabled = true; });
      });
    }
    dates();
    if (membership.endDate) byId('endDate').value = dateOnly(membership.endDate);
    balance();
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      balance();
      if (!canSave || !form.reportValidity()) return;
      errorAt(form, '');
      submit.disabled = true;
      const original = submit.textContent;
      submit.textContent = 'Saving...';
      try {
        const payload = Object.fromEntries(['name', 'surname', 'phoneNumber', 'whatsappNumber', 'email', 'documentRef', 'address', 'pinCode', 'startDate', 'paymentEstimatedDate'].map((id) => [id, byId(id).value]));
        payload.planMonths = byId('planType').value === 'custom' ? 'custom' : Number(byId('planType').value);
        payload.planType = byId('planType').value === 'custom' ? 'custom' : 'calendar'; payload.endDate = byId('endDate').value; payload.paymentMode = paymentMode.value;
        payload.totalAmount = Number(byId('totalAmount').value || 0);
        payload.paidAmount = Number(byId('paidAmount').value || 0);
        if (selectedPackage) payload.packageId = selectedPackage._id;
        await request('member.save', payload);
      } catch (error) { errorAt(form, error.message); }
      finally { submit.disabled = !canSave; submit.textContent = original; }
    });
  }

  function mountList(options) {
    const container = document.querySelector('.table-container');
    const table = container.querySelector('table');
    const body = table.querySelector('tbody');
    const scroll = element('div', undefined, { class: 'genie-table-scroll' });
    table.before(scroll);
    scroll.append(table);
    const toolbar = element('div', undefined, { class: 'genie-toolbar' });
    const search = element('input', undefined, { type: 'search', placeholder: 'Search members', 'aria-label': 'Search members' });
    const status = element('select', undefined, { 'aria-label': 'Membership status' });
    const payment = element('select', undefined, { 'aria-label': 'Payment mode filter' }); ['All payments', 'Cash', 'UPI', 'Card', 'Bank Transfer'].forEach((value) => payment.append(element('option', value)));
    const from = element('input', undefined, { type: 'date', 'aria-label': 'Membership from date' }); const to = element('input', undefined, { type: 'date', 'aria-label': 'Membership to date' });
    const paymentHead = element('th', 'Payment mode'); table.querySelector('thead tr th:last-child').before(paymentHead);
    ['All', 'Active', 'Upcoming', 'Expired', 'Balance Due'].forEach((value) => status.append(element('option', value)));
    const refresh = element('button', 'Refresh', { type: 'button' });
    const download = element('button', 'Export CSV', { type: 'button' });
    toolbar.append(search, status, payment, from, to, refresh, download);
    scroll.before(toolbar);
    let members = [];
    let visible = [];
    const message = (text) => {
      body.replaceChildren();
      const row = body.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 7;
      cell.textContent = text;
      cell.setAttribute('role', 'status');
    };
    const render = () => {
      const term = search.value.toLowerCase().trim();
      visible = members.filter((member) => [nameOf(member), member.memberCode, member.phoneNumber, member.whatsappNumber, member.email].join(' ').toLowerCase().includes(term)
        && (status.value === 'All' || member.membershipStatus === status.value || (status.value === 'Balance Due' && member.balanceAmount > 0))
        && (payment.value === 'All payments' || member.currentAdmission?.paymentMode === payment.value)
        && (!from.value || dateOnly(member.currentAdmission?.startDate) >= from.value) && (!to.value || dateOnly(member.currentAdmission?.startDate) <= to.value));
      body.replaceChildren();
      if (!visible.length) { message(members.length ? 'No matching members' : 'No members yet'); return; }
      visible.forEach((member) => {
        const row = body.insertRow();
        const name = row.insertCell();
        const link = element('a', nameOf(member), { href: `/member-master/${member._id}`, class: 'genie-member-link' });
        link.addEventListener('click', (event) => { event.preventDefault(); request('member.view', { id: member._id }); });
        name.append(link, element('span', member.memberCode, { class: 'genie-member-id' }));
        const membership = member.activeMembership || member.currentAdmission;
        [member.phoneNumber || '--', member.whatsappNumber || '--', dateOnly(membership?.startDate) || '--', dateOnly(membership?.endDate) || '--'].forEach((value) => { row.insertCell().textContent = value; });
        row.insertCell().textContent = member.currentAdmission?.paymentMode || '--';
        const actionCell = row.insertCell();
        const actions = element('div', undefined, { class: 'action-buttons' });
        actionCell.append(actions);
        for (const [label, className, action] of [['Edit Details', 'btn btn-edit', 'member.edit'], ['Renew', 'btn btn-renew', 'member.renew']]) {
          const button = element('button', label, { type: 'button', class: className, 'aria-label': `${label}: ${nameOf(member)}` });
          button.disabled = options.permissions?.[action === 'member.edit' ? 'edit' : 'create'] === false;
          button.addEventListener('click', () => request(action, { id: member._id }));
          actions.append(button);
        }
      });
    };
    const load = async () => {
      errorAt(container, ''); message('Loading members...'); refresh.disabled = true;
      try { members = await request('members.list'); render(); }
      catch (error) { message('Unable to load members.'); errorAt(container, error.message); }
      finally { refresh.disabled = false; }
    };
    search.addEventListener('input', render);
    status.addEventListener('change', render);
    for (const input of [payment, from, to]) input.addEventListener('change', render);
    refresh.addEventListener('click', load);
    download.addEventListener('click', () => {
      const cell = (value) => `"${String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`;
      const rows = [['Member ID', 'Name', 'Contact Number', 'WhatsApp Number', 'Membership Starts Date', 'Membership Expiry Date', 'Balance Due', 'Payment Mode'], ...visible.map((member) => {
        const membership = member.activeMembership || member.currentAdmission;
        return [member.memberCode, nameOf(member), member.phoneNumber, member.whatsappNumber, dateOnly(membership?.startDate), dateOnly(membership?.endDate), member.balanceAmount, member.currentAdmission?.paymentMode];
      })];
      const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const link = element('a', '', { href: url, download: 'genie-members.csv' });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    load();
  }

  function mountBilling(options) {
    const container = document.querySelector('.billing-container');
    const result = byId('memberResult');
    const fetchButton = document.querySelector('.fetch-btn');
    const [paymentButton, renewalButton] = document.querySelector('.btn-group').querySelectorAll('button');
    const financialTitle = Array.from(container.querySelectorAll('.section-title')).at(-1);
    const renewal = element('div', undefined, { class: 'genie-renewal', hidden: '' });
    renewal.append(element('h3', 'Membership Renewal'));
    const makeField = (label, id, tag, type) => {
      const group = element('div', undefined, { class: 'form-group' });
      const input = element(tag, undefined, { id, ...(type ? { type } : {}) });
      group.append(element('label', label, { for: id }), input);
      return { group, input };
    };
    const plan = makeField('Plan Type', 'billingPlanType', 'select');
    [[1, '1 Month'], [2, '2 Months'], [3, 'Quarter (3 Months)'], [6, 'Half Year (6 Months)'], [12, 'Annual (12 Months)'], ['custom', 'Custom dates']].forEach(([value, label]) => plan.input.append(element('option', label, { value })));
    const start = makeField('Start Date', 'billingStartDate', 'input', 'date');
    const end = makeField('End Date (Auto)', 'billingEndDate', 'input', 'date');
    end.input.readOnly = true;
    renewal.append(plan.group, start.group, end.group);
    financialTitle.before(renewal);
    const membershipSelect = makeField('Membership', 'billingMembership', 'select');
    membershipSelect.group.hidden = true;
    financialTitle.after(membershipSelect.group);
    const paidNote = element('p', '', { class: 'genie-payment-note' });
    byId('paidAmount').after(paidNote);
    const paymentOptions = element('details');
    paymentOptions.style.marginTop = '15px';
    paymentOptions.append(element('summary', 'Payment Options'));
    const paymentMode = makeField('Payment Mode', 'billingPaymentMode', 'select');
    ['Cash', 'UPI', 'Card', 'Bank Transfer'].forEach((mode) => paymentMode.input.append(element('option', mode)));
    paymentMode.input.style.cssText = 'width:100%;padding:8px;border:1px solid #ccc;border-radius:4px;margin-top:6px;background:white';
    const remark = makeField('Payment Remark', 'billingPaymentRemark', 'input', 'text');
    remark.input.maxLength = 500;
    paymentOptions.append(paymentMode.group, remark.group);
    document.querySelector('.btn-group').before(paymentOptions);
    let data = null;
    let mode = 'payment';
    let saving = false;
    let requestKey = crypto.randomUUID();
    let outstanding = [];
    const amountInput = byId('paidAmount');
    const totalInput = byId('totalAmount');
    const dueInput = byId('dueAmount');
    const dueDate = byId('dueDate');
    for (const input of [amountInput, totalInput]) { input.min = 0; input.step = '0.01'; }
    const admission = () => outstanding.find((item) => item._id === membershipSelect.input.value);
    const balance = () => {
      const current = admission();
      const total = mode === 'renew' ? Number(totalInput.value || 0) : Number(current?.balanceAmount || 0);
      const paid = Number(amountInput.value || 0);
      dueInput.value = Math.max(total - paid, 0).toFixed(2);
      amountInput.max = total;
      amountInput.setCustomValidity(paid > total ? 'Payment cannot exceed the outstanding amount.' : '');
    };
    const dates = () => { const custom = plan.input.value === 'custom'; end.input.readOnly = !custom; end.input.required = custom; end.input.min = start.input.value; end.group.querySelector('label').textContent = custom ? 'End Date' : 'End Date (Auto)'; if (!custom) end.input.value = addMonths(start.input.value, plan.input.value); };
    let selectedPackage;
    const picker = packagePicker(renewal, (choice) => {
      selectedPackage = choice;
      plan.input.disabled = Boolean(choice); totalInput.readOnly = Boolean(choice);
      if (choice) { plan.input.value = choice.planMonths; totalInput.value = choice.price; }
      dates(); balance();
    });
    const buttons = () => {
      paymentButton.disabled = options.permissions?.create === false || saving || !data || (mode === 'payment' && !outstanding.length);
      renewalButton.disabled = options.permissions?.create === false || saving || !data;
      paymentButton.textContent = mode === 'payment' && admission()?.paidAmount > 0 ? 'Process Due Payment' : 'Process Initial Payment';
      if (saving) (mode === 'renew' ? renewalButton : paymentButton).textContent = 'Processing...';
      else renewalButton.textContent = 'Process Renewal';
    };
    const paymentPeriod = () => {
      const current = admission();
      totalInput.value = current ? Number(current.totalAmount) - Number(current.discount || 0) : 0;
      totalInput.readOnly = true;
      amountInput.value = '';
      amountInput.min = '0.01';
      dueDate.value = dateOnly(current?.paymentEstimatedDate);
      paidNote.textContent = current ? `Already paid: ${money(current.paidAmount)}` : 'All membership payments are settled.';
      membershipSelect.group.hidden = outstanding.length < 2;
      for (const input of [amountInput, dueDate]) input.disabled = !current;
      balance(); buttons();
    };
    const selectMode = (next) => {
      if (!data || saving) return;
      mode = next;
      selectedPackage = null; picker.value = ''; plan.input.disabled = false;
      errorAt(container, '');
      renewal.hidden = mode !== 'renew';
      financialTitle.textContent = mode === 'renew' ? 'Financial Details (Renewal)' : 'Financial Details';
      if (mode === 'payment') paymentPeriod();
      else {
        const current = data.member.currentAdmission;
        plan.input.value = current?.planType === 'custom' ? 'custom' : current?.planMonths || 1;
        start.input.min = dateOnly(current?.endDate);
        start.input.value = dateOnly(current?.endDate) > today() ? dateOnly(current.endDate) : today();
        totalInput.value = current?.totalAmount ?? '';
        totalInput.readOnly = false;
        amountInput.disabled = false; dueDate.disabled = false;
        amountInput.value = ''; amountInput.min = '0';
        dueDate.value = ''; paidNote.textContent = '';
        membershipSelect.group.hidden = true;
        dates(); balance(); buttons();
      }
    };
    const showMember = (next, initialMode) => {
      data = next;
      picker.filterBranch(data.member.branch);
      totalInput.disabled = false;
      outstanding = data.memberships.filter((item) => item.balanceAmount > 0).reverse();
      membershipSelect.input.replaceChildren();
      outstanding.forEach((item) => membershipSelect.input.append(element('option', `${dateOnly(item.startDate)} to ${dateOnly(item.endDate)} | Due ${money(item.balanceAmount)}`, { value: item._id })));
      byId('memberId').value = data.member.memberCode;
      byId('memberName').value = nameOf(data.member);
      result.replaceChildren();
      const link = element('a', nameOf(data.member), { href: `/member-master/${data.member._id}` });
      link.addEventListener('click', (event) => { event.preventDefault(); request('member.view', { id: data.member._id }); });
      result.append(link, document.createTextNode(` | ${data.member.memberCode} | Total Balance Due: ${money(data.memberships.reduce((sum, item) => sum + item.balanceAmount, 0))}`));
      selectMode(initialMode || 'payment');
    };
    const fetchDetails = async () => {
      if (saving) return;
      errorAt(container, ''); result.textContent = '';
      const memberId = byId('memberId').value.trim();
      const memberName = byId('memberName').value.trim();
      if (!memberId && !memberName) { errorAt(container, 'Please enter a Member ID or Member Name.'); return; }
      data = null; outstanding = []; buttons(); fetchButton.disabled = true;
      for (const input of [totalInput, amountInput, dueDate]) { input.value = ''; input.disabled = true; }
      dueInput.value = ''; paidNote.textContent = '';
      try {
        const matches = await request('billing.lookup', { memberId, memberName });
        if (!matches.length) { result.textContent = 'No members found.'; return; }
        const load = async (member) => {
          try { showMember(await request('member.load', { id: member._id })); }
          catch (error) { errorAt(container, error.message); }
        };
        if (matches.length === 1) await load(matches[0]);
        else matches.forEach((member) => {
          const button = element('button', `${nameOf(member)} | ${member.memberCode}`, { class: 'genie-match', type: 'button' });
          button.addEventListener('click', () => load(member)); result.append(button);
        });
      } catch (error) { errorAt(container, error.message); }
      finally { fetchButton.disabled = false; buttons(); }
    };
    const process = async (requestedMode) => {
      if (saving || !data) return;
      if (mode !== requestedMode) { selectMode(requestedMode); return; }
      balance();
      for (const input of mode === 'renew' ? [start.input, totalInput, amountInput] : [amountInput]) {
        input.required = true;
        if (!input.reportValidity()) return;
      }
      if (!dueDate.reportValidity()) return;
      saving = true; errorAt(container, ''); buttons();
      try {
        const payload = { id: data.member._id, paidAmount: Number(amountInput.value || 0), paymentEstimatedDate: dueDate.value, paymentMode: paymentMode.input.value, paymentRemark: remark.input.value, requestKey };
        if (mode === 'renew') Object.assign(payload, { planMonths: plan.input.value === 'custom' ? 'custom' : Number(plan.input.value), planType: plan.input.value === 'custom' ? 'custom' : 'calendar', startDate: start.input.value, endDate: end.input.value, totalAmount: Number(totalInput.value || 0), ...(selectedPackage ? { packageId: selectedPackage._id } : {}) });
        else payload.admissionId = admission()?._id;
        const updated = await request(mode === 'renew' ? 'billing.renew' : 'billing.pay', payload);
        requestKey = crypto.randomUUID();
        saving = false; showMember(updated);
      } catch (error) { errorAt(container, error.message); }
      finally { saving = false; buttons(); }
    };
    fetchButton.removeAttribute('onclick');
    paymentButton.removeAttribute('onclick');
    renewalButton.removeAttribute('onclick');
    fetchButton.addEventListener('click', fetchDetails);
    for (const id of ['memberId', 'memberName']) byId(id).addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); fetchDetails(); } });
    paymentButton.addEventListener('click', () => process('payment'));
    renewalButton.addEventListener('click', () => process('renew'));
    membershipSelect.input.addEventListener('change', paymentPeriod);
    for (const input of [amountInput, totalInput]) input.addEventListener('input', balance);
    for (const input of [plan.input, start.input]) input.addEventListener('change', dates);
    for (const input of [amountInput, totalInput, dueDate]) input.disabled = true;
    buttons();
    if (options.memberId) request('member.load', { id: options.memberId })
      .then((member) => showMember(member, options.renew ? 'renew' : 'payment'))
      .catch((error) => errorAt(container, error.message));
  }
  send('ready');
}
