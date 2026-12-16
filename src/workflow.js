// Workflow engine: every transition writes stage attribute + stage event + workflow log in ONE atomic tracker import.
import { trackerImport, newUid } from './api.js';
import { IDS } from './ids.js';
import { cfg, hazardGroupOf } from './config.js';
import { S, loadSignal } from './store.js';
import { utcStamp, localDateInput } from './ui.js';
import { optLabel } from './i18n.js';
import { splitRestricted } from './restricted.js';

export const TRANSITIONS = {
  RAW: ['TRIAGE', 'VERIFICATION', 'DISCARDED', 'DUPLICATE'],
  TRIAGE: ['TRIAGE', 'VERIFICATION', 'DISCARDED', 'DUPLICATE'],
  VERIFICATION: ['VERIFICATION', 'RISK_ASSESSMENT', 'DISCARDED'],
  RISK_ASSESSMENT: ['EARLY_ACTION', 'MONITORING', 'CLOSED', 'RISK_ASSESSMENT'],
  EARLY_ACTION: ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'],
  MONITORING: ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'],
  CLOSED: ['REOPEN'], DISCARDED: ['REOPEN'], DUPLICATE: ['REOPEN']
};
export function allowed(from, to) { return (TRANSITIONS[from || 'RAW'] || []).includes(to); }

const attrList = (obj) => Object.entries(obj).filter(([k]) => IDS.attributes[k]).map(([k, v]) => ({ attribute: IDS.attributes[k], value: v === null || v === undefined ? '' : String(v) }));
const dvList = (obj) => Object.entries(obj).filter(([k, v]) => IDS.des[k] && v !== undefined && v !== null && v !== '').map(([k, v]) => ({ dataElement: IDS.des[k], value: String(v) }));

export function makeKey() {
  const d = new Date(); const ymd = d.toISOString().slice(0, 10).replace(/-/g, '');
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(5));
  return `SIG-${(cfg().countryCode || 'XX').toUpperCase()}-${ymd}-${[...r].map(x => A[x % A.length]).join('')}`;
}

function eventObj(sig, stageKey, values, occurredAt) {
  return { event: newUid(), program: IDS.program, programStage: IDS.stages[stageKey], enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: occurredAt || utcStamp(), status: 'COMPLETED', dataValues: dvList(values) };
}
function logEvent(sig, from, to, action, reason) {
  return eventObj(sig, 'log', { logFrom: from || '', logTo: to || '', logAction: action, logReason: reason || '', logUser: S.me.username });
}
function enrollmentObj(sig, attrs) {
  return { enrollment: sig.enrollment, trackedEntity: sig.id, program: IDS.program, orgUnit: sig.orgUnit, status: sig.enrollmentStatus || 'ACTIVE', enrolledAt: sig.enrolledAt, occurredAt: sig.occurredAt || sig.enrolledAt, attributes: attrList(attrs) };
}

