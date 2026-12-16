import { useEffect, useMemo, useRef, useState } from 'react';
import memberHtml from '../templates/SCREEN.html?raw';
import listHtml from '../templates/SCREEN1.html?raw';
import billingHtml from '../templates/SCREEN2_updated-1.html?raw';
import memberCss from '../templates/member-form.generated.css?raw';
import { mountUploadedScreen } from '../templates/member-screen-bridge';
import teamHtml from '../templates/Team Master.html?raw';
import sessionHtml from '../templates/Session Mater.html?raw';
import { mountOperationsScreen } from '../templates/operations-screen-bridge';
import planHtml from '../templates/My Plan Master.html?raw';
import accountHtml from '../templates/Account Master New 1.html?raw';
import { mountFinanceScreen } from '../templates/finance-screen-bridge';
import workspaceTheme from '../templates/workspace-theme.css?raw';
import { useAuth } from '../context/AuthContext';
import { canAct } from '../utils/portal';

const templates = { form: memberHtml, list: listHtml, billing: billingHtml, team: teamHtml, sessions: sessionHtml, plans: planHtml, account: accountHtml };
const titles = { form: 'Member registration', list: 'All members list', billing: 'Billing and invoicing', team: 'Team Master', sessions: 'Session Master', plans: 'Plan Master', account: 'Account Master' };
const channel = 'genie-uploaded-member-screen';

