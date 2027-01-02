// Session, organisation units, signals and the timeliness logic shared by all views.
import { get } from './api.js';
import { IDS } from './ids.js';
import { cfg, hazardGroupOf, RISK_ORDER } from './config.js';
import { parseUtc } from './ui.js';

export const S = { me: null, roles: new Set(), ous: new Map(), signals: [], loadedAt: null, programInstalled: false };
const ATTR_KEY = Object.fromEntries(Object.entries(IDS.attributes).map(([k, v]) => [v, k]));
export const DE_KEY = Object.fromEntries(Object.entries(IDS.des).map(([k, v]) => [v, k]));
export const STAGE_KEY = Object.fromEntries(Object.entries(IDS.stages).map(([k, v]) => [v, k]));

export async function loadSession() {
  S.me = await get('/me?fields=id,username,displayName,email,authorities,userGroups[id,name],organisationUnits[id,path,displayName,level],teiSearchOrganisationUnits[id,path],settings[keyUiLocale]');
  const auth = new Set(S.me.authorities || []);
  const groups = new Set((S.me.userGroups || []).map(g => g.id));
  S.roles = new Set();
  const superuser = auth.has('ALL');
  for (const [k, id] of Object.entries(IDS.userGroups)) if (superuser || groups.has(id)) S.roles.add(k);
  S.superuser = superuser;
  S.canSendEmail = superuser || auth.has('F_SEND_EMAIL');
  try { await get(`/programs/${IDS.program}?fields=id`); S.programInstalled = true; } catch { S.programInstalled = false; }
  return S.me;
}

const ROLE_FOR = {
  create: ['reporters', 'triage', 'assessors', 'managers'], triage: ['triage', 'managers'], verify: ['triage', 'managers'],
  assess: ['assessors', 'managers', 'triage'], action: ['assessors', 'managers'], myActions: ['triage', 'assessors', 'managers'], close: ['assessors', 'managers'],
  reopen: ['managers'], adminClose: ['managers'], assign: ['triage', 'managers'], notify: ['triage', 'assessors', 'managers'],
  configure: ['admins'], scan: ['managers', 'admins'], viewConfidential: ['triage', 'assessors', 'managers'], dashboard: ['reporters', 'triage', 'assessors', 'managers', 'viewers', 'admins']
};
export function can(action) { if (S.superuser) return true; return (ROLE_FOR[action] || []).some(r => S.roles.has(r)); }

export async function loadOrgUnits() {
  const res = await get('/organisationUnits?fields=id,displayName,level,path,parent[id]&paging=false');
  S.ous = new Map(res.organisationUnits.map(o => [o.id, o]));
  return S.ous;
}
export function ouName(id) { return (S.ous.get(id) || {}).displayName || id || ''; }
export function ouAncestor(id, level) {
  const o = S.ous.get(id); if (!o) return null;
  const parts = o.path.split('/').filter(Boolean);
  return parts[level - 1] || null;
}
export function ouLabel(id) {
  const o = S.ous.get(id); if (!o) return id;
  const parts = o.path.split('/').filter(Boolean).slice(1).map(p => ouName(p));
  return parts.join(' › ') || o.displayName;
}

// ---- Signals ----
export function toSignal(te) {
  const a = {};
  for (const x of te.attributes || []) { const k = ATTR_KEY[x.attribute]; if (k) a[k] = x.value; }
  const en = (te.enrollments || []).find(e => e.program === IDS.program) || (te.enrollments || [])[0] || {};
  return { id: te.trackedEntity, orgUnit: te.orgUnit || en.orgUnit, enrollment: en.enrollment, enrolledAt: en.enrolledAt, occurredAt: en.occurredAt, enrollmentStatus: en.status, createdAt: te.createdAt, a, raw: te };
}

