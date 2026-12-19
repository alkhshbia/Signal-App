// Session, organisation units, signals and the timeliness logic shared by all views.
import { resolveRoles, can as canAction } from 'dhis2-permissions';
import { riskAtLeast as riskAtLeastOrder } from 'dhis2-scoring';
import {
  invertIdMap,
  toSignal as toSignalPure,
  attachEvents,
  withTrackerOuScope,
  fetchTrackerPages,
} from 'dhis2-tracker';
import { get } from './api.js';
import { cfg, hazardGroupOf, RISK_ORDER } from './config.js';
import { IDS } from './ids.js';
import { probeProgram, PROGRAM_PROBE_STATUS } from './programProbe.js';
import { parseUtc } from './time.js';

export const S = {
  me: null,
  roles: new Set(),
  ous: new Map(),
  signals: [],
  loadedAt: null,
  programInstalled: false,
  programProbes: { signal: { status: 'UNKNOWN' }, cases: { status: 'UNKNOWN' } },
  /** Soft tracker/OU issues — app still boots (Setup/Help reachable). */
  signalsWarning: null,
  signalsPagination: { complete: true, pages: 0, reason: null },
  /** True once the full set has been loaded (or the attempt ended). In server mode boot leaves it false (G-13). */
  signalsLoaded: false,
};
export const DE_KEY = invertIdMap(IDS.des);
export const STAGE_KEY = invertIdMap(IDS.stages);

/** Map declared custom authorities → role keys (d2.config.js). */
const AUTH_ROLES = {
  SIGNAL_MGMT_ADMIN: ['admins', 'managers', 'assessors', 'triage', 'reporters', 'viewers', 'alerts'],
  SIGNAL_MGMT_MANAGER: ['managers', 'assessors', 'triage', 'reporters', 'viewers', 'alerts'],
  SIGNAL_MGMT_ASSESSOR: ['assessors', 'triage', 'reporters', 'viewers'],
  SIGNAL_MGMT_TRIAGE: ['triage', 'reporters', 'viewers'],
  SIGNAL_MGMT_REPORTER: ['reporters', 'viewers'],
  SIGNAL_MGMT_VIEWER: ['viewers'],
  SIGNAL_MGMT_ALERTS: ['alerts', 'viewers'],
}

export async function loadSession() {
  S.me = await get('/me?fields=id,username,displayName,email,authorities,userGroups[id,name],organisationUnits[id,path,displayName,level],teiSearchOrganisationUnits[id,path],settings[keyUiLocale]');
  const resolved = resolveRoles({
    me: S.me,
    groupIds: IDS.userGroups,
    // B-04: roles come from custom authorities and validated group UIDs only, never from group names.
    groupNamePatterns: {},
    authRoles: AUTH_ROLES,
  });
  S.roles = resolved.roles;
  S.superuser = resolved.superuser;
  S.canSendEmail = resolved.canSendEmail;
  const [signalProbe, casesProbe] = await Promise.all([
    probeProgram(IDS.program),
    probeProgram(IDS.cases.program),
  ]);
  S.programProbes = { signal: signalProbe, cases: casesProbe };
  S.programInstalled = signalProbe.status === PROGRAM_PROBE_STATUS.INSTALLED;
  return S.me;
}

const ROLE_FOR = {
  create: ['reporters', 'triage', 'assessors', 'managers'], triage: ['triage', 'managers'], verify: ['triage', 'managers'],
  assess: ['assessors', 'managers', 'triage'], action: ['assessors', 'managers'], close: ['assessors', 'managers'],
  reopen: ['managers'], adminClose: ['managers'], assign: ['triage', 'managers'], notify: ['triage', 'assessors', 'managers'],
  configure: ['admins'] /* B-05: admins only; managers keep scan and reopen */, scan: ['managers', 'admins'], viewConfidential: ['triage', 'assessors', 'managers'], dashboard: ['reporters', 'triage', 'assessors', 'managers', 'viewers', 'admins', 'alerts'],
  /** Alerts acknowledge / escalate — Alerts operators + managers/admins/triage */
  alerts: ['alerts', 'managers', 'admins', 'triage'],
  /** Cases registry create/update */
  cases: ['reporters', 'triage', 'assessors', 'managers', 'alerts'],
};
export function can(action) {
  return canAction(action, {
    roles: S.roles,
    superuser: S.superuser,
    roleFor: ROLE_FOR,
    programInstalled: S.programInstalled,
  });
}