function screenDocument(screen, frameId) {
  const document = new DOMParser().parseFromString(templates[screen], 'text/html');
  // The supplied markup stays intact; Genie replaces the prototype-only scripts.
  document.querySelectorAll('script').forEach((script) => script.remove());
  const textNodes = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (textNodes.nextNode()) textNodes.currentNode.textContent = textNodes.currentNode.textContent.replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, '');
  if (screen === 'list') document.querySelector('tbody').replaceChildren();
  if (screen === 'account' || screen === 'plans') {
    document.querySelectorAll('[onclick],[oninput],[onchange]').forEach((node) => {
      if (node.hasAttribute('onclick')) node.setAttribute('data-genie-action', node.getAttribute('onclick'));
      ['onclick', 'oninput', 'onchange'].forEach((name) => node.removeAttribute(name));
    });
    if (screen === 'account') {
      document.querySelector('aside.sidebar').remove();
      const role = document.getElementById('roleSelector'); role.replaceChildren(new Option('Loading account...', '')); role.disabled = true;
      document.querySelector('.role-pill').textContent = 'Account console';
      document.querySelector('.policy-banner > span').textContent = 'Loading assigned gyms...';
      document.querySelectorAll('.link-card > div > div:last-child').forEach((node) => { node.textContent = ''; });
    }
    else { document.querySelector('.brand').remove(); document.querySelector('.sidebar-footer').remove(); }
    document.body.classList.add('genie-finance-screen', `genie-${screen}`);
    document.querySelectorAll('.stat-value').forEach((node) => { node.textContent = '--'; });
    document.querySelectorAll('.stat-sub').forEach((node) => { node.textContent = ''; });
  }
  if (screen === 'team' || screen === 'sessions') {
    document.querySelectorAll('[onclick],[oninput],[onchange]').forEach((node) => ['onclick', 'oninput', 'onchange'].forEach((name) => node.removeAttribute(name)));
    if (screen === 'team') {
      document.querySelector('.admin-badge').textContent = 'Loading account...';
      document.getElementById('branchCheckboxes').replaceChildren();
      document.getElementById('moduleCheckboxes').replaceChildren();
      document.querySelectorAll('.access-section p').forEach((node) => node.remove());
      document.querySelector('.header p')?.remove();
    } else document.querySelector('.scan-panel-title span').textContent = 'Manual QR Scan';
  }
  document.querySelectorAll('label:not([for])').forEach((label) => {
    const input = label.parentElement.querySelector('input:not([type="checkbox"]),select,textarea');
    if (input?.id) label.htmlFor = input.id;
  });
  if (screen === 'form') {
    document.body.classList.add('genie-member-form');
    const style = document.createElement('style');
    style.textContent = memberCss;
    document.head.append(style);
  }
  const style = document.createElement('style');
  style.textContent = `
    html,body{min-height:0!important}button,a,input,select,textarea{letter-spacing:0}
    button:disabled{opacity:.5;cursor:not-allowed}.genie-error{margin:12px 0;padding:12px;border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;border-radius:4px;font-size:14px}
    .genie-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:16px 0}.genie-toolbar input,.genie-toolbar select{padding:8px;border:1px solid #ccc;border-radius:4px;background:#fff;font:14px Arial,sans-serif;min-width:0}
    .genie-toolbar input{flex:1;min-width:180px}.genie-toolbar button{padding:8px 12px;border:1px solid #ccc;border-radius:4px;background:#fff;color:#333;cursor:pointer;font:13px Arial,sans-serif}
    .genie-table-scroll{width:100%;overflow-x:auto} .genie-table-scroll table{min-width:820px}.action-buttons{flex-wrap:wrap;min-width:175px}
    .genie-member-link{color:inherit;text-decoration:none}.genie-member-link:hover{text-decoration:underline}.genie-member-id{display:block;margin-top:5px;font-size:11px;color:#666}
    .genie-match{display:block;width:100%;margin:5px 0;padding:10px;text-align:left;background:#fff;border:1px solid #dce8f5;border-radius:4px;cursor:pointer;color:#0056b3}
    .genie-renewal{margin-top:20px;padding-top:12px;border-top:1px solid #eee}.genie-renewal h3{font-size:17px;color:#555;margin:0 0 15px}.genie-renewal select{width:100%;padding:8px;border:1px solid #ccc;border-radius:4px;background:#fff}
    .genie-payment-note{font-size:13px;color:#666;margin:8px 0}.genie-success{color:#218838;font-size:14px;margin:12px 0}.genie-readonly{background:#f3f4f6;color:#6b7280}
    .billing-container .btn-group{flex-wrap:wrap}.billing-container .btn-group .btn{min-height:38px}.billing-container .form-group{min-width:0}
    @media(max-width:480px){.genie-toolbar input{flex-basis:100%}.billing-container .btn-group .btn{flex:1 1 180px}.table-container{padding:14px!important}}
    .genie-operations-notice{padding:12px 16px;margin-bottom:16px;border:1px solid #bbf7d0;border-radius:8px;background:#f0fdf4;color:#166534;font-size:14px;overflow-wrap:anywhere}
    .genie-credentials{padding:16px;margin-bottom:16px;border:1px solid #bfdbfe;border-radius:8px;background:#eff6ff;font-size:14px;overflow-wrap:anywhere}.genie-credentials p{margin:6px 0}.genie-credentials code{user-select:all;font-family:monospace}.genie-credentials button{margin:8px 8px 0 0}
    .container th{letter-spacing:0}.container input,.container select{min-width:0}.container .table-wrapper table{min-width:1000px}.container .table-card table{min-width:900px}.container .action-btns{flex-wrap:wrap}.container .tabs-bar{flex-wrap:wrap;gap:8px}.container .tabs{flex-wrap:wrap}.container .clock-box{overflow-wrap:anywhere;max-width:100%}.container .scan-form{min-width:0}.container .scan-form input{min-width:0;max-width:100%}
    @media(max-width:640px){body:has(.container){padding:12px}.container .form-grid,.container .checkbox-grid{grid-template-columns:minmax(0,1fr)}.container .header,.container .card{padding:16px}.container .access-section{padding:12px}.container .filter-bar input,.container .filter-bar select{width:100%;min-width:0}.container .form-actions{flex-wrap:wrap}.container .scan-form{width:100%}.container .scan-form input,.container .scan-form select{width:100%}.container .scan-panel{padding:16px}.container .tab-btn{padding:10px 12px}.container .admin-badge{overflow-wrap:anywhere;max-width:100%}}
    @media(max-width:640px){.container .header-controls,.container .slot-selector{width:100%;max-width:100%}.container .slot-selector{flex-wrap:wrap}.container .slot-selector select{width:100%;font-size:13px}}
    .genie-finance-screen{display:block!important;min-height:0!important}.genie-finance-screen .main,.genie-finance-screen .main-wrapper{min-width:0;width:100%;margin:0}.genie-finance-screen *{letter-spacing:0!important}.genie-finance-screen .topbar{height:auto;min-height:64px;gap:16px;flex-wrap:wrap;padding-top:16px;padding-bottom:16px}.genie-finance-screen .sidebar{width:100%;background:white;color:#334155;border-bottom:1px solid #e2e8f0}.genie-finance-screen .nav-menu{display:flex;flex-wrap:wrap;gap:6px}.genie-finance-screen .nav-label{display:none}.genie-finance-screen .nav-item{color:#334155;margin:0}.genie-finance-screen .nav-item.active{color:white}.genie-finance-screen .package-grid{grid-template-columns:repeat(auto-fit,minmax(min(270px,100%),1fr))}.genie-finance-screen .table-responsive table,.genie-finance-screen .table-wrap table{min-width:780px}.genie-finance-screen .modal{max-height:96vh;overflow:auto}.genie-finance-screen .modal-body{max-height:58vh}.genie-finance-screen .modal-backdrop{overflow:auto;box-sizing:border-box}.genie-finance-screen .detail-row{gap:12px}.genie-finance-screen .detail-row span:last-child{text-align:right;overflow-wrap:anywhere}.genie-finance-screen input,.genie-finance-screen select,.genie-finance-screen textarea{min-width:0;max-width:100%}.genie-finance-screen .genie-error,.genie-finance-screen .genie-operations-notice{margin:12px 20px}.genie-finance-screen .chart-bars{overflow-x:auto;align-items:flex-end}.genie-finance-screen .bar-col{min-width:70px;flex:1}.genie-finance-screen .bar-val{white-space:nowrap;font-size:11px}
    @media(max-width:640px){.genie-finance-screen .content{padding:12px}.genie-finance-screen .topbar{padding:14px}.genie-finance-screen .stats-grid,.genie-finance-screen .stats-row,.genie-finance-screen .wallet-grid{grid-template-columns:minmax(0,1fr)}.genie-finance-screen .controls,.genie-finance-screen .filters{width:100%;flex-wrap:wrap}.genie-finance-screen .controls select,.genie-finance-screen .filters input,.genie-finance-screen .filters select{width:100%}.genie-finance-screen .active-plan-box,.genie-finance-screen .form-row{grid-template-columns:minmax(0,1fr)}.genie-finance-screen .panel-header,.genie-finance-screen .active-plan-box,.genie-finance-screen .package-grid{padding:16px}.genie-finance-screen .pkg-actions,.genie-finance-screen .wallet-actions,.genie-finance-screen .modal-footer{flex-wrap:wrap}.genie-finance-screen .nav-item{width:100%}.genie-finance-screen .tabs{flex-wrap:wrap}.genie-finance-screen .links-grid{grid-template-columns:minmax(0,1fr)}}
  `;
  document.head.append(style);
  const theme = document.createElement('style'); theme.textContent = workspaceTheme; document.head.append(theme);
  const config = document.createElement('script');
  config.type = 'application/json';
  config.id = 'genie-screen-config';
  config.textContent = JSON.stringify({ channel, frameId, screen, origin: window.location.origin });
  document.body.append(config);
  const bridge = document.createElement('script');
  const mount = screen === 'account' || screen === 'plans' ? mountFinanceScreen : screen === 'team' || screen === 'sessions' ? mountOperationsScreen : mountUploadedScreen;
  bridge.textContent = `(${mount.toString()})();`;
  document.body.append(bridge);
  return `<!DOCTYPE html>${document.documentElement.outerHTML}`;
}

