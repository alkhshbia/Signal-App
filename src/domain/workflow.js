// Workflow engine: every transition writes stage attribute + stage event + workflow log in ONE atomic tracker import.
import { trackerImport, newUid } from './api.js';
import { cfg, hazardGroupOf } from './config.js';
import { IDS } from './ids.js';
import { listTokens } from './lists.js';
import { optLabel } from './options.js';
import { recordDeletionRecovery } from './recovery.js';
import { splitRestricted } from './restricted.js';
import { compute717 } from './s717.js';
import { S, isOpen, loadSignal } from './store.js';
import { utcStamp, localDateInput } from './time.js';

export const TRANSITIONS = {
  RAW: ['TRIAGE', 'VERIFICATION', 'DISCARDED', 'DUPLICATE'],
  TRIAGE: ['TRIAGE', 'VERIFICATION', 'DISCARDED', 'DUPLICATE'],
  VERIFICATION: ['VERIFICATION', 'RISK_ASSESSMENT', 'DISCARDED'], // B-02: no VERIFICATION → MONITORING
  RISK_ASSESSMENT: ['EARLY_ACTION', 'MONITORING', 'CLOSED', 'RISK_ASSESSMENT'],
  EARLY_ACTION: ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'],
  MONITORING: ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'],
  CLOSED: ['REOPEN'], DISCARDED: ['REOPEN'], DUPLICATE: ['REOPEN']
};
export function allowed(from, to) { return (TRANSITIONS[from || 'RAW'] || []).includes(to); }

const attrList = (obj) => Object.entries(obj).filter(([k]) => IDS.attributes[k]).map(([k, v]) => ({ attribute: IDS.attributes[k], value: v === null || v === undefined ? '' : String(v) }));
const dvList = (obj, includeEmpty = false) => Object.entries(obj).filter(([k, v]) => IDS.des[k] && (includeEmpty || (v !== undefined && v !== null && v !== ''))).map(([k, v]) => ({ dataElement: IDS.des[k], value: v === null || v === undefined ? '' : String(v) }));

export function makeKey() {
  const d = new Date(); const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(5));
  return `SIG-${(cfg().countryCode || 'XX').toUpperCase()}-${ymd}-${[...r].map(x => A[x % A.length]).join('')}`;
}

function eventObj(sig, stageKey, values, occurredAt) {
  return { event: newUid(), program: IDS.program, programStage: IDS.stages[stageKey], enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: occurredAt || utcStamp(), status: 'COMPLETED', dataValues: dvList(values) };
}
function updateEventObj(sig, ev, values, includeEmpty = false) {
  return { event: ev.event, program: IDS.program, programStage: ev.programStage, enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: ev.occurredAt, status: 'COMPLETED', dataValues: dvList(values, includeEmpty) };
}
function logEvent(sig, from, to, action, reason) {
  return eventObj(sig, 'log', { logFrom: from || '', logTo: to || '', logAction: action, logReason: reason || '', logUser: S.me.username });
}
// G-13: keep the derived "list" attribute in step with every attribute change (only sent when it changes).
function withList(sig, attrs) {
  const next = listTokens({ ...(sig.a || {}), ...attrs });
  return next !== ((sig.a || {}).list || '') ? { ...attrs, list: next } : attrs;
}
function enrollmentObj(sig, attrs) {
  attrs = withList(sig, attrs);
  return { enrollment: sig.enrollment, trackedEntity: sig.id, program: IDS.program, orgUnit: sig.orgUnit, status: sig.enrollmentStatus || 'ACTIVE', enrolledAt: sig.enrolledAt, occurredAt: sig.occurredAt || sig.enrolledAt, attributes: attrList(attrs) };
}

