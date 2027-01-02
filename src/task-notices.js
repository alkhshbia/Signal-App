// Messages about early response tasks: the email to a new assignee, the in-app reminders, and the alerts to the signal
// lead. They go out through DHIS2 (/api/email/notification and the message inbox), so the app holds no mail password.
// An assignment is marked on the task before it is sent and a reminder in `notify-state`, so a retry, a second open
// app or an ordinary edit cannot repeat it. Texts carry no title, report, place or other detail of the signal.
import { get, dsGet, dsSet, withLock } from './api.js';
import { cfg } from './config.js';
import { APP_BASE } from './appBase.js';
import { IDS } from './ids.js';
import { t, optLabel, setLangFor } from './i18n.js';
import { sendEmail, sendInbox } from './notify.js';
import { S, DE_KEY, can, loadSignal, toSignal } from './store.js';
import { dueState, eraNumber, isTaskOpen, noticeOf, tasksOf, OPEN_STATUS } from './tasks.js';
import { fmtDate } from './ui.js';
import { commitChanges, newEventPart, updateEventPart } from './workflow.js';
import { isRestricted } from './restricted.js';

const STATE = 'notify-state'; const MAX_PER_PASS = 40;
const soonKey = (id) => id + '#tsoon', lateKey = (id) => id + '#tlate', blockedKey = (id) => id + '#tblocked';
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The link says twice where to go: after the # for the app, and in the query because the DHIS2 sign-in page drops what
// follows the #. Only identifiers are in it, and the page checks access like any other.
export function taskLink(sigId, taskId, base = APP_BASE) { return `${base}index.html?open=${sigId}-${taskId}#/signal/${sigId}?tab=s717&task=${taskId}`; }
const OPEN = /^([A-Za-z][A-Za-z0-9]{10})-([A-Za-z][A-Za-z0-9]{10})$/;
// The app route an address asks for, or null when it needs no change.
export function taskRoute({ search = '', hash = '' } = {}) {
  const found = OPEN.exec(new URLSearchParams(search).get('open') || ''); if (!found) return null;
  return hash.replace(/^#\/?/, '') ? hash : `#/signal/${found[1]}?tab=s717&task=${found[2]}`;
}

// Messages are written in the language set for the app, because the recipient's own choice is not known.
const inAppLang = (fn) => setLangFor(cfg().defaultLang || 'en', fn);
const contextOf = (sig, task) => { const n = eraNumber(task); return { key: sig.a.key, action: optLabel('actionType', task.v.actType), era: n ? 'ERA' + n : t('eraNone'), due: fmtDate(task.v.actDue) || '—', link: taskLink(sig.id, task.event), user: S.me.displayName }; };

// { id, username, email } of a user; denied when this account may not read it.
async function findUser(username) {
  try { const r = await get(`/users?fields=id,username,displayName,email&filter=username:eq:${encodeURIComponent(username)}&paging=false`); if (r.users && r.users[0]) return { ...r.users[0], denied: false }; } catch { /* try the lookup below */ }
  const u = await get(`/userLookup/${encodeURIComponent(username)}`).catch(() => null);
  return u && u.id ? { id: u.id, username, email: '', denied: true } : null;
}

const writeNotice = (sig, task, status, id, extra = []) => commitChanges(sig, { events: [updateEventPart(sig, task, { actNotice: `${status}|${id}` }), ...extra] });

// Email the assignee; only when the email cannot be sent, a DHIS2 message instead (DHIS2 may email that one itself, so
// the two are never sent together). Returns { status, to }.
async function deliver(sig, task) {
  const { subject, body } = inAppLang(() => { const c = contextOf(sig, task); return { subject: t('taskMailSubject', c), body: t('taskMailBody', c) }; });
  const user = await findUser(task.v.actAssignee);
  if (!user) return { status: 'FAILED', to: task.v.actAssignee, subject };
  let status = user.denied || !S.canSendEmail ? 'NO_RIGHT' : emailRe.test(user.email || '') ? 'SENT' : 'NO_EMAIL';
  if (status === 'SENT') { try { await sendEmail([user.email], subject, body); } catch (e) { console.warn('assignment email', e.message); status = 'FAILED'; } }
  if (status !== 'SENT') await sendInbox([user], subject, body).catch(e => console.warn('assignment message', e.message));
  return { status, to: status === 'SENT' ? user.email : `inbox: ${user.username}`, subject };
}

// Tell the current assignee, once per assignment. `again` is the lead's "Send again" after a failure. Never throws: the
// assignment is already saved. Returns SENT, NO_EMAIL, NO_RIGHT, FAILED, OFF, PENDING (not tried or not known) or
// SKIPPED (this assignment was already tried).
export async function sendAssignmentNotice(sigId, taskId, { again = false, lock } = {}) {
  try {
    const { ran, value } = await withLock('notice-' + taskId, async () => {
      const sig = await loadSignal(sigId); const task = tasksOf(sig).find(x => x.event === taskId);
      const { status: saved, id } = task ? noticeOf(task) : {};
      if (!id || !task.v.actAssignee || saved === 'SENT') return 'SKIPPED';
      if (!cfg().autoNotify && !again) { if (saved !== 'OFF') await writeNotice(sig, task, 'OFF', id); return 'OFF'; }
      if (saved !== 'PENDING' && !again) return 'SKIPPED';
      // marked before it is sent: if the app is closed half way, the lead sees it unconfirmed and no one gets it twice
      await writeNotice(sig, task, 'SENDING', id);
      const { status, to, subject } = await deliver(sig, task).catch(e => { console.warn('assignment notice', e.message); return { status: 'FAILED', to: task.v.actAssignee, subject: '' }; });
      await writeNotice(sig, task, status, id, [newEventPart(sig, 'notification', { notTemplate: 'Task assignment', notRecipients: to, notSubject: subject.slice(0, 230), notStatus: status })]);
      return status;
    }, { owner: S.me.username, ...lock });
    return ran ? value : 'PENDING';
  } catch (e) { console.warn('assignment notice', e.message); return 'PENDING'; }
}

// The reminders a task needs now, given what was sent before. Pure: [{ key, stamp, to, text }]; to [] = the managers.
export function taskMessages(task, sig, state, now) {
  const out = []; const id = task.event, due = dueState(task, now), v = task.v; const lead = sig.a.owner ? [sig.a.owner] : [];
  if (due === 'soon' && v.actAssignee && state[soonKey(id)] !== v.actDue) out.push({ key: soonKey(id), stamp: v.actDue, to: [v.actAssignee], text: 'taskSoonMsg' });
  if (due === 'overdue' && state[lateKey(id)] !== v.actDue) {
    if (v.actAssignee) out.push({ key: lateKey(id), stamp: v.actDue, to: [v.actAssignee], text: 'taskLateMsg' });
    if (v.actAssignee !== sig.a.owner || !v.actAssignee) out.push({ key: lateKey(id), stamp: v.actDue, to: lead, text: 'taskLateLeadMsg' });
  }
  if (v.actStatus === 'BLOCKED' && !state[blockedKey(id)]) out.push({ key: blockedKey(id), stamp: '1', to: lead, text: 'taskBlockedMsg' });
  return out;
}
async function sendReminder(sig, task, m) {
  const users = m.to.length ? (await Promise.all(m.to.map(findUser))).filter(Boolean) : ((await get(`/userGroups/${IDS.userGroups.managers}?fields=users[id,username]`)).users || []);
  if (!users.length) throw new Error('no recipient');
  const { subject, body } = inAppLang(() => { const c = contextOf(sig, task); return { subject: `[${sig.a.key}] ${t(m.text)}`, body: `${t('taskLine', c)}\n${c.link}` }; });
  await sendInbox(users, subject, body);
}
// The state is saved after each task, so a pass that stops half way does not repeat what was delivered.
async function sendDue(pairs, { now, forceBlocked, lock } = {}) {
  const { value } = await withLock(STATE, async () => {
    const state = (await dsGet(STATE, {})) || {}; let sent = 0;
    for (const { task, sig } of pairs) {
      if (sent >= MAX_PER_PASS) break;
      const before = JSON.stringify(state); const k = blockedKey(task.event);
      // a task that was unblocked can be reported again the next time it is blocked
      if (task.v.actStatus !== 'BLOCKED' || forceBlocked) delete state[k];
      const done = {};
      for (const m of taskMessages(task, sig, state, now)) { try { await sendReminder(sig, task, m); done[m.key] = m.stamp; sent++; } catch (e) { console.warn('task reminder', task.event, e.message); } }
      Object.assign(state, done);
      if (JSON.stringify(state) !== before) await dsSet(STATE, state);
    }
    return sent;
  }, { owner: S.me.username, ...lock });
  return value || 0;
}
// Tell the lead at once that a task is blocked. It waits for a reminder pass that is running, and outlasts a lock left by
// a browser that was closed half way, so callers do not wait for it. Never throws; if it fails the next pass tries again.
export async function notifyBlocked(sig, task, { lock = { tries: 90, waitMs: 1500 } } = {}) {
  if (!cfg().autoNotify) return 0;
  return sendDue([{ task, sig }], { forceBlocked: true, lock }).catch(e => { console.warn('blocked task', e.message); return 0; });
}

// ---- Tasks across signals ----
const EVENT_FIELDS = 'event,programStage,trackedEntity,enrollment,orgUnit,occurredAt,createdAt,updatedAt,dataValues[dataElement,value]';
async function readTasks(filter) {
  const out = [];
  for (let page = 1; page <= 50; page++) {
    const r = await get(`/tracker/events?program=${IDS.program}&programStage=${IDS.stages.action}&orgUnitMode=ACCESSIBLE&filter=${encodeURIComponent(filter)}&fields=${EVENT_FIELDS}&page=${page}&pageSize=200`);
    const list = r.events || r.instances || [];
    out.push(...list.map(ev => ({ ...ev, stage: 'action', v: Object.fromEntries((ev.dataValues || []).map(d => [DE_KEY[d.dataElement] || d.dataElement, d.value])) })));
    if (list.length < 200) break;
  }
  return out;
}
// Only tasks of signals this user can read; one whose signal is missing or restricted to others is left out.
async function paired(tasks) {
  const byId = new Map(S.signals.map(s => [s.id, s]));
  for (const id of new Set(tasks.map(x => x.trackedEntity))) if (!byId.has(id)) {
    const te = await get(`/tracker/trackedEntities/${id}?program=${IDS.program}&fields=trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status]`).catch(() => null);
    if (te) byId.set(id, toSignal(te));
  }
  return tasks.map(task => ({ task, sig: byId.get(task.trackedEntity) })).filter(({ sig }) => sig && (!isRestricted(sig) || can('viewConfidential')));
}
export const myTasks = async () => paired(await readTasks(`${IDS.des.actAssignee}:eq:${S.me.username}`));
export const openTasks = async () => paired(await readTasks(`${IDS.des.actStatus}:in:${OPEN_STATUS.join(';')}`));

// The reminder pass, when someone who can notify opens the app (DHIS2 apps have no server timer): due soon, overdue and
// blocked tasks, and assignment emails that were saved but never tried.
export async function checkTaskReminders({ now } = {}) {
  if (!cfg().autoNotify) return 0;
  const pairs = (await openTasks()).filter(({ task, sig }) => sig.a.historical !== 'true' && isTaskOpen(task));
  for (const { task, sig } of pairs.filter(p => p.task.v.actAssignee && noticeOf(p.task).status === 'PENDING').slice(0, 10)) await sendAssignmentNotice(sig.id, task.event);
  return sendDue(pairs, { now });
}

// ---- People a task can be assigned to ----
let people = null;
// Members of the groups that can write a task, with the org units they work in.
async function responders() {
  if (people) return people;
  const byName = new Map(); let known = true;
  const ids = ['triage', 'assessors', 'managers'].map(k => IDS.userGroups[k]);
  try {
    const r = await get(`/users?fields=username,displayName,disabled,organisationUnits[id]&filter=userGroups.id:in:[${ids.join(',')}]&paging=false`);
    for (const u of r.users || []) byName.set(u.username, u);
  } catch { known = false; }
  if (!byName.size) { const r = await get(`/userGroups?fields=users[username,displayName]&filter=id:in:[${ids.join(',')}]&paging=false`).catch(() => ({})); for (const g of r.userGroups || []) for (const u of g.users || []) byName.set(u.username, u); known = false; }
  if (ids.some(id => (S.me.userGroups || []).some(g => g.id === id)) && !byName.has(S.me.username)) byName.set(S.me.username, S.me);
  people = { list: [...byName.values()].filter(u => !u.disabled).sort((a, b) => a.displayName.localeCompare(b.displayName)), known };
  return people;
}
// Those whose org units cover the signal. When this account may not read org units of users, everyone in the groups is
// offered and DHIS2 still refuses access to anyone outside their area.
export async function assignableUsers(sig) {
  const { list, known } = await responders(); const path = ((S.ous.get(sig.orgUnit) || {}).path || '').split('/').filter(Boolean);
  return list.filter(u => !known || !u.organisationUnits || u.organisationUnits.some(o => path.includes(o.id)));
}
export const personName = (username) => { const u = people && people.list.find(x => x.username === username); return (u && u.displayName) || username || ''; };
export const loadPeople = () => responders().catch(() => null);