// ---- Create ----
export async function createSignal(d) {
  const c = cfg(); const now = utcStamp(); const te = newUid(), en = newUid();
  const key = makeKey();
  const official = d.method === 'IBS' || (c.officialChannels || []).includes(d.source);
  const hg = hazardGroupOf(d.hazard);
  const split = splitRestricted(d, optLabel('hazard', d.hazard));
  const attrs = {
    key, title: split.title, stage: 'RAW', method: d.method || 'EBS', hazardGroup: hg, hazard: d.hazard, leadSector: d.leadSector || c.leadSector[hg] || 'HUMAN',
    sectors: (d.sectors || []).join(','), source: d.source, owner: d.owner || '', priority: d.priority || '', confidentiality: d.confidentiality || 'OPEN',
    onset: d.onset || '', detectedAt: d.detectedAt || now, notifiedAt: official ? now : '', stageEnteredAt: now,
    cases: d.cases || '', deaths: d.deaths || '', sourceCount: 1, historical: d.historical ? 'true' : '', ibsKey: d.ibsKey || '', externalRef: d.externalRef || '',
    origin: d.origin || (d.method === 'IBS' ? 'IBS' : 'MANUAL'), extId: d.extId || '', extUrl: d.extUrl || '', extPinnedAt: d.extPinnedAt || '', extBoards: d.extBoards || ''
  };
  for (const k of ['extId', 'extUrl', 'extPinnedAt', 'extBoards', 'ibsKey', 'externalRef']) if (!attrs[k]) delete attrs[k];
  const sig = { id: te, enrollment: en, orgUnit: d.orgUnit, enrolledAt: now, occurredAt: d.onset || now.slice(0, 10) };
  const events = [];
  events.push(eventObj(sig, 'intake', { report: split.report, reliability: d.reliability, sourceDetection: d.sourceDetection, peopleAffected: d.peopleAffected, cases: d.cases, deaths: d.deaths, animals: d.animals, animalDeaths: d.animalDeaths, place: d.place, reporterOrg: d.reporterOrg, signalDefinition: d.signalDefinition }, now));
  if (split.restricted) events.push(eventObj(sig, 'restricted', split.restricted, now));
  if (d.ibs) events.push(eventObj(sig, 'ibs', d.ibs, now));
  events.push(logEvent(sig, '', 'RAW', 'CREATED', d.method === 'IBS' ? 'Threshold rule' : ''));
  // Historical threshold periods (older than the configured window) are recorded for completeness but closed at once:
  // they are excluded from queues, SLA and automatic notifications.
  const closeNow = d.historical && d.closeHistorical;
  if (closeNow) {
    attrs.stage = 'CLOSED'; attrs.closedAt = now;
    events.push(eventObj(sig, 'closure', { closeReason: 'HISTORICAL', closeNotes: 'Historical threshold period, closed automatically by the scan.' }, now));
    events.push(logEvent(sig, 'RAW', 'CLOSED', 'CLOSE', 'Historical period'));
  }
  const payload = {
    trackedEntities: [{ trackedEntity: te, trackedEntityType: IDS.tet, orgUnit: d.orgUnit,
      enrollments: [{ enrollment: en, program: IDS.program, orgUnit: d.orgUnit, status: 'ACTIVE', enrolledAt: now, occurredAt: sig.occurredAt, attributes: attrList(attrs), events }] }]
  };
  await trackerImport(payload);
  const full = await loadSignal(te);
  if (!closeNow) fire('CREATED', full, {});
  return full;
}

// ---- Generic transition ----
// opts: { to, stageEvent: {stage, values}, attrs, action, reason, extraEvents, relationships }
export async function transition(sig, opts) {
  const from = sig.a.stage || 'RAW';
  const to = opts.to || from;
  if (to !== from && opts.action !== 'REOPEN' && !allowed(from, to)) throw new Error(`Transition ${from} → ${to} is not allowed.`);
  const now = utcStamp();
  const attrs = { ...(opts.attrs || {}) };
  if (to !== from) { attrs.stage = to; attrs.stageEnteredAt = now; }
  const events = [];
  if (opts.stageEvent) events.push(eventObj(sig, opts.stageEvent.stage, opts.stageEvent.values, now));
  for (const e of opts.extraEvents || []) events.push(eventObj(sig, e.stage, e.values, now));
  events.push(logEvent(sig, from, to, opts.action || 'UPDATE', opts.reason));
  const payload = { enrollments: [enrollmentObj(sig, attrs)], events };
  if (opts.relationships) payload.relationships = opts.relationships;
  await trackerImport(payload);
  const full = await loadSignal(sig.id);
  if (to !== from) fire('STAGE', full, { from, to, reason: opts.reason });
  if (opts.decision) fire('DECISION', full, { decision: opts.decision, reason: opts.reason });
  return full;
}

