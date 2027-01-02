// Recording the seven early response actions (ERA), one row at a time, each with its evidence and each change audited.
// A task or an assessment is only evidence. A row is achieved when an authorised user records it, or when the source
// states the qualifying date itself (the "initial risk assessment completed on" date of the first full assessment).
import { t } from './i18n.js';
import { compute717, dayOf, eraOf, parseEraMeta } from './s717.js';
import { S, can, loadSignal } from './store.js';
import { localDateInput, utcStamp } from './ui.js';
import { commitChanges, logPart, newEventPart, updateEventPart } from './workflow.js';

export const recordEvent = (sig) => (sig.events || []).filter(e => e.stage === 's717').slice(-1)[0] || null;
export const rec717 = (sig) => (recordEvent(sig) || { v: {} }).v;
export const k717 = (sig) => compute717(sig, rec717(sig));
export const canRecordEra = () => can('assess') || can('action') || can('triage');

// Derived attributes, for lists and DHIS2 indicators: response start = earliest achieved ERA, response done = completion.
export function responseAttrs(sig, recValues) {
  const k = compute717(sig, recValues); const at = (d) => d ? d + 'T12:00:00.000' : '';
  return { responseStartAt: at(k.initiation), responseDoneAt: at(k.completion) };
}
// The date the assessor gave for completing an assessment, else ''.
export function assessedOn(ev) { try { return JSON.parse((ev && ev.v.raAnswers) || '{}').assessedOn || ''; } catch { return ''; } }

const describe = (e) => [e.state, e.date && e.state !== 'NA' ? e.date : '', e.state === 'NA' ? e.reason : ''].filter(Boolean).join(' ');
const eraStamp = (rec, n) => JSON.stringify(['Status', 'Date', 'Reason'].map(k => rec['era' + n + k] || '').concat(parseEraMeta(rec.eraMeta)[n] || {}));

// The values and log line of one row change. Pure.
// change: { state: 'ACHIEVED', date, source: { type, id, label, note }, reason } | { state: 'NA' | 'OPEN' | 'PENDING', reason }
export function eraChange(rec, n, change, { by = (S.me && S.me.username) || '', at = utcStamp(), now = localDateInput() } = {}) {
  const key = 'era' + n; const before = eraOf(rec, n, now); const reason = String(change.reason || '').trim();
  if (change.state === 'ACHIEVED') {
    const probe = eraOf({ [key + 'Status']: 'DONE', [key + 'Date']: change.date }, n, now);
    if (probe.problem) throw new Error(t(probe.problem === 'futureDate' ? 'eraFutureDate' : 'eraNeedsDate'));
  }
  if (change.state === 'NA' && !reason) throw new Error(t('naRationale') + '?');
  // a settled row is only changed with a reason, so the history says why the result moved
  const settled = before.state === 'ACHIEVED' || before.state === 'NA';
  const same = before.state === change.state && (change.state !== 'ACHIEVED' || before.date === change.date);
  if (settled && !same && !reason) throw new Error(t('changeReason') + '?');
  const meta = parseEraMeta(rec.eraMeta); const src = change.source || {}; const note = String(src.note || '').trim();
  if (change.state === 'PENDING') delete meta[n];
  else meta[n] = Object.fromEntries(Object.entries({ src: src.type || 'MANUAL', id: src.id, note, at, by }).filter(([, v]) => v));
  const values = {
    [key + 'Status']: { ACHIEVED: 'DONE', NA: 'NA', OPEN: 'NOT_DONE', PENDING: '' }[change.state],
    [key + 'Date']: change.state === 'ACHIEVED' ? change.date : '', [key + 'Reason']: change.state === 'NA' ? reason : '', eraMeta: JSON.stringify(meta)
  };
  const after = eraOf({ ...rec, ...values }, n, now);
  return { values, text: [`ERA${n}: ${describe(before)} → ${describe(after)}`, src.label, note, reason && change.state !== 'NA' ? `${t('reason')}: ${reason}` : ''].filter(Boolean).join(' · ') };
}

// The events and attributes that write one row change, for the same import as whatever caused it.
export function eraParts(sig, n, change, { action = 'ERA_UPDATE', ...opts } = {}) {
  const ev = recordEvent(sig); const rec = rec717(sig);
  const { values, text } = eraChange(rec, n, change, opts); const merged = { ...rec, ...values };
  return { merged, events: [ev ? updateEventPart(sig, ev, values) : newEventPart(sig, 's717', values), logPart(sig, action, text)], attrs: responseAttrs(sig, merged) };
}

// Save one row. The signal is read again first: a change by someone else is reported, not overwritten.
export async function saveEra(sigOnScreen, n, change) {
  if (!canRecordEra()) throw new Error(t('needRole'));
  const sig = await loadSignal(sigOnScreen.id);
  if (eraStamp(rec717(sig), n) !== eraStamp(rec717(sigOnScreen), n)) throw new Error(t('eraStale', { n }));
  const { attrs, events } = eraParts(sig, n, change);
  return commitChanges(sig, { attrs, events });
}

// ERA2 is met by the first full assessment only. A quick assessment before verification, a reassessment, or a row that
// already has a result or a saved date never sets or moves it.
export function awaitsInitialAssessment(sig) {
  const row = eraOf(rec717(sig), 2);
  return (row.state === 'PENDING' || row.state === 'OPEN') && !row.date && !(sig.events || []).some(e => e.stage === 'risk' && e.v.raPreVerification !== 'true');
}
// What saving a risk assessment adds to its import: ERA2, when the assessor gave the day the assessment was completed.
export function riskEraParts(sig, { pre, date, riskId }) {
  if (pre || !date || !awaitsInitialAssessment(sig)) return { events: [], attrs: {} };
  return eraParts(sig, 2, { state: 'ACHIEVED', date, source: { type: 'RISK', id: riskId, label: t('initialAssessment') } }, { action: 'ERA_AUTO' });
}

// What the records already say about a row, for the user to confirm: [{ type, id, label, date, note }]. Nothing here
// counts until someone records it.
export function eraEvidence(sig, n, tasks, taskLabel) {
  // a collected sample supports ERA3 but is not laboratory confirmation
  const out = tasks.filter(x => x.v.actStatus === 'COMPLETED' && !(n === 3 && x.v.actType === 'SAMPLING'))
    .map(x => ({ type: 'TASK', id: x.event, label: taskLabel(x), date: dayOf(x.v.actCompleted) || '', note: t('evidenceTaskNote') }));
  const first = n === 2 && (sig.events || []).find(e => e.stage === 'risk' && e.v.raPreVerification !== 'true');
  if (first) out.push({ type: 'RISK', id: first.event, label: t('initialAssessment'), date: assessedOn(first) || dayOf(first.occurredAt) || '', note: assessedOn(first) ? '' : t('evidenceRiskNote') });
  return out;
}
