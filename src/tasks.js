// Early response tasks: who is accountable, what state they are in and how they change. A task never changes an ERA:
// it can be finished while the ERA is open, and stay open after the ERA is achieved.
import { newUid } from './api.js';
import { t, optLabel } from './i18n.js';
import { ACTION_TO_ERA, daysBetween } from './s717.js';
import { S, can, loadSignal } from './store.js';
import { localDateInput } from './ui.js';
import { commitChanges, logPart, newEventPart, updateEventPart } from './workflow.js';

export const OPEN_STATUS = ['PLANNED', 'IN_PROGRESS', 'BLOCKED'];
// Linked on purpose to no ERA: a task of the wider response. An empty link means nobody has reviewed it yet.
export const NO_ERA = 'NONE';
export const DUE_SOON_DAYS = 2;
const FIELDS = ['actType', 'actDescription', 'actStatus', 'actSector', 'actResponsible', 'actAssignee', 'actDue', 'actCompleted', 'actEra', 'actBlocker', 'actNextStep', 'actOutcome'];
// What the person a task is assigned to may change on it without the role that manages actions.
const ASSIGNEE_FIELDS = ['actStatus', 'actCompleted', 'actBlocker', 'actNextStep', 'actOutcome'];
const text = (v) => String(v ?? '').trim();

export const tasksOf = (sig) => (sig.events || []).filter(e => e.stage === 'action');
export const isTaskOpen = (x) => OPEN_STATUS.includes(x.v.actStatus || 'PLANNED');
export const suggestEra = (actType) => (ACTION_TO_ERA[actType] ? 'ERA' + ACTION_TO_ERA[actType] : '');
export const eraNumber = (x) => Number((/^ERA([1-7])$/.exec(x.v.actEra || '') || [])[1]) || null;
export const tasksForEra = (sig, n) => tasksOf(sig).filter(x => eraNumber(x) === n);
export const unlinkedTasks = (sig) => tasksOf(sig).filter(x => !eraNumber(x));

// 'overdue', 'soon' or '' for an open task with a due date.
export function dueState(x, now = localDateInput()) {
  if (!isTaskOpen(x) || !x.v.actDue) return '';
  const left = daysBetween(now, x.v.actDue);
  return left < 0 ? 'overdue' : left <= DUE_SOON_DAYS ? 'soon' : '';
}
// Overdue first, then due soon, then blocked, then the rest by due date.
export function byUrgency(now = localDateInput()) {
  const rank = (x) => { const d = dueState(x, now); return d === 'overdue' ? 0 : d === 'soon' ? 1 : x.v.actStatus === 'BLOCKED' ? 2 : isTaskOpen(x) ? 3 : 4; };
  return (a, b) => rank(a) - rank(b) || String(a.v.actDue || '9999').localeCompare(String(b.v.actDue || '9999'));
}

// The signal lead: its owner, or a manager. They reopen tasks and deal with emails that failed.
export const isLead = (sig, me = S.me && S.me.username) => can('reopen') || (!!me && sig.a.owner === me);
export const isMine = (x, me = S.me && S.me.username) => !!me && x.v.actAssignee === me;
// DHIS2 lets the triage group write task events, so a triage officer who is assigned a task can report on it.
export const canUpdateTask = (x) => can('action') || (isMine(x) && can('triage'));

// The state of the assignment email, "STATUS|assignment": PENDING, SENDING, SENT, NO_EMAIL, NO_RIGHT, FAILED, OFF or ''.
export function noticeOf(x) { const [status = '', id = ''] = String(x.v.actNotice || '').split('|'); return { status, id }; }
export const noticeProblem = (x) => isTaskOpen(x) && !!x.v.actAssignee && ['PENDING', 'SENDING', 'NO_EMAIL', 'NO_RIGHT', 'FAILED', 'OFF'].includes(noticeOf(x).status);

// What is wrong with a task's new values, as messages. prev is the saved task, null for a new one.
export function taskProblems(values, prev, { now = localDateInput(), lead = false, reason = '' } = {}) {
  const out = []; const before = prev ? prev.v : {};
  const missing = [['actionType', values.actType], ['status', values.actStatus], ['description', values.actDescription]].filter(([, v]) => !text(v)).map(([k]) => t(k));
  const changed = (k) => text(values[k]) !== text(before[k]);
  const becomes = (st) => values.actStatus === st && (before.actStatus !== st || ['actCompleted', 'actOutcome', 'actBlocker', 'actNextStep'].some(changed));
  if (becomes('COMPLETED')) {
    if (!text(values.actCompleted)) missing.push(t('completedOn'));
    if (!text(values.actOutcome)) missing.push(t('outcome'));
    if (text(values.actCompleted) > now) out.push(t('taskFutureDate'));
  }
  if (becomes('BLOCKED')) {
    if (!text(values.actBlocker)) missing.push(t('blocker'));
    if (!text(values.actNextStep)) missing.push(t('taskNextStep'));
  }
  if (missing.length) out.unshift(t('missingInfo') + ': ' + missing.join(', '));
  if (before.actStatus === 'COMPLETED' && values.actStatus !== 'COMPLETED') {
    if (!lead) out.push(t('reopenLeadOnly')); else if (!text(reason)) out.push(t('reopenTaskReason') + '?');
  }
  return out;
}

