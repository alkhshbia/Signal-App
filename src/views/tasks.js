// Early response tasks on screen: the table inside the 7-1-7 checklist, the one form to add or update a task, and the
// "My actions" page across signals.
import { h, mount, field, select, input, textarea, formValues, toast, modal, fmtDate, fmtDateTime, emptyState, badge, localDateInput } from '../ui.js';
import { t, optLabel } from '../i18n.js';
import { S, can, isOpen, loadSignal } from '../store.js';
import { OPTION_CODES } from '../ids.js';
import { ERAS, eraLabel } from '../s717.js';
import { tasksOf, isTaskOpen, suggestEra, eraNumber, dueState, byUrgency, isLead, isMine, canUpdateTask, noticeOf, noticeProblem, saveTask, taskDraft, taskProblems, NO_ERA } from '../tasks.js';
import { sendAssignmentNotice, notifyBlocked, assignableUsers, personName, loadPeople, myTasks, openTasks } from '../task-notices.js';

const opts = (set) => OPTION_CODES[set].map(x => ({ value: x, label: optLabel(set, x) }));
export const noticeText = (status) => status && status !== 'SKIPPED' ? t('n_' + (status === 'SENDING' ? 'PENDING' : status)) : '';
export const eraOptions = () => [...ERAS.map(e => ({ value: 'ERA' + e.n, label: `ERA${e.n} · ${eraLabel(e.n, true)}` })), { value: NO_ERA, label: t('eraNone') }];
const statusBadge = (x) => badge(optLabel('actionStatus', x.v.actStatus || 'PLANNED'), 'a-' + (x.v.actStatus || 'PLANNED').toLowerCase());
const dueCell = (x) => { const d = dueState(x); return [fmtDate(x.v.actDue) || '—', d ? h('div', { class: 'sub ' + (d === 'overdue' ? 'danger' : 'warn-text') }, (d === 'overdue' ? '⚠ ' : '') + t(d === 'overdue' ? 'overdue' : 'dueSoon')) : null]; };
const followUp = (x) => [x.v.actStatus === 'BLOCKED' ? h('div', { class: 'sub' }, `${t('blocker')}: ${x.v.actBlocker || '—'} · ${t('taskNextStep')}: ${x.v.actNextStep || '—'}`) : null, x.v.actStatus === 'COMPLETED' ? h('div', { class: 'sub' }, [fmtDate(x.v.actCompleted), x.v.actOutcome].filter(Boolean).join(' · ')) : null];

async function resend(sig, task, done) {
  const st = await sendAssignmentNotice(sig.id, task.event, { again: true });
  toast(noticeText(st) || t('saved'), st === 'SENT' ? 'ok' : 'warn'); done();
}

// Tasks of one signal. showEra adds the link column, for lists that are not under one ERA.
export function taskTable(sig, tasks, { refresh, highlight, showEra = false }) {
  const lead = isLead(sig);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table compact task-table' },
    h('thead', null, h('tr', null, [t('actionType'), showEra ? t('eraLink') : null, t('assignedTo'), t('due'), t('status'), ''].filter(x => x !== null).map(x => h('th', null, x)))),
    h('tbody', null, tasks.map(x => h('tr', { id: 'task-' + x.event, class: highlight === x.event ? 'row-target' : '' },
      h('td', null, h('strong', null, optLabel('actionType', x.v.actType)), h('div', null, x.v.actDescription || ''), followUp(x)),
      showEra ? h('td', { class: 'small' }, eraNumber(x) ? 'ERA' + eraNumber(x) : x.v.actEra === NO_ERA ? t('eraNone') : badge(t('needsLink'), 'b-warn')) : null,
      h('td', null, x.v.actAssignee ? personName(x.v.actAssignee) : h('span', { class: 'muted' }, '—'), h('div', { class: 'sub' }, [x.v.actResponsible, optLabel('sector', x.v.actSector)].filter(Boolean).join(' · ')),
        lead && noticeProblem(x) ? h('div', { class: 'sub warn-text' }, '⚠ ' + noticeText(noticeOf(x).status), ' ', h('button', { class: 'link', onclick: (e) => { e.target.disabled = true; resend(sig, x, refresh); } }, t('sendAgain'))) : null),
      h('td', null, dueCell(x)), h('td', null, statusBadge(x)),
      h('td', null, canUpdateTask(x) ? h('button', { class: 'link', onclick: () => taskForm(sig, x, refresh) }, can('action') ? t('edit') : t('updateTask')) : null))))));
}