export async function updateEvent(sig, ev, values, extraAttrs) {
  const payload = { events: [{ event: ev.event, program: IDS.program, programStage: ev.programStage, enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: ev.occurredAt, status: 'COMPLETED', dataValues: dvList(values) }] };
  if (extraAttrs && Object.keys(extraAttrs).length) payload.enrollments = [enrollmentObj(sig, extraAttrs)];
  await trackerImport(payload);
  return loadSignal(sig.id);
}
export async function addEvents(sig, list, attrs, logAction, logReason) {
  const events = list.map(e => eventObj(sig, e.stage, e.values));
  if (logAction) events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));
  const payload = { events };
  if (attrs && Object.keys(attrs).length) payload.enrollments = [enrollmentObj(sig, attrs)];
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

// Response milestones from early actions (RE-02)
export function responseMilestones(sig) {
  const acts = (sig.events || []).filter(e => e.stage === 'action');
  const started = acts.filter(e => ['IN_PROGRESS', 'COMPLETED'].includes(e.v.actStatus));
  const mand = acts.filter(e => e.v.actMandatory === 'true' && e.v.actStatus !== 'CANCELLED');
  const allDone = mand.length > 0 && mand.every(e => e.v.actStatus === 'COMPLETED');
  return { started: started.length > 0, allDone, acts, mand };
}

export function reviewDate(risk) {
  const days = (cfg().sla.review || {})[risk] || 7;
  const d = new Date(Date.now() + days * 864e5); return localDateInput(d);
}

// Notification hook (set by notify.js to avoid import cycles)
let hook = null;
export function onWorkflowEvent(fn) { hook = fn; }
function fire(trigger, sig, ctx) { if (hook) Promise.resolve().then(() => hook(trigger, sig, ctx)).catch(e => console.warn('notify failed', e)); }
export function fireManual(trigger, sig, ctx) { fire(trigger, sig, ctx); }

// ---- Generic event helpers (7-1-7 record, bottlenecks, corrective actions, enrichment) ----
export async function deleteEvent(sig, ev, logAction, logReason) {
  await trackerImport({ events: [{ event: ev.event }] }, { strategy: 'DELETE' });
  if (logAction) await trackerImport({ events: [logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason)] });
  return loadSignal(sig.id);
}
// Non-repeatable stage: update the existing event or create it; optional attributes and log entry in the same import.
export async function saveSingleton(sig, stageKey, values, { attrs, logAction, logReason } = {}) {
  const ev = (sig.events || []).filter(e => e.stage === stageKey).slice(-1)[0];
  const merged = { ...(ev ? ev.v : {}), ...values };
  const evObj = ev
    ? { event: ev.event, program: IDS.program, programStage: ev.programStage, enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: ev.occurredAt, status: 'COMPLETED', dataValues: Object.entries(merged).filter(([k]) => IDS.des[k]).map(([k, v]) => ({ dataElement: IDS.des[k], value: v === null || v === undefined ? '' : String(v) })) }
    : eventObj(sig, stageKey, merged);
  const events = [evObj];
  if (logAction) events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));
  const payload = { events };
  if (attrs && Object.keys(attrs).length) payload.enrollments = [enrollmentObj(sig, attrs)];
  await trackerImport(payload);
  return loadSignal(sig.id);
}
// Update one repeatable event in place (values replace; empty strings clear).
export async function saveEvent(sig, stageKey, ev, values, { logAction, logReason } = {}) {
  const obj = ev
    ? { event: ev.event, program: IDS.program, programStage: ev.programStage, enrollment: sig.enrollment, trackedEntity: sig.id, orgUnit: sig.orgUnit, occurredAt: ev.occurredAt, status: 'COMPLETED', dataValues: Object.entries(values).filter(([k]) => IDS.des[k]).map(([k, v]) => ({ dataElement: IDS.des[k], value: v === null || v === undefined ? '' : String(v) })) }
    : eventObj(sig, stageKey, values);
  const events = [obj];
  if (logAction) events.push(logEvent(sig, sig.a.stage, sig.a.stage, logAction, logReason));
  await trackerImport({ events });
  return loadSignal(sig.id);
}