// ---- Create ----
export async function createSignal(d) {
  const c = cfg(); const now = utcStamp(); const te = newUid(), en = newUid();
  const key = makeKey();
  const official = d.method === 'IBS' || (c.officialChannels || []).includes(d.source);
  const hg = hazardGroupOf(d.hazard);
  // Reporter identity and the content of restricted signals go to the Restricted details stage (1.3.0 access model).
  const split = splitRestricted(d, optLabel('hazard', d.hazard));
  const attrs = {
    key, title: split.title, stage: 'RAW', method: d.method || 'EBS', hazardGroup: hg, hazard: d.hazard, leadSector: d.leadSector || c.leadSector[hg] || 'HUMAN',
    sectors: (d.sectors || []).join(','), source: d.source, owner: d.owner || '', priority: d.priority || '', confidentiality: d.confidentiality || 'OPEN',
    onset: d.onset || '', detectedAt: d.detectedAt || now, notifiedAt: official ? now : '', stageEnteredAt: now,
    cases: d.cases || '', deaths: d.deaths || '', sourceCount: 1, historical: d.historical ? 'true' : '', ibsKey: d.ibsKey || '', externalRef: d.externalRef || '',
    origin: d.origin || (d.method === 'IBS' ? 'IBS' : 'MANUAL'), extId: d.extId || '', extUrl: d.extUrl || '', extPinnedAt: d.extPinnedAt || '', extBoards: d.extBoards || ''
  };
  for (const k of ['extId', 'extUrl', 'extPinnedAt', 'extBoards', 'ibsKey', 'externalRef']) {if (!attrs[k]) {delete attrs[k];}}
  const sig = { id: te, enrollment: en, orgUnit: d.orgUnit, enrolledAt: now, occurredAt: d.onset || now.slice(0, 10) };
  const events = [];
  events.push(eventObj(sig, 'intake', { report: split.report, reliability: d.reliability, sourceDetection: d.sourceDetection, peopleAffected: d.peopleAffected, cases: d.cases, deaths: d.deaths, animals: d.animals, animalDeaths: d.animalDeaths, place: d.place, reporterOrg: d.reporterOrg, signalDefinition: d.signalDefinition }, now));
  if (split.restricted) {events.push(eventObj(sig, 'restricted', split.restricted, now));}
  if (d.ibs) {events.push(eventObj(sig, 'ibs', d.ibs, now));}
  events.push(logEvent(sig, '', 'RAW', 'CREATED', d.method === 'IBS' ? 'Threshold rule' : ''));
  // Historical threshold periods (older than the configured window) are recorded for completeness but closed at once:
  // they are excluded from queues, SLA and automatic notifications.
  const closeNow = d.historical && d.closeHistorical;
  if (closeNow) {
    attrs.stage = 'CLOSED'; attrs.closedAt = now;
    events.push(eventObj(sig, 'closure', { closeReason: 'HISTORICAL', closeNotes: 'Historical threshold period, closed automatically by the scan.' }, now));
    events.push(logEvent(sig, 'RAW', 'CLOSED', 'CLOSE', 'Historical period'));
  }
  attrs.list = listTokens(attrs);
  const payload = {
    trackedEntities: [{ trackedEntity: te, trackedEntityType: IDS.tet, orgUnit: d.orgUnit,
      enrollments: [{ enrollment: en, program: IDS.program, orgUnit: d.orgUnit, status: 'ACTIVE', enrolledAt: now, occurredAt: sig.occurredAt, attributes: attrList(attrs), events }] }]
  };
  await trackerImport(payload);
  const full = await loadSignal(te);
  if (!closeNow) {fire('CREATED', full, {});}
  return full;
}

