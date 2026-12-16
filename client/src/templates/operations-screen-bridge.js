export function mountOperationsScreen() {
  const config = JSON.parse(document.getElementById('genie-screen-config').textContent);
  const byId = (id) => document.getElementById(id);
  const element = (tag, text, attrs = {}) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  };
  const root = document.querySelector('.container');
  const error = element('div', '', { class: 'genie-error', role: 'alert', hidden: '' });
  const notice = element('div', '', { class: 'genie-operations-notice', role: 'status', hidden: '' });
  root.prepend(error, notice);
  const showError = (message) => { error.textContent = message || ''; error.hidden = !message; };
  const showNotice = (message) => { notice.textContent = message || ''; notice.hidden = !message; };
  const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value));
  const pending = new Map();
  let counter = 0;
  const post = (type, payload, extra = {}) => parent.postMessage({ channel: config.channel, frameId: config.frameId, type, payload, ...extra }, config.origin);
  const request = (action, payload) => new Promise((resolve, reject) => {
    const requestId = ++counter; pending.set(requestId, { resolve, reject }); post('request', payload, { action, requestId });
  });
  const height = () => {
    const css = getComputedStyle(document.body);
    post('height', Math.max(260, Math.ceil(document.body.getBoundingClientRect().height + parseFloat(css.marginTop || 0) + parseFloat(css.marginBottom || 0) + 2)));
  };
  new ResizeObserver(height).observe(document.body);
  let initialized = false;
  window.addEventListener('message', (event) => {
    const message = event.data;
    if (event.source !== parent || event.origin !== config.origin || message?.channel !== config.channel || message.frameId !== config.frameId) return;
    if (message.type === 'response') {
      const operation = pending.get(message.requestId);
      if (!operation) return;
      pending.delete(message.requestId);
      if (message.payload.error) operation.reject(new Error(message.payload.error)); else operation.resolve(message.payload.data);
    }
    if (message.type === 'init' && !initialized) {
      initialized = true;
      if (config.screen === 'team') mountTeam(); else mountSessions(message.payload || {});
    }
  });

  function mountTeam() {
    const form = byId('teamForm');
    let members = [];
    let busy = false;
    let credentialBox;
    let capabilities = { create: true, edit: true, delete: true };
    const tab = (name) => {
      for (const [key, suffix] of [['add', 'Add'], ['manage', 'Manage'], ['table', 'Table']]) {
        byId(`section${suffix}`).style.display = name === key ? 'block' : 'none';
        byId(`tab${suffix}Btn`).classList.toggle('active', name === key);
      }
    };
    for (const [id, name] of [['tabAddBtn', 'add'], ['tabManageBtn', 'manage'], ['tabTableBtn', 'table']]) byId(id).addEventListener('click', () => tab(name));
    const same = byId('sameAsContactCheck');
    const syncPhone = () => {
      if (same.checked) byId('whatsappNumber').value = byId('contactNumber').value;
      byId('whatsappNumber').readOnly = same.checked;
      byId('whatsappNumber').style.backgroundColor = same.checked ? '#f1f5f9' : '#ffffff';
    };
    same.addEventListener('change', syncPhone);
    byId('contactNumber').addEventListener('input', syncPhone);
    byId('monthlySalary').step = '0.01';
    for (const id of ['memberName', 'emailId', 'contactNumber', 'whatsappNumber']) byId(id).maxLength = id === 'memberName' ? 120 : id === 'emailId' ? 250 : 25;
    const selected = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((input) => input.value);
    const actionPermissions = () => selected('modules').map((module) => Object.fromEntries([['module', module], ...['create', 'edit', 'delete'].map((action) => [action, [...document.querySelectorAll('input[data-module]')].find((input) => input.dataset.module === module && input.dataset.action === action)?.checked === true])]));
    const syncActions = () => document.querySelectorAll('input[data-module]').forEach((input) => { input.disabled = !selected('modules').includes(input.dataset.module); });
    const checkAll = (name, id) => {
      const boxes = [...document.querySelectorAll(`input[name="${name}"]`)];
      const count = boxes.filter((input) => input.checked).length;
      byId(id).checked = Boolean(count) && count === boxes.length;
      byId(id).indeterminate = count > 0 && count < boxes.length;
    };
    for (const [name, id] of [['branches', 'selectAllBranches'], ['modules', 'selectAllModules']]) {
      byId(id).addEventListener('change', () => { document.querySelectorAll(`input[name="${name}"]`).forEach((input) => { input.checked = byId(id).checked; }); syncActions(); });
      byId(name === 'branches' ? 'branchCheckboxes' : 'moduleCheckboxes').addEventListener('change', () => { checkAll(name, id); syncActions(); });
    }
    const reset = () => {
      form.reset(); byId('editMemberId').value = ''; syncPhone();
      byId('formHeading').textContent = 'Add New Team Member'; byId('editModeIndicator').textContent = '';
      byId('submitBtn').textContent = 'Save Team Member'; byId('cancelEditBtn').style.display = 'none';
      for (const [name, id] of [['branches', 'selectAllBranches'], ['modules', 'selectAllModules']]) checkAll(name, id);
      syncActions();
    };
    byId('cancelEditBtn').addEventListener('click', reset);
    const edit = (member) => {
      byId('editMemberId').value = member._id;
      for (const [id, key] of [['memberName', 'name'], ['contactNumber', 'contact'], ['whatsappNumber', 'whatsapp'], ['emailId', 'email'], ['designation', 'designation'], ['monthlySalary', 'salary']]) byId(id).value = member[key] ?? '';
      same.checked = member.contact === member.whatsapp; syncPhone();
      for (const [name, values] of [['branches', member.branches.map((branch) => branch._id)], ['modules', member.modules]]) document.querySelectorAll(`input[name="${name}"]`).forEach((input) => { input.checked = values.includes(input.value); });
      document.querySelectorAll('input[data-module]').forEach((input) => { const permission = member.modulePermissions?.find((item) => item.module === input.dataset.module); input.checked = member.modules.includes(input.dataset.module) && (!permission || permission[input.dataset.action] === true); }); syncActions();
      checkAll('branches', 'selectAllBranches'); checkAll('modules', 'selectAllModules');
      byId('formHeading').textContent = `Edit Team Member (${member.staffCode} - ${member.name})`;
      byId('editModeIndicator').textContent = 'Modify designation, branches, or portal access below';
      byId('submitBtn').textContent = 'Update Team Member'; byId('cancelEditBtn').style.display = 'inline-block'; tab('add'); showError('');
    };
    const credentials = (value) => {
      if (!value) return;
      credentialBox?.remove();
      credentialBox = element('section', undefined, { class: 'genie-credentials', 'aria-label': 'Team login credentials' });
      credentialBox.append(element('strong', 'Team login credentials'));
      for (const [label, text] of [['Staff Code', value.staffCode], ['Initial Password', value.initialPassword]]) {
        const line = element('p', `${label}: `); line.append(element('code', text)); credentialBox.append(line);
      }
      credentialBox.append(element('p', 'The initial password is shown once.'));
      const copy = element('button', 'Copy Credentials', { type: 'button', class: 'btn btn-sm' });
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(`Staff Code: ${value.staffCode}\nInitial Password: ${value.initialPassword}`); copy.textContent = 'Copied'; }
        catch { showError('Clipboard is unavailable. Select the credentials to copy them.'); }
      });
      const close = element('button', 'Dismiss', { type: 'button', class: 'btn btn-secondary btn-sm' }); close.addEventListener('click', () => credentialBox.remove());
      credentialBox.append(copy, close); notice.after(credentialBox);
    };
    const pills = (values, className) => {
      const group = element('div', undefined, { class: 'pill-group' });
      values.forEach((text) => group.append(element('span', text, { class: `pill ${className}` }))); return group;
    };
    const empty = (body, columns, text) => { const cell = body.insertRow().insertCell(); cell.colSpan = columns; cell.style.cssText = 'padding:32px;text-align:center;color:#64748b'; cell.textContent = text; };
    const operation = async (member, action) => {
      if (busy) return;
      if (!confirm(action === 'team.delete' ? `Remove ${member.name} and disable their login?` : `Reset the login password for ${member.name}?`)) return;
      busy = true; showError('');
      try {
        const response = await request(action, { id: member._id });
        credentials(response.credentials); if (action === 'team.delete') credentialBox?.remove(); await load();
        showNotice(action === 'team.delete' ? 'Team account removed. Its login is disabled.' : 'Password reset. Previous sessions have been signed out.');
      } catch (error) { showError(error.message); } finally { busy = false; }
    };
    const render = () => {
      byId('manageCount').textContent = members.length; byId('tableCount').textContent = members.length;
      const manage = byId('manageTableBody'); manage.replaceChildren();
      if (!members.length) empty(manage, 7, 'No team members added yet.');
      const managed = members.filter((member) => [member.name, member.staffCode, member.contact, member.email].join(' ').toLowerCase().includes(manageSearch.value.trim().toLowerCase()) && (!manageRole.value || member.designation === manageRole.value));
      for (const member of managed) {
        const row = manage.insertRow(); row.insertCell().append(element('strong', member.staffCode));
        const name = row.insertCell(); name.append(element('strong', member.name), element('div', `${member.contact} | ${member.whatsapp}`, { class: 'sub-text' }), element('div', member.email, { class: 'sub-text' }));
        row.insertCell().append(pills([member.designation], 'pill-role'));
        row.insertCell().append(pills(member.branches.map((branch) => branch.name), 'pill-branch'));
        row.insertCell().append(pills(member.modules, 'pill-access'));
        row.insertCell().textContent = member.salary == null ? 'Via Expense Master' : `${money(member.salary)}/mo`;
        const actions = element('div', undefined, { class: 'action-btns' }); row.insertCell().append(actions);
        for (const [label, action, className] of [['Edit Access', 'edit', 'btn btn-sm'], ['Reset Password', 'team.reset', 'btn btn-sm btn-secondary'], ['Delete', 'team.delete', 'btn btn-sm btn-danger']]) {
          const button = element('button', label, { type: 'button', class: className, 'aria-label': `${label}: ${member.name}` });
          button.disabled = !member.canManage || (action === 'team.delete' ? member.canDelete === false : member.canEdit === false);
          button.addEventListener('click', () => action === 'edit' ? edit(member) : operation(member, action)); actions.append(button);
        }
      }
      const query = byId('searchInput').value.toLowerCase().trim();
      const filtered = members.filter((member) => (!byId('filterDesignation').value || member.designation === byId('filterDesignation').value)
        && [member.name, member.staffCode, member.contact, member.email, ...member.branches.map((branch) => branch.name)].join(' ').toLowerCase().includes(query));
      const quick = byId('quickTableBody'); quick.replaceChildren();
      if (!filtered.length) empty(quick, 9, 'No matching team members found.');
      filtered.forEach((member, index) => {
        const row = quick.insertRow(); [index + 1, member.staffCode, member.name].forEach((text) => { row.insertCell().textContent = text; });
        row.insertCell().append(pills([member.designation], 'pill-role'));
        const contact = row.insertCell(); contact.append(element('div', member.contact), element('div', `WA: ${member.whatsapp}`, { class: 'sub-text' }));
        row.insertCell().textContent = member.email;
        row.insertCell().append(pills(member.branches.map((branch) => branch.name), 'pill-branch'));
        row.insertCell().append(pills(member.modules, 'pill-access'));
        row.insertCell().textContent = member.salary == null ? 'Not Set' : money(member.salary);
      });
    };
    const choices = (container, name, items) => {
      const previous = actionPermissions();
      const checked = selected(name); container.replaceChildren();
      if (name === 'modules') {
        const table = element('div', undefined, { class: 'module-permission-table' }); const header = element('div', undefined, { class: 'module-permission-header' }); ['Module / view', 'Create', 'Edit', 'Delete'].forEach((value) => header.append(element('span', value))); table.append(header);
        for (const [value, label] of items) {
          const row = element('div', undefined, { class: 'module-permission-row' }); const option = element('label');
          const input = element('input', undefined, { type: 'checkbox', name, value, 'aria-label': `View ${label}` }); input.checked = checked.includes(value); option.append(input, document.createTextNode(label)); row.append(option);
          for (const action of ['create', 'edit', 'delete']) { const label = element('label'); const checkbox = element('input', undefined, { type: 'checkbox', 'data-module': value, 'data-action': action, 'aria-label': `${action} ${value}` }); checkbox.checked = previous.find((item) => item.module === value)?.[action] === true; checkbox.disabled = !input.checked; label.append(checkbox); row.append(label); }
          table.append(row);
        }
        container.append(table); return;
      }
      for (const [value, label] of items) {
        const input = element('input', undefined, { type: 'checkbox', name, value }); input.checked = checked.includes(value);
        const option = element('label', undefined, { class: 'checkbox-card' }); option.append(input, document.createTextNode(label)); container.append(option);
      }
    };
    async function load() {
      const response = await request('team.list'); members = response.members; capabilities = response.capabilities || capabilities; byId('submitBtn').disabled = !capabilities[byId('editMemberId').value ? 'edit' : 'create'];
      choices(byId('branchCheckboxes'), 'branches', response.branches.map((branch) => [branch._id, branch.name]));
      choices(byId('moduleCheckboxes'), 'modules', response.modules.map((module) => [module, module]));
      const all = byId('selectAllBranches'); all.parentElement.replaceChildren(all, document.createTextNode(` Select All ${response.branches.length} Branches`));
      document.querySelector('.admin-badge').textContent = `${response.owner ? 'Owner' : 'Team'}: ${response.actorName}`;
      render();
    }
    byId('searchInput').addEventListener('input', render); byId('filterDesignation').addEventListener('change', render);
    const filter = byId('filterDesignation'); filter.replaceChildren(element('option', 'All Designations', { value: '' }));
    [...byId('designation').options].filter((option) => option.value).forEach((option) => filter.append(element('option', option.textContent, { value: option.value })));
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      const branches = selected('branches'); const modules = selected('modules');
      if (!branches.length || !modules.length) { showError('Select at least one branch and one portal module.'); return; }
      busy = true; byId('submitBtn').disabled = true; showError(''); showNotice('');
      try {
        const response = await request('team.save', { id: byId('editMemberId').value, name: byId('memberName').value, contact: byId('contactNumber').value, whatsapp: byId('whatsappNumber').value, email: byId('emailId').value, designation: byId('designation').value, salary: byId('monthlySalary').value, branches, modules, modulePermissions: actionPermissions() });
        reset(); credentials(response.credentials); await load(); tab('manage'); showNotice('Team member saved.');
      } catch (error) { showError(error.message); }
      finally { busy = false; byId('submitBtn').disabled = !capabilities[byId('editMemberId').value ? 'edit' : 'create']; }
    });
    const refresh = element('button', 'Refresh', { class: 'btn btn-sm btn-secondary', type: 'button' });
    refresh.addEventListener('click', () => load().catch((error) => showError(error.message))); byId('sectionManage').querySelector('.form-title').append(refresh);
    const manageToolbar = element('div', undefined, { class: 'genie-toolbar' }); const manageSearch = element('input', undefined, { type: 'search', placeholder: 'Search team members', 'aria-label': 'Search team members' }); const manageRole = element('select', undefined, { 'aria-label': 'Team designation filter' });
    manageRole.append(element('option', 'All designations', { value: '' })); [...byId('designation').options].filter((option) => option.value).forEach((option) => manageRole.append(element('option', option.textContent, { value: option.value })));
    manageToolbar.append(manageSearch, manageRole); byId('sectionManage').querySelector('.table-wrapper').before(manageToolbar); manageSearch.addEventListener('input', render); manageRole.addEventListener('change', render);
    load().catch((error) => showError(error.message));
  }

  function mountSessions(options) {
    const form = byId('qrScanForm');
    const submit = form.querySelector('button');
    const id = byId('memberIdInput'); const name = byId('memberNameInput'); const type = byId('memberTypeInput'); const slot = byId('slotDuration');
    id.placeholder = 'Member ID / QR value'; id.maxLength = 2048;
    id.placeholder = 'Member ID'; submit.textContent = 'Check in member';
    document.querySelectorAll('th').forEach((node) => { if (node.textContent.includes('QR')) node.textContent = 'Check-in'; });
    document.querySelector('.header h1').textContent = 'Session Master';
    const toolbar = element('div', undefined, { class: 'genie-toolbar' });
    const searchSessions = element('input', undefined, { type: 'search', placeholder: 'Search sessions', 'aria-label': 'Search sessions' });
    const filterType = element('select', undefined, { 'aria-label': 'Session member type' }); ['All member types', 'Online', 'Offline'].forEach((value) => filterType.append(element('option', value)));
    const sessionFrom = element('input', undefined, { type: 'date', 'aria-label': 'Session from date' }); const sessionTo = element('input', undefined, { type: 'date', 'aria-label': 'Session to date' });
    toolbar.append(searchSessions, filterType, sessionFrom, sessionTo); byId('activeSection').before(toolbar);
    byId('tabHistoryBtn').firstChild.textContent = 'Session history ';
    id.setAttribute('aria-label', 'Member ID'); name.setAttribute('aria-label', 'Member Name'); type.setAttribute('aria-label', 'Member Type');
    name.maxLength = 240; name.required = type.value === 'Online';
    type.addEventListener('change', () => { name.required = type.value === 'Online'; });
    let panel = { active: [], history: [] }; let offset = 0; let zone = 'Asia/Kolkata'; let generation = 0; let scanning = false;
    let requestKey = crypto.randomUUID(); let fingerprint = '';
    const clock = () => new Date(Date.now() + offset);
    const date = (value) => new Date(value).toLocaleDateString('en-IN', { timeZone: zone, day: '2-digit', month: 'short', year: 'numeric' });
    const time = (value) => new Date(value).toLocaleTimeString('en-IN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: true });
    const tab = (value) => {
      byId('tabActiveBtn').classList.toggle('active', value === 'active'); byId('tabHistoryBtn').classList.toggle('active', value === 'history');
      byId('activeSection').style.display = value === 'active' ? 'block' : 'none'; byId('historySection').style.display = value === 'history' ? 'block' : 'none';
      byId('sortHint').style.visibility = value === 'active' ? 'visible' : 'hidden';
    };
    byId('tabActiveBtn').addEventListener('click', () => tab('active')); byId('tabHistoryBtn').addEventListener('click', () => tab('history'));
    const rowCells = (row, session, index) => {
      [index + 1, session.memberId, session.memberName].forEach((value) => { row.insertCell().textContent = value; });
      row.insertCell().append(element('span', session.memberType || 'Offline', { class: `type-badge ${session.memberType === 'Online' ? 'type-online' : 'type-offline'}` }));
      row.insertCell().textContent = date(session.startTime); row.insertCell().textContent = time(session.startTime);
    };
    const empty = (body, message) => { const cell = body.insertRow().insertCell(); cell.colSpan = 8; cell.className = 'empty-state'; cell.textContent = message; };
    const render = () => {
      const now = clock();
      const expired = panel.active.filter((session) => new Date(session.endTime) <= now);
      panel.active = panel.active.filter((session) => new Date(session.endTime) > now);
      for (const session of expired) if (date(session.endTime) === date(now) && !panel.history.some((item) => item._id === session._id)) panel.history.push({ ...session, completedAt: session.endTime });
      panel.active.sort((a, b) => new Date(a.endTime) - new Date(b.endTime));
      panel.history = panel.history.filter((session) => sessionFrom.value || sessionTo.value || date(session.completedAt || session.endTime) === date(now)).sort((a, b) => new Date(b.completedAt || b.endTime) - new Date(a.completedAt || a.endTime));
      byId('activeCount').textContent = panel.active.length; byId('historyCount').textContent = panel.history.length;
      byId('liveClock').textContent = `${date(now)} | ${now.toLocaleTimeString('en-IN', { timeZone: zone })}`;
      const active = byId('activeTableBody'); const history = byId('historyTableBody'); active.replaceChildren(); history.replaceChildren();
      const matches = (entry, value) => { const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value)); return [entry.memberId, entry.memberName].join(' ').toLowerCase().includes(searchSessions.value.toLowerCase().trim()) && (filterType.value === 'All member types' || entry.memberType === filterType.value) && (!sessionFrom.value || day >= sessionFrom.value) && (!sessionTo.value || day <= sessionTo.value); };
      const visibleActive = panel.active.filter((entry) => matches(entry, entry.startTime)); const visibleHistory = panel.history.filter((entry) => matches(entry, entry.completedAt || entry.endTime));
      if (!visibleActive.length) empty(active, 'No matching active sessions.');
      if (!visibleHistory.length) empty(history, 'No matching completed sessions.');
      visibleActive.forEach((session, index) => {
        const row = active.insertRow(); rowCells(row, session, index); row.insertCell().textContent = time(session.endTime);
        const minutes = Math.max(1, Math.ceil((new Date(session.endTime) - now) / 60000));
        row.classList.toggle('ending-soon', minutes <= 15);
        row.insertCell().append(element('span', `${minutes} min${minutes > 1 ? 's' : ''} left`, { class: `time-left${minutes <= 15 ? ' urgent' : ''}` }));
      });
      visibleHistory.forEach((session, index) => {
        const row = history.insertRow(); rowCells(row, session, index); row.insertCell().textContent = time(session.completedAt || session.endTime);
        row.insertCell().append(element('span', 'Session Completed', { class: 'status-completed' }));
      });
    };
    const apply = (response) => {
      panel = response; zone = response.timeZone; offset = new Date(response.serverTime).getTime() - Date.now();
      slot.disabled = response.allBranches === true || options.permissions?.edit === false;
      slot.value = String(response.slotMinutes); render();
    };
    const load = async () => {
      const stamp = generation;
      try { const response = await request('sessions.panel', { from: sessionFrom.value || undefined, to: sessionTo.value || undefined }); if (stamp === generation) { apply(response); showError(''); } }
      catch (error) { showError(error.message); }
    };
    slot.addEventListener('change', async () => {
      const selected = Number(slot.value); generation++; slot.disabled = true; showError('');
      try { const response = await request('sessions.settings', { slotMinutes: selected }); panel.slotMinutes = response.slotMinutes; slot.value = String(response.slotMinutes); showNotice('Default gym slot saved for this branch.'); }
      catch (error) { slot.value = String(panel.slotMinutes || 90); showError(error.message); }
      finally { slot.disabled = false; }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); if (scanning || !form.reportValidity()) return;
      const current = JSON.stringify([id.value.trim(), name.value.trim(), type.value, slot.value]);
      if (fingerprint !== current) { requestKey = crypto.randomUUID(); fingerprint = current; }
      scanning = true; generation++; submit.disabled = true; showError(''); showNotice('');
      try {
        const response = await request('sessions.scan', { memberId: id.value, memberName: name.value, memberType: type.value, slotMinutes: Number(slot.value), requestKey });
        generation++;
        panel.active = panel.active.filter((item) => item._id !== response.session._id); panel.active.push(response.session);
        render(); tab('active');
        id.value = ''; name.value = ''; requestKey = crypto.randomUUID(); fingerprint = '';
        showNotice(response.alreadyActive ? `${response.session.memberName} is already in the active list.` : `${response.session.memberName} added directly to Active Sessions.`);
        await load(); id.focus();
      } catch (error) { showError(error.message); }
      finally { scanning = false; submit.disabled = false; }
    });
    const tick = setInterval(render, 1000); const poll = setInterval(() => { if (!scanning && !document.hidden) load(); }, 10000);
    searchSessions.addEventListener('input', render); filterType.addEventListener('change', render);
    sessionFrom.addEventListener('change', () => { generation++; load(); }); sessionTo.addEventListener('change', () => { generation++; load(); });
    window.addEventListener('pagehide', () => { clearInterval(tick); clearInterval(poll); });
    document.querySelector('.scan-panel')?.remove();
    load();
  }
  post('ready');
}