export async function loadOrgUnits() {
  const res = await get('/organisationUnits?fields=id,displayName,level,path,parent[id]&paging=false');
  S.ous = new Map(res.organisationUnits.map(o => [o.id, o]));
  return S.ous;
}
export function ouName(id) { return (S.ous.get(id) || {}).displayName || id || ''; }
export function ouAncestor(id, level) {
  const o = S.ous.get(id); if (!o) {return null;}
  const parts = o.path.split('/').filter(Boolean);
  return parts[level - 1] || null;
}
export function ouLabel(id) {
  const o = S.ous.get(id); if (!o) {return id;}
  const parts = o.path.split('/').filter(Boolean).slice(1).map(p => ouName(p));
  return parts.join(' › ') || o.displayName;
}

// ---- Signals ----
export function toSignal(te) {
  return toSignalPure(te, { program: IDS.program, attributes: IDS.attributes });
}

/** Build a scoped tracker GET path, or null when the user has no OUs. */
export function trackerPath(basePath) {
  const { path, scope } = withTrackerOuScope(basePath, {
    me: S.me,
    superuser: S.superuser,
  });
  if (!path) {
    S.signalsWarning = scope.reason || 'NO_ORG_UNITS';
    return null;
  }
  return path;
}

/**
 * Load every signal the user may see (the "full set"). Sets S.signalsLoaded when the attempt ends, whatever the outcome.
 * Pages that only need one server page do not call this (G-13); pages that need every signal use ensureSignals().
 */
export async function loadSignals() {
  try { return await loadSignalsNow(); } finally { S.signalsLoaded = true; }
}
let signalsInFlight = null;
/** The full set, loaded once on demand (shared by concurrent callers). `force` reloads. */
export function ensureSignals({ force = false } = {}) {
  if (!force && S.signalsLoaded) {return Promise.resolve(S.signals);}
  if (!signalsInFlight) {signalsInFlight = loadSignals().finally(() => { signalsInFlight = null; });}
  return signalsInFlight;
}
async function loadSignalsNow() {
  if (!S.programInstalled) {
    S.signals = [];
    S.signalsWarning = null;
    S.signalsPagination = { complete: true, pages: 0, reason: null };
    return S.signals;
  }
  const fields =
    'trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status]';
  const base = `/tracker/trackedEntities?program=${IDS.program}&fields=${fields}&pageSize=500`;
  const scoped = trackerPath(base);
  if (!scoped) {
    S.signals = [];
    S.signalsPagination = { complete: false, pages: 0, reason: 'NO_ORG_UNITS' };
    S.loadedAt = new Date();
    return S.signals;
  }
  try {
    const result = await fetchTrackerPages({
      pageSize: 500,
      fetchPage: (page) => get(`${scoped}&page=${page}`),
    });
    S.signalsPagination = {
      complete: result.complete,
      pages: result.pages,
      reason: result.reason,
    };
    // B-08: a partial read shows what loaded, de-duplicated and labelled partial; totals and exports
    // check isPartialData() and refuse to present the numbers as complete (MASTER-SPEC DATA-02).
    const seen = new Set();
    const out = (result.records || []).filter(r => r && !seen.has(r.trackedEntity) && seen.add(r.trackedEntity)).map(toSignal);
    if (!result.complete) {
      S.signalsWarning = `INCOMPLETE_TRACKER_READ:${result.reason}`;
      S.signals = out;
      S.loadedAt = new Date();
      computeDuplicateFlags();
      return S.signals;
    }
    S.signalsWarning = null;
    S.signals = out;
    S.loadedAt = new Date();
    computeDuplicateFlags();
    return out;
  } catch (e) {
    // Soft-fail so Setup/Help still load after metadata install.
    S.signalsWarning = e?.message || String(e);
    S.signalsPagination = { complete: false, pages: 0, reason: 'REQUEST_FAILED' };
    S.signals = [];
    S.loadedAt = new Date();
    return S.signals;
  }
}

/** True when the loaded signals are not the complete set the user may see (B-08). */
export function isPartialData() { return S.signalsPagination?.complete === false; }

export async function loadSignal(id) {
  const fields =
    'trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,events[event,programStage,occurredAt,createdAt,createdBy[username,firstName,surname],updatedAt,status,dataValues[dataElement,value]]],relationships[relationship,relationshipType,from[trackedEntity[trackedEntity]],to[trackedEntity[trackedEntity]]]';
  const base = `/tracker/trackedEntities/${id}?program=${IDS.program}&fields=${fields}`;
  const scoped = trackerPath(base);
  if (!scoped) {
    throw new Error(
      'NO_ORG_UNITS: Assign organisation units to your user, then use Setup → Assign program to all org units.'
    );
  }
  const te = await get(scoped);
  const sig = attachEvents(toSignal(te), te, {
    program: IDS.program,
    stages: IDS.stages,
    des: IDS.des,
  });
  const i = S.signals.findIndex((s) => s.id === id);
  if (i > -1) {S.signals[i] = { ...S.signals[i], ...sig, events: undefined };}
  else {S.signals.push(sig);}
  return sig;
}
export const OPEN_STAGES = ['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'];
export const isOpen = (s) => OPEN_STAGES.includes(s.a.stage || 'RAW');