// ---- Generic transition ----
// opts: { to, stageEvent: {stage, values}, attrs, action, reason, extraEvents, relationships }
export async function transition(sig, opts) {
  const from = sig.a.stage || 'RAW';
  const to = opts.to || from;
  if (opts.action === 'REOPEN' && (!allowed(from, 'REOPEN') || !Object.hasOwn(TRANSITIONS, to) || allowed(to, 'REOPEN') || !opts.reason?.trim())) {
    throw new Error('Reopening requires a closed signal, an active stage and a reason.');
  }
  if (to !== from && opts.action !== 'REOPEN' && !allowed(from, to)) {throw new Error(`Transition ${from} → ${to} is not allowed.`);}
  const now = utcStamp();
  const attrs = { ...(opts.attrs || {}) };
  if (to !== from) { attrs.stage = to; attrs.stageEnteredAt = now; }
  const events = [];
  if (opts.stageEvent) {events.push(eventObj(sig, opts.stageEvent.stage, opts.stageEvent.values, now));}
  for (const e of opts.extraEvents || []) {events.push(eventObj(sig, e.stage, e.values, now));}
  events.push(...(opts.rawEvents || []));
  events.push(logEvent(sig, from, to, opts.action || 'UPDATE', opts.reason));
  Object.assign(attrs, opts.moreAttrs || {});
  const payload = { enrollments: [enrollmentObj(sig, attrs)], events };
  for (const o of opts.others || []) {
    if (o.attrs && Object.keys(o.attrs).length) {payload.enrollments.push(enrollmentObj(o.sig, o.attrs));}
    payload.events.push(...(o.events || []));
  }
  if (opts.relationships) {payload.relationships = opts.relationships;}
  await trackerImport(payload);
  const full = await loadSignal(sig.id);
  if (to !== from) {fire('STAGE', full, { from, to, reason: opts.reason });}
  if (opts.decision) {fire('DECISION', full, { decision: opts.decision, reason: opts.reason });}
  return full;
}

export async function updateEvent(sig, ev, values, extraAttrs) {
  const payload = { events: [updateEventObj(sig, ev, values)] };
  if (extraAttrs && Object.keys(extraAttrs).length) {payload.enrollments = [enrollmentObj(sig, extraAttrs)];}
  await trackerImport(payload);
  return loadSignal(sig.id);
}
export async function addEvents(sig, list, attrs, logAction, logReason) {
  const events = list.map(e => eventObj(sig, e.stage, e.values));
  if (logAction) {events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));}
  const payload = { events };
  if (attrs && Object.keys(attrs).length) {payload.enrollments = [enrollmentObj(sig, attrs)];}
  await trackerImport(payload);
  return loadSignal(sig.id);
}
export async function setAttrs(sig, attrs, logAction, logReason) {
  const payload = { enrollments: [enrollmentObj(sig, attrs)], events: logAction ? [logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason)] : [] };
  await trackerImport(payload);
  return loadSignal(sig.id);
}
export function relationship(type, fromId, toId) {
  return { relationship: newUid(), relationshipType: IDS.relationshipTypes[type], from: { trackedEntity: { trackedEntity: fromId } }, to: { trackedEntity: { trackedEntity: toId } } };
}

// Response milestones (RE-02, R-12). "Response completed" has one definition, the 7-1-7 one: each of the seven
// early response actions is done or not applicable; completion is the latest date. Operational actions feed it
// through the action → ERA mapping; the mandatory flag is kept for display only.
export function responseMilestones(sig) {
  const acts = (sig.events || []).filter(e => e.stage === 'action');
  const started = acts.filter(e => ['IN_PROGRESS', 'COMPLETED'].includes(e.v.actStatus));
  const mand = acts.filter(e => e.v.actMandatory === 'true' && e.v.actStatus !== 'CANCELLED');
  const rec = ((sig.events || []).filter(e => e.stage === 's717').slice(-1)[0] || {}).v || {};
  const allDone = !!compute717(sig, rec).allDone;
  return { started: started.length > 0, allDone, acts, mand };
}

export function reviewDate(risk) {
  const days = (cfg().sla.review || {})[risk] || 7;
  const d = new Date(Date.now() + days * 864e5); return localDateInput(d);
}

// Notification hook (set by notify.js to avoid import cycles)
let hook = null;
export function onWorkflowEvent(fn) { hook = fn; }
function fire(trigger, sig, ctx) { if (hook) {Promise.resolve().then(() => hook(trigger, sig, ctx)).catch(e => console.warn('notify failed', e));} }
export function fireManual(trigger, sig, ctx) { fire(trigger, sig, ctx); }