export default function UploadedMemberScreen({ screen, initialData, onRequest }) {
  const { partner } = useAuth();
  const permissions = useMemo(() => {
    const module = { form: 'My Member Master', list: 'My Member Master', billing: 'My Member Master', team: 'My Team Master', sessions: 'My Session Master', plans: 'My Plan / Package Master', account: 'My Account Master' }[screen];
    return Object.fromEntries(['create', 'edit', 'delete'].map((action) => [action, canAct(partner, module, action)]));
  }, [partner, screen]);
  const payload = useMemo(() => ({ ...initialData, permissions }), [initialData, permissions]);
  const frame = useRef(null);
  const [frameId] = useState(() => crypto.randomUUID());
  const [height, setHeight] = useState(screen === 'form' ? 1100 : 600);
  const [dialogOpen, setDialogOpen] = useState(false);
  const scrollBeforeDialog = useRef(0);
  useEffect(() => {
    if (!dialogOpen) return;
    const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    frame.current?.scrollIntoView({ block: 'start' });
    return () => { document.body.style.overflow = overflow; };
  }, [dialogOpen]);
  const source = useMemo(() => screenDocument(screen, frameId), [screen, frameId]);
  useEffect(() => {
    const send = (type, payload, requestId) => frame.current?.contentWindow?.postMessage({ channel, frameId, type, payload, requestId }, window.location.origin);
    const receive = async (event) => {
      const message = event.data;
      if (event.source !== frame.current?.contentWindow || message?.channel !== channel || message.frameId !== frameId) return;
      if (message.type === 'ready') { send('init', payload); return; }
      if (message.type === 'modal') {
        if (message.payload) scrollBeforeDialog.current = window.scrollY;
        setDialogOpen(Boolean(message.payload));
        if (!message.payload) requestAnimationFrame(() => window.scrollTo(0, scrollBeforeDialog.current));
        return;
      }
      if (message.type === 'height') {
        if (Number.isFinite(message.payload) && message.payload >= 200 && message.payload < 20000) setHeight(message.payload);
        return;
      }
      if (message.type !== 'request') return;
      try { send('response', { data: await onRequest(message.action, message.payload) }, message.requestId); }
      catch (error) { send('response', { error: error.response?.data?.message || error.message || 'Unable to connect. Please try again.' }, message.requestId); }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [frameId, payload, onRequest]);
  return <section data-uploaded-screen={screen}>
    <iframe key={JSON.stringify([permissions, partner?.branches?.map((branch) => branch._id)])} ref={frame} title={titles[screen]} srcDoc={source} className="block w-full border-0" style={{ height: dialogOpen ? Math.max(360, window.innerHeight - 145) : height, scrollMarginTop: 90 }} onLoad={() => frame.current?.contentWindow?.postMessage({ channel, frameId, type: 'init', payload }, window.location.origin)} />
  </section>;
}
