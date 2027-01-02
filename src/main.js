import { h, mount, setTimeZone, toast } from './ui.js';
import { t, setLang, getLang, LANGS, setCustomLabels } from './i18n.js';
import { S, loadSession, loadOrgUnits, loadSignals, can } from './store.js';
import { loadConfig, cfg } from './config.js';
import { checkOverdue } from './notify.js';
import { checkTaskReminders, taskRoute } from './task-notices.js';
import { renderMyActions } from './views/tasks.js';
import { renderQueues } from './views/queues.js';
import { renderIntake } from './views/intake.js';
import { renderSignal } from './views/signal.js';
import { renderPerformance } from './views/performance.js';
import { renderReports } from './views/reports.js';
import { renderAdmin, customLabelMap } from './views/admin.js';
import { renderSetup } from './views/setup.js';

const app = document.getElementById('app');
const main = h('main', { id: 'main', tabindex: '-1' });

function nav() {
  const r = location.hash || '#/queues';
  const link = (href, label, show = true) => show ? h('a', { href, class: r.startsWith(href) ? 'on' : '' }, label) : null;
  const langSel = h('select', { 'aria-label': t('language'), onchange: (e) => { localStorage.setItem('sig.lang', e.target.value); setLang(e.target.value); shell(); route(); } }, LANGS.map(l => h('option', { value: l.value, selected: l.value === getLang() }, l.label)));
  return h('header', { class: 'top' },
    h('div', { class: 'brand' }, h('span', { class: 'logo', 'aria-hidden': 'true' }, '◉'), h('div', null, h('strong', null, t('appTitle')), h('div', { class: 'sub' }, t('appSubtitle')))),
    h('nav', null, link('#/queues', t('navQueues'), S.programInstalled), link('#/actions', t('navMyActions'), S.programInstalled && can('myActions')), link('#/new', '+ ' + t('navNew'), S.programInstalled && can('create')), link('#/dashboard', t('navDashboard'), S.programInstalled), link('#/reports', t('navReports'), S.programInstalled), link('#/admin', t('navAdmin'), S.programInstalled && can('configure')), link('#/setup', t('navSetup'), S.superuser || can('configure'))),
    h('div', { class: 'user' }, langSel, h('span', { class: 'sub' }, S.me.displayName)));
}
function shell() { mount(app, nav(), main); }

async function route() {
  const hash = location.hash || '#/queues';
  const [path, qs] = hash.split('?'); const [, page, arg, sub] = path.split('/'); const query = Object.fromEntries(new URLSearchParams(qs || ''));
  for (const a of app.querySelectorAll('header nav a')) a.classList.toggle('on', hash.startsWith(a.getAttribute('href')));
  if (!S.programInstalled && page !== 'setup') { mount(main, h('div', { class: 'empty' }, t('notInstalled'), ' ', (S.superuser || can('configure')) ? h('a', { href: '#/setup' }, t('navSetup')) : null)); return; }
  try {
    if (page === 'new') renderIntake(main);
    else if (page === 'signal' && arg) await renderSignal(main, arg, sub === 'actions' ? { ...query, tab: 'actions' } : query);
    else if (page === 'actions') await renderMyActions(main);
    else if (page === 'dashboard') await renderPerformance(main, arg);
    else if (page === 'reports') await renderReports(main, query);
    else if (page === 'admin') renderAdmin(main, arg);
    else if (page === 'setup') await renderSetup(main);
    else renderQueues(main, query);
  } catch (e) { console.error(e); mount(main, h('div', { class: 'empty' }, e.message)); }
  window.scrollTo(0, 0);
}

async function boot() {
  // A task link from an email: the DHIS2 sign-in page drops what follows the #, so the target is also in the query.
  const start = taskRoute(location); if (start) history.replaceState(history.state, '', location.pathname + start);
  mount(app, h('div', { class: 'loading' }, 'Loading…'));
  try {
    await loadSession();
    await loadConfig();
    setCustomLabels(customLabelMap(cfg()));
    const ui = (S.me.settings && S.me.settings.keyUiLocale) || '';
    setLang(localStorage.getItem('sig.lang') || (['en', 'fr', 'ar'].includes(ui.slice(0, 2)) ? ui.slice(0, 2) : cfg().defaultLang || 'en'));
    setTimeZone(cfg().timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    await loadOrgUnits();
    await loadSignals();
  } catch (e) { mount(app, h('div', { class: 'empty' }, 'Startup failed: ' + e.message)); return; }
  shell();
  window.addEventListener('hashchange', () => { document.querySelectorAll('.overlay').forEach(o => o.remove()); route(); });
  await route();
  if (S.programInstalled && can('notify')) await checkTaskReminders().then(n => { if (n) toast(`${n} task reminder(s) sent`); }).catch(e => console.warn('task reminders', e.message));
  if (S.programInstalled && can('notify')) checkOverdue(S.signals).then(n => { if (n) toast(`${n} overdue reminder(s) sent`); }).catch(() => {});
}
boot();