// ---- Change sets (R-07): one user action is one atomic tracker import ----
export function newEventPart(sig, stageKey, values, occurredAt) { return eventObj(sig, stageKey, values, occurredAt); }
export function updateEventPart(sig, ev, values, includeEmpty = true) { return updateEventObj(sig, ev, values, includeEmpty); }
export function logPart(sig, action, reason) { return logEvent(sig, sig.a.stage, sig.a.stage, action, reason); }
/** Build one payload from parts on one or more signals: [{ sig, attrs, events }] plus relationships. */
export function changePayload(parts, relationships) {
  const payload = { enrollments: [], events: [] };
  for (const p of parts) {
    if (p.attrs && Object.keys(p.attrs).length) {payload.enrollments.push(enrollmentObj(p.sig, p.attrs));}
    payload.events.push(...(p.events || []));
  }
  if (!payload.enrollments.length) {delete payload.enrollments;}
  if (relationships && relationships.length) {payload.relationships = relationships;}
  return payload;
}
/** Commit a change set in one import and reload the signal. */
export async function commitChanges(sig, { attrs, events = [], relationships, others = [] } = {}) {
  await trackerImport(changePayload([{ sig, attrs, events }, ...others], relationships));
  return loadSignal(sig.id);
}
/** Link two signals: relationship and log in one import; a signal cannot be linked to itself. */
export async function linkSignals(sig, other, type = 'relatedTo') {
  if (!other || other.id === sig.id) {throw new Error('A signal cannot be linked to itself.');}
  return commitChanges(sig, { events: [logPart(sig, 'LINKED', `${type} ${other.a.key}`)], relationships: [relationship(type, sig.id, other.id)] });
}

// ---- Generic event helpers (7-1-7 record, bottlenecks, corrective actions, enrichment) ----
// DHIS2 applies one import strategy per request, so a delete cannot share an import with its log entry. The log is
// written first with a known id; if the delete then fails, that log entry is removed again, so a failure leaves no
// half-done change (R-07).
export async function deleteEvent(sig, ev, logAction, logReason) {
  const log = logAction ? logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason) : null;
  if (log) {await trackerImport({ events: [log] });}
  try {
    await trackerImport({ events: [{ event: ev.event }] }, { strategy: 'DELETE' });
  } catch (e) {
    if (log) {
      try {
        await trackerImport({ events: [{ event: log.event }] }, { strategy: 'DELETE' });
      } catch (compensationError) {
        const marker = await recordDeletionRecovery({
          signalId: sig.id,
          signalKey: sig.a?.key,
          eventId: ev.event,
          logEventId: log.event,
          deleteError: e,
          compensationError,
        });
        e.recovery = {
          status: 'MANUAL_RECOVERY_REQUIRED',
          markerId: marker.id,
          signalId: sig.id,
          eventId: ev.event,
        };
      }
    }
    throw e;
  }
  return loadSignal(sig.id);
}
// Non-repeatable stage: update the existing event or create it; optional attributes and log entry in the same import.
export async function saveSingleton(sig, stageKey, values, { attrs, logAction, logReason } = {}) {
  const ev = (sig.events || []).filter(e => e.stage === stageKey).slice(-1)[0];
  const merged = { ...(ev ? ev.v : {}), ...values };
  const evObj = ev
    ? updateEventObj(sig, ev, merged, true)
    : eventObj(sig, stageKey, merged);
  const events = [evObj];
  if (logAction) {events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));}
  const payload = { events };
  if (attrs && Object.keys(attrs).length) {payload.enrollments = [enrollmentObj(sig, attrs)];}
  await trackerImport(payload);
  return loadSignal(sig.id);
}
// Update one repeatable event in place (values replace; empty strings clear).
export async function saveEvent(sig, stageKey, ev, values, { logAction, logReason } = {}) {
  const obj = ev
    ? updateEventObj(sig, ev, values, true)
    : eventObj(sig, stageKey, values);
  const events = [obj];
  if (logAction) {events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));}
  await trackerImport({ events });
  return loadSignal(sig.id);
}