// ---- Timeliness ----
const H = 3600e3;
export function hoursBetween(a, b) { const x = parseUtc(a), y = parseUtc(b); return x && y ? (y - x) / H : null; }
export function stageClock(sig, now = new Date()) {
  const c = cfg().sla, a = sig.a, st = a.stage || 'RAW';
  if (a.historical === 'true') {return { status: 'none' };}
  let start = null, targetH = null;
  if (st === 'RAW' || st === 'TRIAGE') { start = a.stageEnteredAt || sig.enrolledAt; targetH = c.triageH; }
  else if (st === 'VERIFICATION') { start = a.stageEnteredAt; targetH = c.verificationH; }
  else if (st === 'RISK_ASSESSMENT') { start = a.stageEnteredAt; targetH = c.riskH; }
  else if (st === 'EARLY_ACTION') { start = a.notifiedAt || a.stageEnteredAt; targetH = c.responseD * 24; }
  else if (st === 'MONITORING') {
    if (!a.nextReview) {return { status: 'none' };}
    const due = parseUtc(a.nextReview + 'T23:59:59');
    if (!due || isNaN(+due)) {return { status: 'none' };}
    const rem = (due - now) / H;
    if (isNaN(rem)) {return { status: 'none' };}
    return { status: rem < 0 ? 'overdue' : rem < 24 ? 'warn' : 'ok', remainingH: rem, elapsedH: null, targetH: null, due };
  } else {return { status: 'none' };}
  const s = parseUtc(start); if (!s) {return { status: 'none' };}
  const el = (now - s) / H, rem = targetH - el;
  if (isNaN(el) || isNaN(rem)) {return { status: 'none' };}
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
    if (!sameHaz && !sameGroup) {return null;}
    const sameOu = s.orgUnit === sig.orgUnit, sameArea = area(s.orgUnit) === area(sig.orgUnit);
    if (!sameArea) {return null;}
    const d = parseUtc(s.a.detectedAt || s.a.onset || s.enrolledAt);
    if (!d0 || !d) {return null;}
    const gap = Math.round(Math.abs(d - d0) / 864e5);
    if (gap > days) {return null;}
    const why = [sameHaz ? 'matchHazard' : 'matchHazardGroup', sameOu ? 'matchLocation' : 'matchArea'];
    return { s, gap, why, score: (sameHaz ? 2 : 1) + (sameOu ? 1 : 0) - gap / 10 };
  }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, 15);
}

// ---- Duplicate matching (DU-01) ----
function words(s) { return new Set(String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9؀-ۿ]+/).filter(w => w.length > 3)); }
function jaccard(a, b) { if (!a.size || !b.size) {return 0;} let i = 0; for (const w of a) {if (b.has(w)) {i++;}} return i / (a.size + b.size - i); }
export function findDuplicates(cand, pool = S.signals) {
  const c = cfg().dup;
  const area = (ou) => ouAncestor(ou, c.level) || ou;
  const candDate = parseUtc(cand.onset || cand.detectedAt || new Date());
  const cw = words(cand.title + ' ' + (cand.report || ''));
  const hg = hazardGroupOf(cand.hazard);
  return pool.filter(s => s.id !== cand.id && isOpen(s) && s.a.stage !== 'DUPLICATE').map(s => {
    const sameHaz = s.a.hazard === cand.hazard; const sameGroup = hazardGroupOf(s.a.hazard) === hg;
    if (!sameHaz && !sameGroup) {return null;}
    if (area(s.orgUnit) !== area(cand.orgUnit)) {return null;}
    const d = parseUtc(s.a.onset || s.a.detectedAt || s.enrolledAt);
    if (candDate && d && Math.abs(candDate - d) > c.days * 24 * H) {return null;}
    const textScore = c.text ? jaccard(cw, words(s.a.title)) : 0;
    if (!sameHaz && textScore < 0.2) {return null;}
    if (s.a.method === 'IBS' && cand.method === 'IBS' && s.a.ibsKey && cand.ibsKey && s.a.ibsKey.split('|')[0] === (cand.ibsKey || '').split('|')[0]) {return null;}
    return { s, score: (sameHaz ? 0.6 : 0.3) + textScore * 0.4 };
  }).filter(Boolean).sort((x, y) => y.score - x.score).slice(0, 8);
}
function computeDuplicateFlags() {
  for (const s of S.signals) {s.possibleDup = false;}
  if (!cfg()) {return;}
  // A match needs the same hazard group (same hazard implies same group) and the same area, so compare each
  // signal only with its bucket instead of every other signal (same answer, far fewer comparisons).
  const level = cfg().dup.level;
  const area = (ou) => ouAncestor(ou, level) || ou;
  const bucketKey = (s) => hazardGroupOf(s.a.hazard) + '|' + area(s.orgUnit);
  const buckets = new Map();
  for (const s of S.signals) {
    const k = bucketKey(s);
    if (!buckets.has(k)) {buckets.set(k, []);}
    buckets.get(k).push(s);
  }
  for (const s of S.signals) {
    if (!isOpen(s) || !['RAW', 'TRIAGE'].includes(s.a.stage || 'RAW')) {continue;}
    const d = findDuplicates({ id: s.id, hazard: s.a.hazard, orgUnit: s.orgUnit, onset: s.a.onset, detectedAt: s.a.detectedAt, title: s.a.title, method: s.a.method, ibsKey: s.a.ibsKey }, buckets.get(bucketKey(s)));
    if (d.length) {s.possibleDup = true;}
  }
}