// One form for the header, a checklist row, a task list and "My actions". preset.era links it to the row it came from.
export async function taskForm(sig, prev, refresh, preset = {}) {
  const all = can('action'); const v0 = prev ? prev.v : { actStatus: 'PLANNED', actSector: sig.a.leadSector, actEra: preset.era || '' };
  const users = all ? await assignableUsers(sig).catch(() => []) : [];
  const draft = taskDraft(); // kept for as long as the form is open, so trying to save again is not a second task or email
  const type = select('actType', opts('actionType'), v0.actType);
  const era = select('actEra', eraOptions(), v0.actEra);
  let chosen = !!v0.actEra; era.addEventListener('change', () => { chosen = true; });
  type.addEventListener('change', () => { if (!chosen) era.value = suggestEra(type.value); });
  const people = users.map(u => ({ value: u.username, label: `${u.displayName} (${u.username})` }));
  if (v0.actAssignee && !users.some(u => u.username === v0.actAssignee)) people.unshift({ value: v0.actAssignee, label: personName(v0.actAssignee) });
  const status = select('actStatus', opts('actionStatus').filter(o => all || o.value !== 'CANCELLED' || v0.actStatus === 'CANCELLED'), v0.actStatus || 'PLANNED', { empty: false });
  const doneBox = h('div', { class: 'span2 form-grid' }, field(t('completedOn'), input('actCompleted', v0.actCompleted || '', 'date', { max: localDateInput() }), { required: true }), h('div', { class: 'span2' }, field(t('outcome'), textarea('actOutcome', v0.actOutcome, 2), { required: true })));
  const blockedBox = h('div', { class: 'span2' }, field(t('blocker'), textarea('actBlocker', v0.actBlocker, 2), { required: true }), field(t('taskNextStep'), textarea('actNextStep', v0.actNextStep, 2), { required: true }));
  const reopenBox = h('div', { class: 'span2' }, field(t('reopenTaskReason'), textarea('reopenReason', '', 2), { required: true }));
  const sync = () => { doneBox.hidden = status.value !== 'COMPLETED'; blockedBox.hidden = status.value !== 'BLOCKED'; reopenBox.hidden = !(v0.actStatus === 'COMPLETED' && status.value !== 'COMPLETED'); };
  status.addEventListener('change', sync); sync();
  modal({ title: (!prev ? t('doAddAction') : all ? t('edit') : t('updateTaskTitle')) + ' · ' + sig.a.key, body: h('div', { class: 'form-grid' },
    all ? [field(t('actionType'), type, { required: true }), field(t('status'), status, { required: true }),
      h('div', { class: 'span2' }, field(t('eraLink'), era, { hint: t('eraLinkHint') })),
      h('div', { class: 'span2' }, field(t('description'), textarea('actDescription', v0.actDescription, 2), { required: true })),
      field(t('assignee'), select('actAssignee', people, v0.actAssignee), { hint: people.length ? t('assigneeHint') : t('assigneeNone') }), field(t('due'), input('actDue', v0.actDue || '', 'date')),
      field(t('responsible'), input('actResponsible', v0.actResponsible)), field(t('sector'), select('actSector', opts('sector'), v0.actSector))]
      : [h('div', { class: 'span2' }, h('p', null, h('strong', null, optLabel('actionType', v0.actType)), ' · ', v0.actDescription), h('p', { class: 'sub' }, `${t('due')}: ${fmtDate(v0.actDue) || '—'}`)), field(t('status'), status, { required: true })],
    doneBox, blockedBox, reopenBox),
  onSubmit: async (form, err) => {
    const { reopenReason, ...v } = formValues(form);
    const merged = { ...v0, ...v }; if (merged.actStatus !== 'COMPLETED') { merged.actCompleted = ''; merged.actOutcome = ''; }
    const problems = taskProblems(merged, prev, { lead: isLead(sig), reason: reopenReason });
    if (problems.length) { err(problems.join(' ')); return false; }
    const r = await saveTask(sig, prev, v, { draft, reason: reopenReason, assignable: all && users.length ? users : null });
    let msg = t('saved'), kind = 'ok';
    if (r.assigned && r.task) { const st = await sendAssignmentNotice(r.sig.id, r.task.event); if (noticeText(st)) msg += ' · ' + noticeText(st); if (st !== 'SENT' && st !== 'SKIPPED') kind = 'warn'; }
    if (r.blocked && r.task) notifyBlocked(r.sig, r.task);
    toast(msg, kind, kind === 'warn' ? 9000 : 4000); refresh(); return true;
  } });
}