// ---- G-13: one-time fill of the derived "list" attribute (run by an administrator) ----
/** Signals whose stored list field differs from what it should be. */
export function listFieldChanges(signals) {
  return (signals || []).filter(s => s && s.enrollment && listTokens(s.a || {}) !== ((s.a || {}).list || ''));
}
/**
 * Write the list field for every signal that needs it, in batches (one tracker import per batch, so a failed batch
 * leaves earlier batches done and later ones untouched; running it again only writes what is still missing).
 */
export async function fillListField(signals, { batchSize = 100, onProgress } = {}) {
  const todo = listFieldChanges(signals);
  let done = 0;
  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    await trackerImport({ enrollments: batch.map(s => enrollmentObj(s, {})) });
    done += batch.length;
    if (onProgress) {onProgress(done, todo.length);}
  }
  return { written: done, total: (signals || []).length };
}

/** Most signals one bulk action may change (keeps one import, and the notification step, small). */
export const BULK_LIMIT = 100
/**
 * B-01a: give several open signals a new owner (and optionally a priority).
 * Each signal is read again just before it is written, so a row that went stale is skipped, never overwritten: a signal
 * that is closed, whose owner changed since it was selected, or that already has the new owner (a retry after a partial
 * failure) is reported as skipped. The log entry's "from" value is the owner just read. One tracker import per batch,
 * each signal with its own REASSIGNED log entry. A failed batch stops the run and is reported with what was written.
 * Returns { done: [fresh signals written], skipped: [{ sig, reason }], failed: [signals], error }.
 */
export async function assignMany(signals, { owner, priority = '', reason, batchSize = 50 } = {}) {
  if (typeof owner !== 'string' || !owner.trim() || typeof reason !== 'string' || !reason.trim()) {throw new Error('Owner and reason are required.');}
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > BULK_LIMIT) {throw new Error(`Batch size must be an integer from 1 to ${BULK_LIMIT}.`);}
  const list = signals || [];
  if (!Array.isArray(list) || list.length === 0) {throw new Error('Select at least one signal.');}
  if (list.length > BULK_LIMIT) {throw new Error(`Select at most ${BULK_LIMIT} signals.`);}
  if (list.some(s => !s || typeof s.id !== 'string' || !s.id.trim()) || new Set(list.map(s => s.id)).size !== list.length) {throw new Error('Signals must have unique, non-empty IDs.');}
  const skipped = [];
  const fresh = [];
  for (let i = 0; i < list.length; i += 10) {
    const part = list.slice(i, i + 10);
    const loaded = await Promise.all(part.map(s => loadSignal(s.id).catch(() => null)));
    part.forEach((s, k) => {
      const f = loaded[k];
      if (!f) {skipped.push({ sig: s, reason: 'unreadable' });}
      else if (!isOpen(f)) {skipped.push({ sig: f, reason: 'closed' });}
      else if ((f.a.owner || '') === owner) {skipped.push({ sig: f, reason: 'already' });}
      else if ((f.a.owner || '') !== (s.a.owner || '')) {skipped.push({ sig: f, reason: 'changed' });}
      else {fresh.push(f);}
    });
  }
  const done = [];
  for (let i = 0; i < fresh.length; i += batchSize) {
    const batch = fresh.slice(i, i + batchSize);
    const enrollments = batch.map(s => enrollmentObj(s, priority ? { owner, priority } : { owner }));
    const events = batch.map(s => logEvent(s, s.a.stage, s.a.stage, 'REASSIGNED', `${s.a.owner || '∅'} → ${owner} · ${reason}`));
    try {
      await trackerImport({ enrollments, events });
    } catch (e) {
      return { done, skipped, failed: fresh.slice(i), error: (e && e.message) || String(e) };
    }
    done.push(...batch);
  }
  return { done, skipped, failed: [], error: null };
}