const LABEL = { actType: v => optLabel('actionType', v), actStatus: v => optLabel('actionStatus', v), actSector: v => optLabel('sector', v) };
const changeText = (before, after) => FIELDS.filter(k => text(before[k]) !== text(after[k])).map(k => { const show = (v) => text(v) ? (LABEL[k] ? LABEL[k](v) : text(v)) : '∅'; return `${k.slice(3)}: ${show(before[k])} → ${show(after[k])}`; }).join('; ');

// Identifiers for one filled-in form. They stay the same when a save is tried again, so a retry is not a second task
// or a second email.
export const taskDraft = () => ({ event: newUid(), assignment: newUid() });

// Save a new or changed task in one import with its log lines. The signal is read again first: a retry of a save that
// had arrived changes nothing, and a change by someone else is reported instead of overwritten.
// Returns { sig, task, assigned, blocked }; assigned means this save set a new assignee, so the caller sends the email.
export async function saveTask(sigOnScreen, prevOnScreen, input, { draft, reason = '', assignable = null } = {}) {
  const sig = await loadSignal(sigOnScreen.id);
  const id = prevOnScreen ? prevOnScreen.event : draft.event;
  const prev = tasksOf(sig).find(x => x.event === id) || null;
  if (prevOnScreen && !prev) throw new Error(t('taskGone'));
  const before = prev ? prev.v : {}; const base = prevOnScreen ? prevOnScreen.v : {};
  const values = Object.fromEntries(FIELDS.map(k => [k, text(k in input ? input[k] : before[k])]));
  if (values.actStatus !== 'COMPLETED') { values.actCompleted = ''; values.actOutcome = ''; }
  if (values.actStatus !== 'BLOCKED') { values.actBlocker = ''; values.actNextStep = ''; }

  const changed = FIELDS.filter(k => values[k] !== text(before[k]));
  if (prev && !changed.length) return { sig, task: prev, assigned: !!draft && !!before.actAssignee && noticeOf(prev).id === draft.assignment, blocked: false };
  if (prev && FIELDS.some(k => text(before[k]) !== text(base[k]))) throw new Error(t('taskStale'));

  // the rules are checked here too, not only on the form
  const all = can('action');
  if (!all && !(prev && canUpdateTask(prev))) throw new Error(t('needRole'));
  if (!all && changed.some(k => !ASSIGNEE_FIELDS.includes(k))) throw new Error(t('assigneeLimits'));
  const problems = taskProblems(values, prev, { lead: isLead(sig), reason });
  if (problems.length) throw new Error(problems.join(' '));
  const reassigned = values.actAssignee !== text(before.actAssignee); const assigned = reassigned && !!values.actAssignee;
  if (assigned && assignable && !assignable.some(u => u.username === values.actAssignee)) throw new Error(t('assigneeNoAccess'));
  if (reassigned) values.actNotice = assigned ? `PENDING|${(draft && draft.assignment) || newUid()}` : '';

  const name = optLabel('actionType', values.actType);
  const only = Object.fromEntries(Object.entries(values).filter(([k]) => k === 'actNotice' || changed.includes(k)));
  const events = [prev ? updateEventPart(sig, prev, only) : newEventPart(sig, 'action', values, id)];
  if (!prev) events.push(logPart(sig, 'ACTION_ADDED', `${name}: ${optLabel('actionStatus', values.actStatus)}`));
  else if (before.actStatus === 'COMPLETED' && values.actStatus !== 'COMPLETED') events.push(logPart(sig, 'ACTION_REOPENED', `${name}: ${changeText(before, values)} · ${text(reason)}`));
  else events.push(logPart(sig, 'ACTION_UPDATED', `${name}: ${changeText(before, values)}`));
  if (reassigned) events.push(logPart(sig, 'ACTION_ASSIGNED', `${name}: ${text(before.actAssignee) || '∅'} → ${values.actAssignee || '∅'}`));
  const full = await commitChanges(sig, { events });
  return { sig: full, task: tasksOf(full).find(x => x.event === id) || null, assigned, blocked: values.actStatus === 'BLOCKED' && before.actStatus !== 'BLOCKED' };
}
