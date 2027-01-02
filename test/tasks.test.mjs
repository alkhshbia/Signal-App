import { server, reset, as, fresh, IDS, cfg } from './fake-dhis2.mjs';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { saveTask, taskDraft, tasksOf, noticeOf, suggestEra } from '../src/tasks.js';
import { sendAssignmentNotice, checkTaskReminders, notifyBlocked, taskMessages, taskRoute, taskLink } from '../src/task-notices.js';
import { saveEra, k717, rec717, riskEraParts, eraEvidence } from '../src/era-record.js';
import { commitChanges, newEventPart, transition } from '../src/workflow.js';

let sig; beforeEach(async () => { sig = await reset(); });
const input = (x = {}) => ({ actType: 'SAMPLING', actDescription: 'Collect', actStatus: 'PLANNED', actEra: 'ERA3', actAssignee: 'triage', actDue: '2026-12-30', ...x });
const add = async (x, draft = taskDraft()) => { const r = await saveTask(await fresh(), null, input(x), { draft }); if (r.assigned) await sendAssignmentNotice(sig.id, r.task.event); return { draft, task: tasksOf(await fresh()).find(y => y.event === draft.event) }; };
const change = async (task, x, opts) => { const r = await saveTask(await fresh(), task, x, { draft: taskDraft(), ...opts }); const st = r.assigned ? await sendAssignmentNotice(sig.id, task.event) : null; return { st, task: tasksOf(await fresh()).find(y => y.event === task.event) }; };