export async function loadSignals() {
  if (!S.programInstalled) { S.signals = []; return S.signals; }
  const out = []; let page = 1;
  for (;;) {
    const res = await get(`/tracker/trackedEntities?program=${IDS.program}&orgUnitMode=ACCESSIBLE&fields=trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status]&page=${page}&pageSize=500`);
    const list = res.trackedEntities || res.instances || [];
    out.push(...list.map(toSignal));
    if (list.length < 500) break;
    page++; if (page > 40) break;
  }
  S.signals = out; S.loadedAt = new Date();
  computeDuplicateFlags();
  return out;
}
export async function loadSignal(id) {
  const te = await get(`/tracker/trackedEntities/${id}?program=${IDS.program}&fields=trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,events[event,programStage,occurredAt,createdAt,createdBy[username,firstName,surname],updatedAt,status,dataValues[dataElement,value]]],relationships[relationship,relationshipType,from[trackedEntity[trackedEntity]],to[trackedEntity[trackedEntity]]]`);
  const sig = toSignal(te);
  const en = (te.enrollments || []).find(e => e.program === IDS.program) || {};
  // History is shown and ordered by when it happened: a copied record was created in this program later.
  sig.events = (en.events || []).map(ev => ({ ...ev, createdAt: ev.occurredAt || ev.createdAt, stage: STAGE_KEY[ev.programStage], v: Object.fromEntries((ev.dataValues || []).map(d => [DE_KEY[d.dataElement] || d.dataElement, d.value])) }))
    .sort((x, y) => String(x.createdAt || x.occurredAt).localeCompare(String(y.createdAt || y.occurredAt)));
  // In a copied signal, whoever ran the copy created every record. Show the person in the log line of that moment instead.
  const copied = sig.events.find(e => e.stage === 'log' && e.v.logAction === 'COPIED');
  if (copied) for (const e of sig.events) if (e !== copied && String(e.createdAt) < String(copied.createdAt)) { const at = parseUtc(e.createdAt); const near = sig.events.find(l => l.stage === 'log' && l.v.logUser && Math.abs(parseUtc(l.createdAt) - at) < 60000); e.createdBy = near ? { username: near.v.logUser, firstName: near.v.logUser, surname: '' } : null; }
  sig.relationships = te.relationships || [];
  const i = S.signals.findIndex(s => s.id === id);
  if (i > -1) S.signals[i] = { ...S.signals[i], ...sig, events: undefined }; else S.signals.push(sig);
  return sig;
}
export const OPEN_STAGES = ['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'];
export const isOpen = (s) => OPEN_STAGES.includes(s.a.stage || 'RAW');

// ---- Timeliness ----
const H = 3600e3;
export function hoursBetween(a, b) { const x = parseUtc(a), y = parseUtc(b); return x && y ? (y - x) / H : null; }
export function stageClock(sig, now = new Date()) {
  const c = cfg().sla, a = sig.a, st = a.stage || 'RAW';
  if (a.historical === 'true') return { status: 'none' };
  let start = null, targetH = null;
  if (st === 'RAW' || st === 'TRIAGE') { start = a.stageEnteredAt || sig.enrolledAt; targetH = c.triageH; }
  else if (st === 'VERIFICATION') { start = a.stageEnteredAt; targetH = c.verificationH; }
  else if (st === 'RISK_ASSESSMENT') { start = a.stageEnteredAt; targetH = c.riskH; }
  else if (st === 'EARLY_ACTION') { start = a.notifiedAt || a.stageEnteredAt; targetH = c.responseD * 24; }
  else if (st === 'MONITORING') {
    if (!a.nextReview) return { status: 'none' };
    const due = parseUtc(a.nextReview + 'T23:59:59');
    const rem = (due - now) / H;
    return { status: rem < 0 ? 'overdue' : rem < 24 ? 'warn' : 'ok', remainingH: rem, elapsedH: null, targetH: null, due };
  } else return { status: 'none' };
  const s = parseUtc(start); if (!s) return { status: 'none' };
  const el = (now - s) / H, rem = targetH - el;
  const status = rem < 0 ? 'overdue' : el >= targetH * (c.warnPct / 100) ? 'warn' : 'ok';
  return { status, elapsedH: el, remainingH: rem, targetH, start: s };
}
export function isOverdue(sig) { return isOpen(sig) && stageClock(sig).status === 'overdue'; }