// ---- G-13: candidates and lookups without the full load ----
/**
 * Signals that could match a candidate (same hazard group), read from the server in the user's scope:
 * a few pages instead of every signal. Filters are plain EQ on stored values, valid on 2.40, 2.41 and later.
 * Returns { pool, complete }.
 */
export async function loadCandidatePool(cand, { pageSize = 500, maxPages = 10 } = {}) {
  const A = IDS.attributes;
  const group = hazardGroupOf(cand.hazard);
  const base = `/tracker/trackedEntities?program=${IDS.program}&fields=${LIST_FIELDS}&pageSize=${pageSize}` +
    '&filter=' + encodeURIComponent(`${A.hazardGroup}:eq:${escapeFilterValue(group)}`) +
    `&order=${encodeURIComponent('enrolledAt:desc')}`;
  const scoped = trackerPath(base);
  if (!scoped) {return { pool: [], complete: false };}
  const result = await fetchTrackerPages({ pageSize, maxPages, fetchPage: (page) => get(`${scoped}&page=${page}`) });
  const seen = new Set();
  const pool = (result.records || []).filter((r) => r && !seen.has(r.trackedEntity) && seen.add(r.trackedEntity)).map(toSignal);
  return { pool, complete: result.complete };
}

/** Candidate pool for a duplicate or related check: the loaded set when complete, else a server read merged with what is loaded. */
export async function candidatePool(cand) {
  if (S.signalsLoaded && !isPartialData()) {return S.signals;}
  let fetched = [];
  try {
    const r = await loadCandidatePool(cand);
    // Cut short (page limit, changed pages, no OUs): a partial pool could miss a duplicate, so load everything.
    if (!r.complete) {
      await ensureSignals();
      return S.signals;
    }
    fetched = r.pool;
  } catch (e) {
    console.warn('candidate read failed, using loaded signals', e);
    try { await ensureSignals(); } catch { /* keep what is loaded */ }
    return S.signals;
  }
  const byId = new Map(fetched.map((s) => [s.id, s]));
  for (const s of S.signals || []) {byId.set(s.id, s);}
  return [...byId.values()];
}

/** Duplicate check (DU-01) over a pool read from the server when the full set is not loaded. */
export async function findDuplicatesAsync(cand) {
  return findDuplicates(cand, await candidatePool(cand));
}

/** Related signals (REQ-EV-03), same approach as findDuplicatesAsync. */
export async function findRelatedAsync(sig, days = 7) {
  return findRelated(sig, days, await candidatePool({ hazard: sig.a.hazard }));
}

/** One signal by its key (SIG-…): from the loaded set when present, else one server query. */
export async function lookupSignalByKey(key) {
  const k = String(key || '').trim();
  if (!k) {return null;}
  const local = (S.signals || []).find((s) => s.a.key === k);
  if (local) {return local;}
  if (S.signalsLoaded && !isPartialData()) {return null;}
  const base = `/tracker/trackedEntities?program=${IDS.program}&fields=${LIST_FIELDS}&pageSize=2&filter=` +
    encodeURIComponent(`${IDS.attributes.key}:eq:${escapeFilterValue(k)}`);
  const scoped = trackerPath(base);
  if (!scoped) {return null;}
  try {
    const r = await get(scoped);
    const te = (r.trackedEntities || r.instances || [])[0];
    return te ? toSignal(te) : null;
  } catch (e) {
    console.warn('key lookup failed, loading every signal', e);
    await ensureSignals();
    return (S.signals || []).find((s) => s.a.key === k) || null;
  }
}