// ---- My actions ----
const view = { tab: 'mine', done: false };
export async function renderMyActions(root) {
  mount(root, h('p', { class: 'loading' }, t('loading')));
  await loadPeople();
  const mine = await myTasks(); const leads = S.signals.some(s => isOpen(s) && isLead(s));
  const led = leads ? (await openTasks()).filter(({ sig }) => isOpen(sig) && isLead(sig)) : [];
  const lists = {
    mine: mine.filter(({ task }) => view.done || isTaskOpen(task)),
    unassigned: led.filter(({ task }) => !task.v.actAssignee),
    follow: led.filter(({ task }) => dueState(task) === 'overdue' || task.v.actStatus === 'BLOCKED' || noticeProblem(task))
  };
  if (!leads) view.tab = 'mine';
  const sort = byUrgency(); const rows = lists[view.tab].sort((a, b) => sort(a.task, b.task));
  const again = () => renderMyActions(root);
  const openIt = async (sig, task) => { const full = await loadSignal(sig.id); const now = tasksOf(full).find(x => x.event === task.event); if (now) taskForm(full, now, again); else { toast(t('taskGone'), 'warn'); again(); } };
  const tabBtn = (k, label) => h('button', { role: 'tab', 'aria-selected': view.tab === k, class: 'queue' + (view.tab === k ? ' on' : ''), onclick: () => { view.tab = k; again(); } }, label, h('span', { class: 'count' }, lists[k].length));
  mount(root, h('div', { class: 'page-head' }, h('h1', null, t('navMyActions')), h('button', { class: 'btn', onclick: again }, '↻ ' + t('refresh'))),
    h('p', { class: 'sub' }, t('myActionsHelp')),
    h('div', { class: 'queues', role: 'tablist' }, tabBtn('mine', t('mineTab')), leads ? [h('span', { class: 'muted inline-label' }, t('leadHelp') + ':'), tabBtn('unassigned', t('leadUnassigned')), tabBtn('follow', t('leadFollow'))] : null),
    view.tab === 'mine' ? h('label', { class: 'check' }, (() => { const c = h('input', { type: 'checkbox', checked: view.done }); c.addEventListener('change', () => { view.done = c.checked; again(); }); return c; })(), t('showCompleted')) : null,
    rows.length ? h('div', { class: 'card table-wrap' }, h('table', { class: 'table task-table' },
      h('thead', null, h('tr', null, [t('action'), t('key'), t('assignedTo'), t('due'), t('status'), t('lastUpdate'), ''].map(x => h('th', null, x)))),
      h('tbody', null, rows.map(({ task, sig }) => h('tr', { class: dueState(task) === 'overdue' ? 'row-overdue' : '' },
        h('td', null, h('strong', null, optLabel('actionType', task.v.actType)), h('div', null, task.v.actDescription || ''), followUp(task)),
        h('td', null, h('a', { class: 'key', href: `#/signal/${sig.id}?tab=s717&task=${task.event}` }, sig.a.key), h('div', { class: 'sub' }, eraNumber(task) ? `ERA${eraNumber(task)} · ${eraLabel(eraNumber(task), true)}` : task.v.actEra === NO_ERA ? t('eraNone') : t('needsLink'))),
        h('td', null, task.v.actAssignee ? personName(task.v.actAssignee) : '—', noticeProblem(task) && isLead(sig) ? h('div', { class: 'sub warn-text' }, '⚠ ' + noticeText(noticeOf(task).status)) : null),
        h('td', null, dueCell(task)), h('td', null, statusBadge(task)), h('td', null, fmtDateTime(task.updatedAt || task.occurredAt)),
        h('td', null, canUpdateTask(task) ? h('button', { class: 'btn', onclick: () => openIt(sig, task) }, t('updateTask')) : null)))))) : emptyState(t('noMyActions')));
}