test('an assignment sends one email, without the signal title, and a retry sends nothing more', async () => {
  const { draft, task } = await add(); assert.equal(server.mails.length, 1); const m = server.mails[0];
  assert.deepEqual(m.to, ['triage@example.org']); assert.match(m.message, /SIG-XX-1/); assert.match(m.message, /ERA3/); assert.doesNotMatch(m.subject + m.message, /Secret/); assert.equal(server.messages.length, 0);
  assert.equal(noticeOf(task).status, 'SENT');
  const again = await saveTask(sig, null, input(), { draft }); assert.equal(again.assigned, true); assert.equal(await sendAssignmentNotice(sig.id, task.event), 'SKIPPED');
  assert.equal(tasksOf(await fresh()).length, 1); assert.equal(server.mails.length, 1);
});
test('an ordinary edit sends nothing; a new assignee gets one', async () => {
  let { task } = await add(); ({ task } = await change(task, { actDue: '2027-01-05' })); assert.equal(server.mails.length, 1);
  await change(task, { actAssignee: 'assessor' }); assert.equal(server.mails.length, 2); assert.deepEqual(server.mails[1].to, ['assessor@example.org']);
});
test('no address, no right or a failed send keep the assignment and show on the task; the lead can send again', async () => {
  let { task } = await add({ actAssignee: 'nomail' }); assert.equal(task.v.actAssignee, 'nomail'); assert.equal(noticeOf(task).status, 'NO_EMAIL'); assert.equal(server.messages.length, 1);
  server.failMail = true; ({ task } = await add()); assert.equal(noticeOf(task).status, 'FAILED');
  server.failMail = false; assert.equal(await sendAssignmentNotice(sig.id, task.event, { again: true }), 'SENT'); assert.equal(server.mails.length, 1);
  server.denyUsers = true; ({ task } = await add()); assert.equal(noticeOf(task).status, 'NO_RIGHT'); assert.equal(server.mails.length, 1);
  server.denyUsers = false; cfg().autoNotify = false; ({ task } = await add()); assert.equal(noticeOf(task).status, 'OFF');
});
test('the assignee reports on the task but cannot redefine it; others cannot touch it', async () => {
  const { task } = await add(); await as('triage', 'triage');
  await assert.rejects(change(task, { actDescription: 'Other' }), /report on a task/);
  const r = await change(task, { actStatus: 'BLOCKED', actBlocker: 'No kits', actNextStep: 'Order' }); assert.equal(r.task.v.actBlocker, 'No kits');
  await as('someone', 'triage'); await assert.rejects(change(r.task, { actStatus: 'IN_PROGRESS' }), /role/);
  await as('viewer', 'viewers'); await assert.rejects(add(), /role/);
});
test('blocked and completed need their details; only a lead reopens, with a reason', async () => {
  let { task } = await add(); await assert.rejects(change(task, { actStatus: 'BLOCKED' }), /blocking/); await assert.rejects(change(task, { actStatus: 'COMPLETED' }), /Outcome/);
  ({ task } = await change(task, { actStatus: 'COMPLETED', actCompleted: '2026-12-20', actOutcome: 'Done' }));
  await assert.rejects(change(task, { actStatus: 'IN_PROGRESS' }), /Reason/);
  await as('assessor', 'assessors'); await assert.rejects(change(task, { actStatus: 'IN_PROGRESS' }, { reason: 'x' }), /owner or a manager/);
  await as('manager', 'managers'); ({ task } = await change(task, { actStatus: 'IN_PROGRESS' }, { reason: 'Wrong sample' })); assert.equal(task.v.actCompleted, undefined);
});
test('a change by someone else is reported, not overwritten', async () => { const { task } = await add(); await change(task, { actDue: '2027-01-09' }); await assert.rejects(change(task, { actDue: '2027-01-10' }), /someone else/); });
test('finished sampling leaves ERA3 open, and open tasks do not change an achieved ERA', async () => {
  const { task } = await add(); await change(task, { actStatus: 'COMPLETED', actCompleted: '2026-12-20', actOutcome: 'Sent' });
  const s = await fresh(); assert.equal(k717(s).eras[2].state, 'PENDING'); assert.deepEqual(eraEvidence(s, 3, tasksOf(s), () => 'x'), []); assert.equal(suggestEra('SAMPLING'), 'ERA3');
  await add({ actType: 'IPC', actEra: 'ERA4' }); await saveEra(await fresh(), 4, { state: 'ACHIEVED', date: '2026-12-21' }); assert.equal(k717(await fresh()).eras[3].state, 'ACHIEVED');
});
test('ERA2 comes from the stated date of the first full assessment only; later ones never move it', async () => {
  const assess = async (date, pre) => { const s = await fresh(); const p = riskEraParts(s, { pre, date, riskId: 'RiskAAAAAA1' }); await commitChanges(s, { attrs: p.attrs, events: [...p.events, newEventPart(s, 'risk', { raPreVerification: pre ? 'true' : '', raDecided: 'HIGH' })] }); return rec717(await fresh()).era2Date; };
  assert.equal(await assess('2026-12-10', true), undefined); assert.equal(await assess('2026-12-14', false), '2026-12-14'); assert.equal(await assess('2026-12-20', false), '2026-12-14');
});
test('recording, changing and reopening an ERA is audited and recalculates the result', async () => {
  await saveEra(await fresh(), 1, { state: 'ACHIEVED', date: '2026-12-14', source: { type: 'NOTE', note: 'Report 4' } });
  await assert.rejects(saveEra(sig, 1, { state: 'ACHIEVED', date: '2026-12-15' }), /someone else/);
  await assert.rejects(saveEra(await fresh(), 1, { state: 'ACHIEVED', date: '2026-12-15' }), /Reason/);
  await assert.rejects(saveEra(await fresh(), 2, { state: 'NA' }), /\?/); await assert.rejects(saveEra(await fresh(), 2, { state: 'ACHIEVED', date: '2999-01-01' }), /future/);
  for (let n = 2; n <= 7; n++) await saveEra(await fresh(), n, { state: 'NA', reason: 'none' });
  assert.equal(server.attrs[IDS.attributes.responseDoneAt], '2026-12-14T12:00:00.000');
  await saveEra(await fresh(), 1, { state: 'OPEN', reason: 'Team recalled' }); const s = await fresh(); assert.equal(server.attrs[IDS.attributes.responseDoneAt], ''); assert.equal(k717(s).eras[0].state, 'OPEN');
  assert.ok(s.events.some(e => e.stage === 'log' && /ERA1: ACHIEVED 2026-12-14 → OPEN.*Team recalled/.test(e.v.logReason)));
});
test('reminders: due soon, overdue to assignee and lead, blocked to lead; each once, and again for a new due date', async () => {
  const { task } = await add({ actDue: '2026-12-30' }); assert.equal(await checkTaskReminders({ now: '2026-12-20' }), 0);
  assert.equal(await checkTaskReminders({ now: '2026-12-29' }), 1); assert.equal(await checkTaskReminders({ now: '2026-12-29' }), 0);
  assert.equal(await checkTaskReminders({ now: '2026-12-31' }), 2); assert.equal(await checkTaskReminders({ now: '2027-01-01' }), 0);
  assert.deepEqual(server.messages.map(m => m.to[0]), ['id-triage', 'id-triage', 'id-manager']); assert.doesNotMatch(JSON.stringify(server.messages), /Secret/); assert.equal(server.mails.length, 1);
  const s = { a: {} }; const m = taskMessages({ event: 'x', v: { ...task.v, actStatus: 'BLOCKED', actDue: '' } }, s, {}, '2026-12-20'); assert.deepEqual([m.length, m[0].to], [1, []]);
});
test('a task link survives a sign-in that drops the part after #', () => { const u = new URL(taskLink('SignalAAAA1', 'TaskAAAAAA1')); assert.equal(taskRoute({ search: u.search, hash: '' }), u.hash); assert.equal(taskRoute({ search: '?open=<x>', hash: '' }), null); });
test('suggested actions of a risk decision are created unassigned, without any email', async () => { await transition(sig, { to: 'EARLY_ACTION', extraEvents: [{ stage: 'action', values: { actType: 'IPC', actStatus: 'PLANNED', actEra: 'ERA4' } }], action: 'RISK' }); assert.equal(tasksOf(await fresh()).length, 1); assert.equal(server.mails.length, 0); });
test('the whole email is in the app\u2019s language, whatever language the sender reads', async () => { cfg().defaultLang = 'fr'; await add(); assert.match(server.mails[0].subject, /Prélèvement/); assert.match(server.mails[0].message, /Prélèvement/); });
test('the blocked alert waits for a lock someone else holds, takes over a stale one, and is sent once', async () => {
  const { task } = await add({ actDue: '' }); const r = await change(task, { actStatus: 'BLOCKED', actBlocker: 'No kits', actNextStep: 'Order' }); const lock = { tries: 20, waitMs: 5 };
  server.store.set('signal-app/lock-notify-state', JSON.stringify({ owner: 'x', at: Date.now() })); setTimeout(() => server.store.delete('signal-app/lock-notify-state'), 30); assert.equal(await notifyBlocked(sig, r.task, { lock }), 1);
  assert.equal(await checkTaskReminders({ now: '2026-12-20' }), 0); assert.equal(server.messages.length, 1);
  server.store.set('signal-app/lock-notify-state', JSON.stringify({ owner: 'x', at: Date.now() - 130000 })); assert.equal(await notifyBlocked(sig, r.task, { lock }), 1); assert.equal(server.store.has('signal-app/lock-notify-state'), false);
});