/** Signals by tracked entity ids (display of linked signals): loaded ones first, the rest one server read each. */
export async function lookupSignalsById(ids) {
  const out = new Map();
  for (const id of ids) {
    const local = (S.signals || []).find((s) => s.id === id);
    if (local) {out.set(id, local); continue;}
    try {
      const scoped = trackerPath(`/tracker/trackedEntities/${id}?program=${IDS.program}&fields=${LIST_FIELDS}`);
      if (scoped) {out.set(id, toSignal(await get(scoped)));}
    } catch (e) { console.warn('linked signal read failed', id, e); }
  }
  return out;
}
export function riskAtLeast(r, min) { return riskAtLeastOrder(r, min, RISK_ORDER); }

// ---- G-13: one list page from the server ----
// Uses only filters that DHIS2 2.40, 2.41 and later all support (EQ, LIKE, enrollment dates, order, totalPages).
const LIST_FIELDS = 'trackedEntity,orgUnit,createdAt,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status]';
// Only facets whose browser test is a plain equality on a stored value. Origin is derived for older signals
// (originOf), a RAW stage also matches an empty stage, and search covers place and owner, so those stay in the browser.
const EQ_FACETS = ['stage', 'hazardGroup', 'hazard', 'risk', 'method', 'source'];
const BROWSER_ONLY = ['sector', 'region', 'origin', 'q'];
// Only sorts that order the same on the server: risk sorts by severity and hazard by label in the browser,
// and empty stage or owner values may sort differently on the server.
const SERVER_SORTS = { received: 'enrolledAt', key: 'key' };
/** Tracker filter values escape ":" "," and "/" with "/". */
export const escapeFilterValue = (v) => String(v).replace(/[/:,]/g, (c) => '/' + c);

/** True once an administrator has filled the list field for every signal (Configuration → General). */
export function serverListsReady() { const c = cfg(); return !!(IDS.attributes.list && c && c.listField && c.listField.filledAt); }

/**
 * Build the query for one page, or null when a filter or sort can only be applied in the browser
 * (search, sector, region, origin, a RAW stage, or any sort but received date and key). The caller then uses the loaded list.
 */
export function listPageQuery({ list, filters = {}, sort = 'received', dir = -1, page = 1, pageSize = 50 }) {
  if (!IDS.attributes.list || !list) {return null;}
  if (BROWSER_ONLY.some((k) => String(filters[k] || '').trim())) {return null;}
  if (filters.stage === 'RAW') {return null;}
  const by = SERVER_SORTS[sort];
  if (!by) {return null;}
  const A = IDS.attributes;
  const parts = [`program=${IDS.program}`, `fields=${LIST_FIELDS}`, `page=${page}`, `pageSize=${pageSize}`, 'totalPages=true'];
  const filter = [`${A.list}:like:${list}`];
  for (const k of EQ_FACETS) {if (filters[k]) {filter.push(`${A[k]}:eq:${escapeFilterValue(filters[k])}`);}}
  for (const f of filter) {parts.push('filter=' + encodeURIComponent(f));}
  if (filters.from) {parts.push(`enrollmentEnrolledAfter=${encodeURIComponent(filters.from)}`);}
  if (filters.to) {parts.push(`enrollmentEnrolledBefore=${encodeURIComponent(filters.to + 'T23:59:59.999')}`);}
  parts.push(`order=${encodeURIComponent((by === 'enrolledAt' ? 'enrolledAt' : A[by]) + ':' + (dir > 0 ? 'asc' : 'desc'))}`);
  return `/tracker/trackedEntities?${parts.join('&')}`;
}

/** Fetch one page: { rows, total, page, pageCount } (2.40 returns "instances" and a flat pager, 2.41+ "trackedEntities" / "pager"). */
export async function querySignalPage(opts) {
  const base = listPageQuery(opts);
  if (!base) {return null;}
  const scoped = trackerPath(base);
  if (!scoped) {return { rows: [], total: 0, page: 1, pageCount: 0 };}
  const r = await get(scoped);
  const rows = (r.trackedEntities || r.instances || []).map(toSignal);
  const pager = r.pager || r;
  const total = Number.isFinite(pager.total) ? pager.total : rows.length;
  return { rows, total, page: pager.page || opts.page || 1, pageCount: Number.isFinite(pager.pageCount) ? pager.pageCount : Math.ceil(total / (opts.pageSize || 50)) };
}