// Related signals (REQ-EV-03): same hazard (or hazard group) in the same area within +/- N days, any stage.
export function findRelated(sig, days = 7, pool = S.signals) {
  const lvl = (cfg().related || {}).level || cfg().dup.level || 2;
  const area = (ou) => ouAncestor(ou, lvl) || ou;
  const d0 = parseUtc(sig.a.detectedAt || sig.a.onset || sig.enrolledAt);
  const hg = hazardGroupOf(sig.a.hazard);
  return pool.filter(s => s.id !== sig.id).map(s => {
    const sameHaz = s.a.hazard === sig.a.hazard, sameGroup = hazardGroupOf(s.a.hazard) === hg;
    if (!sameHaz && !sameGroup) return null;
    const sameOu = s.orgUnit === sig.orgUnit, sameArea = area(s.orgUnit) === area(sig.orgUnit);
    if (!sameArea) return null;
    const d = parseUtc(s.a.detectedAt || s.a.onset || s.enrolledAt);
    if (!d0 || !d) return null;
    const gap = Math.round(Math.abs(d - d0) / 864e5);
    if (gap > days) return null;
    const why = [sameHaz ? 'matchHazard' : 'matchHazardGroup', sameOu ? 'matchLocation' : 'matchArea'];
    return { s, gap, why, score: (sameHaz ? 2 : 1) + (sameOu ? 1 : 0) - gap / 10 };
  }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, 15);
}

// ---- Duplicate matching (DU-01) ----
function words(s) { return new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9؀-ۿ]+/).filter(w => w.length > 3)); }
function jaccard(a, b) { if (!a.size || !b.size) return 0; let i = 0; for (const w of a) if (b.has(w)) i++; return i / (a.size + b.size - i); }
export function findDuplicates(cand, pool = S.signals) {
  const c = cfg().dup;
  const area = (ou) => ouAncestor(ou, c.level) || ou;
  const candDate = parseUtc(cand.onset || cand.detectedAt || new Date());
  const cw = words(cand.title + ' ' + (cand.report || ''));
  const hg = hazardGroupOf(cand.hazard);
  return pool.filter(s => s.id !== cand.id && isOpen(s) && s.a.stage !== 'DUPLICATE').map(s => {
    const sameHaz = s.a.hazard === cand.hazard; const sameGroup = hazardGroupOf(s.a.hazard) === hg;
    if (!sameHaz && !sameGroup) return null;
    if (area(s.orgUnit) !== area(cand.orgUnit)) return null;
    const d = parseUtc(s.a.onset || s.a.detectedAt || s.enrolledAt);
    if (candDate && d && Math.abs(candDate - d) > c.days * 24 * H) return null;
    const textScore = c.text ? jaccard(cw, words(s.a.title)) : 0;
    if (!sameHaz && textScore < 0.2) return null;
    if (s.a.method === 'IBS' && cand.method === 'IBS' && s.a.ibsKey && cand.ibsKey && s.a.ibsKey.split('|')[0] === (cand.ibsKey || '').split('|')[0]) return null;
    return { s, score: (sameHaz ? 0.6 : 0.3) + textScore * 0.4 };
  }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, 8);
}
function computeDuplicateFlags() {
  for (const s of S.signals) s.possibleDup = false;
  for (const s of S.signals) {
    if (!isOpen(s) || !['RAW', 'TRIAGE'].includes(s.a.stage || 'RAW')) continue;
    const d = findDuplicates({ id: s.id, hazard: s.a.hazard, orgUnit: s.orgUnit, onset: s.a.onset, detectedAt: s.a.detectedAt, title: s.a.title, method: s.a.method, ibsKey: s.a.ibsKey });
    if (d.length) s.possibleDup = true;
  }
}
export function riskAtLeast(r, min) { return !min || RISK_ORDER.indexOf(r) >= RISK_ORDER.indexOf(min); }
