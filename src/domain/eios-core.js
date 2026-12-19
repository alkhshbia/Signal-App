// EIOS pinned-article import: shared, dependency-free logic.
// Used by the app (settings, status, preview) AND by the HISP-server connector (connector/eios-connector.mjs),
// so mapping and duplicate rules are identical wherever the import runs. No DOM, no app state.
import { HAZARD_TERMS } from './hazard-terms.js';

export const EIOS_ENV = {
  sandbox: 'https://eios.who.int/portal-sandbox/api',
  production: 'https://eios.who.int/portal/api'
};
export const ENTRA_TOKEN_URL = (tenant) => `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;

export const DEFAULT_EIOS = {
  enabled: false,
  env: 'sandbox',            // sandbox | production
  community: 'egypt_16',     // only articles pinned to boards of this community are imported ('' = every accessible board)
  boardIds: '',              // optional comma-separated board ids; blank = all pinned boards
  intervalMin: 10,           // how often the connector imports (minutes); 0 = only when someone presses "Sync now"
  lookbackDays: 7,           // first run: import articles pinned in the last N days
  overlapHours: 24,          // each run re-reads this window before the last run (late pins); duplicates are skipped
  orgUnit: '',               // DHIS2 org unit for imported signals ('' = national level / root)
  defaultHazard: 'UNK_UNKNOWN',
  skipEiosDuplicates: true,  // skip articles EIOS itself marks as duplicates of an article already imported
  maxPerRun: 300,
  paused: false
};

// Unique external ID stored in the "External ID" attribute (unique in DHIS2). No ':' so it is safe in tracker filters.
export const extIdOf = (articleId) => `EIOS-${String(articleId).replace(/[^A-Za-z0-9_.-]/g, '_')}`;

export function communityMatches(c, wanted) {
  if (!wanted) {return true;}
  if (!c) {return false;}
  const w = String(wanted).toLowerCase();
  const cands = [c.slug, c.shortLabel, c.name, c.fullLabel, c.communityId, c.slug && c.communityId != null ? `${c.slug}_${c.communityId}` : null]
    .filter(x => x !== undefined && x !== null).map(x => String(x).toLowerCase());
  return cands.includes(w);
}

// Boards an article is pinned to (from userActions.pinned.toBoards), restricted to the wanted community.
export function pinnedBoards(item, community) {
  const ua = Array.isArray(item.userActions) ? item.userActions[0] : item.userActions;
  const boards = (ua && ua.pinned && ua.pinned.toBoards) || [];
  return boards.filter(b => communityMatches(b.community, community));
}
export function hasPinInfo(item) {
  const ua = Array.isArray(item.userActions) ? item.userActions[0] : item.userActions;
  return !!(ua && ua.pinned && Array.isArray(ua.pinned.toBoards) && ua.pinned.toBoards.length);
}

// Hazard guess: EIOS categories first, then title/summary text. Returns a hazard code.
export function guessHazard(item, { keywords = {}, fallback = 'UNK_UNKNOWN' } = {}) {
  const terms = { ...HAZARD_TERMS };
  for (const [k, v] of Object.entries(keywords || {})) {if (Array.isArray(v) && v.length) {terms[k] = v;}}
  const cats = (item.categories || []).map(c => c.label || c.key || '').join(' | ');
  const text = [item.translatedTitle, item.title, item.translatedAbstractiveSummary, item.abstractiveSummary, item.translatedDescription, item.description].filter(Boolean).join(' | ');
  const score = (hay) => {
    let best = null, bestLen = 0;
    for (const [code, list] of Object.entries(terms)) {
      for (const term of list) {
        const t = String(term).trim(); if (t.length < 3) {continue;}
        const re = new RegExp(`(^|[^\\p{L}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'iu');
        if (re.test(hay) && t.length > bestLen) { best = code; bestLen = t.length; }
      }
    }
    return best;
  };
  return score(cats) || score(text) || fallback;
}

const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const isoOrEmpty = (v) => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d.toISOString().slice(0, 23) : ''; };

// EIOS article -> signal draft (fields understood by the payload builder below and by the app's createSignal).
export function mapItem(item, conf = {}) {
  const boards = pinnedBoards(item, conf.community);
  const pinnedDates = boards.map(b => b.pinnedOnDate).filter(Boolean).sort();
  const pinnedAt = isoOrEmpty(pinnedDates[0]);
  const title = clip(item.translatedTitle || item.title || '(untitled EIOS article)', 220);
  const summary = item.translatedAbstractiveSummary || item.abstractiveSummary || item.translatedDescription || item.description || '';
  const countries = (item.countries || []).map(c => c.label || c.key).filter(Boolean);
  const places = [...new Set((item.locations || []).flatMap(l => (l.areaFullName && l.areaFullName.length ? [l.areaFullName.join(', ')] : [l.countryName]).filter(Boolean)))];
  const cats = (item.categories || []).map(c => c.label || c.key).filter(Boolean);
  const src = item.source || {};
  const boardTxt = boards.map(b => `${b.boardName || b.boardId}${b.pinnedByUser ? ' – ' + (b.pinnedByUser.displayName || b.pinnedByUser.username) : ''}${b.pinnedOnDate ? ' (' + String(b.pinnedOnDate).slice(0, 16).replace('T', ' ') + ')' : ''}`);
  const report = [
    clip(summary, 3000),
    '',
    `Source: ${src.name || '—'}${src.country && src.country.label ? ' (' + src.country.label + ')' : ''}`,
    item.pubDate ? `Published: ${String(item.pubDate).slice(0, 16).replace('T', ' ')} UTC` : '',
    item.link ? `Link: ${item.link}` : '',
    cats.length ? `EIOS categories: ${cats.join(', ')}` : '',
    countries.length ? `Countries: ${countries.join(', ')}` : '',
    boardTxt.length ? `Pinned to: ${boardTxt.join('; ')}` : '',
    `EIOS article ID: ${item.id}`
  ].filter(x => x !== '').join('\n');
  return {
    articleId: String(item.id),
    extId: extIdOf(item.id),
    title,
    report,
    hazard: guessHazard(item, { keywords: conf.hazardKeywords, fallback: conf.defaultHazard || 'UNK_UNKNOWN' }),
    method: 'CONNECTOR', source: 'EIOS', origin: 'EIOS',
    reliability: 'UNKNOWN',
    detectedAt: pinnedAt || isoOrEmpty(item.processedOnDate) || isoOrEmpty(new Date()),
    sourceDetection: item.pubDate ? String(item.pubDate).slice(0, 10) : '',
    place: clip(places.join('; ') || countries.join(', '), 230),
    extUrl: clip(item.link || '', 1000),
    extPinnedAt: pinnedAt,
    extBoards: clip(boards.map(b => b.boardName || b.boardId).join('; '), 230),
    isDuplicate: !!item.isDuplicate, duplicateIdOf: item.duplicateIdOf ? String(item.duplicateIdOf) : ''
  };
}

// Paginated read of pinned articles. fetchJson(url) must return parsed JSON or throw.
export async function fetchPinned(fetchJson, base, { boardIds = '', since, until, pageSize = 100, max = 1000 } = {}) {
  const out = []; let start = 0;
  for (let guard = 0; guard < 100; guard++) {
    const q = new URLSearchParams();
    if (boardIds) {q.set('boardIds', boardIds);}
    if (since) {q.set('pinnedSince', new Date(since).toISOString());}
    if (until) {q.set('pinnedUntil', new Date(until).toISOString());}
    q.set('start', String(start)); q.set('limit', String(pageSize));
    const page = await fetchJson(`${base}/api/v1/Items/pinned-to-boards?${q}`);
    const rows = (page && page.result) || [];
    out.push(...rows);
    start += rows.length;
    if (!rows.length || rows.length < pageSize || out.length >= max || (page.count && start >= page.count)) {break;}
  }
  return out.slice(0, max);
}

// Decide what to import. existing: Set of extIds already in DHIS2.
export function planImport(items, conf, existing) {
  const plan = { create: [], existing: 0, otherCommunity: 0, eiosDuplicates: 0 };
  const seen = new Set();
  const byArticle = new Set(items.map(i => String(i.id)));
  for (const item of items) {
    if (!item || item.id === undefined || item.id === null) {continue;}
    const ext = extIdOf(item.id);
    if (seen.has(ext)) {continue;} seen.add(ext);
    if (conf.community && hasPinInfo(item) && !pinnedBoards(item, conf.community).length) { plan.otherCommunity++; continue; }
    if (existing.has(ext)) { plan.existing++; continue; }
    if (conf.skipEiosDuplicates !== false && item.isDuplicate && item.duplicateIdOf &&
        (existing.has(extIdOf(item.duplicateIdOf)) || byArticle.has(String(item.duplicateIdOf)))) { plan.eiosDuplicates++; continue; }
    plan.create.push(mapItem(item, conf));
  }
  return plan;
}

// ---- DHIS2 tracker payload (same shape as the app's createSignal) ----
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', ALNUM = LETTERS + '0123456789';
export function newUid(rand) {
  const r = rand(11); let s = LETTERS[r[0] % 52];
  for (let i = 1; i < 11; i++) {s += ALNUM[r[i] % 62];}
  return s;
}
export function makeKey(countryCode, rand, d = new Date()) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = rand(5);
  return `SIG-${(countryCode || 'XX').toUpperCase()}-${d.toISOString().slice(0, 10).replace(/-/g, '')}-${[...r].map(x => A[x % A.length]).join('')}`;
}
const GROUP = { BIO: 'BIOLOGICAL', CHE: 'CHEMICAL', RAD: 'RADIONUCLEAR', NAT: 'NATURAL', TEC: 'TECHNOLOGICAL', SOC: 'SOCIETAL', UNK: 'UNKNOWN' };
export const hazardGroupOf = (code) => GROUP[(code || '').split('_')[0]] || 'UNKNOWN';

// ctx: { IDS, rand(n)->Uint8Array, orgUnit, countryCode, leadSector: {group: sector}, username }
export function buildSignalPayload(draft, ctx) {
  const { IDS, rand } = ctx;
  const now = new Date().toISOString().slice(0, 23);
  const te = newUid(rand), en = newUid(rand);
  const hg = hazardGroupOf(draft.hazard);
  const attrs = {
    key: makeKey(ctx.countryCode, rand), title: draft.title, stage: 'RAW', list: 'INCOMING' /* G-13: a new RAW signal is an incoming report */, method: draft.method, hazardGroup: hg, hazard: draft.hazard,
    leadSector: (ctx.leadSector || {})[hg] || 'HUMAN', source: draft.source, confidentiality: 'OPEN',
    detectedAt: draft.detectedAt || now, stageEnteredAt: now, sourceCount: 1,
    origin: draft.origin, extId: draft.extId, extUrl: draft.extUrl, extPinnedAt: draft.extPinnedAt, extBoards: draft.extBoards, externalRef: draft.articleId
  };
  const attributes = Object.entries(attrs).filter(([k, v]) => IDS.attributes[k] && v !== '' && v !== null && v !== undefined).map(([k, v]) => ({ attribute: IDS.attributes[k], value: String(v) }));
  const dv = (o) => Object.entries(o).filter(([k, v]) => IDS.des[k] && v !== '' && v !== null && v !== undefined).map(([k, v]) => ({ dataElement: IDS.des[k], value: String(v) }));
  const ev = (stageKey, values) => ({ event: newUid(rand), program: IDS.program, programStage: IDS.stages[stageKey], enrollment: en, trackedEntity: te, orgUnit: ctx.orgUnit, occurredAt: now, status: 'COMPLETED', dataValues: dv(values) });
  return {
    trackedEntity: te,
    payload: { trackedEntities: [{ trackedEntity: te, trackedEntityType: IDS.tet, orgUnit: ctx.orgUnit,
      enrollments: [{ enrollment: en, program: IDS.program, orgUnit: ctx.orgUnit, status: 'ACTIVE', enrolledAt: now, occurredAt: now.slice(0, 10), attributes,
        events: [
          ev('intake', { report: draft.report, reliability: draft.reliability, sourceDetection: draft.sourceDetection, place: draft.place, reporterOrg: 'EIOS' }),
          ev('log', { logFrom: '', logTo: 'RAW', logAction: 'CREATED', logReason: `EIOS import (article ${draft.articleId})`, logUser: ctx.username || 'eios-connector' })
        ] }] }] }
  };
}

// Tracker filter for existing extIds (chunks of 50).
// Caller should run through store.trackerPath / withTrackerOuScope when a session exists.
export function existingQuery(IDS, extIds, { ouQuery = 'ouMode=ACCESSIBLE' } = {}) {
  const filter = `${IDS.attributes.extId}:in:${extIds.map(encodeURIComponent).join(';')}`;
  return `/tracker/trackedEntities?program=${IDS.program}&${ouQuery}&fields=trackedEntity,attributes[attribute,value]&pageSize=200&filter=${filter}`;
}

export function isDue(conf, state, now = Date.now()) {
  if (!conf || !conf.enabled || conf.paused) {return { due: false, why: 'disabled' };}
  if (state && state.requestedAt && (!state.lastRunAt || state.requestedAt > state.lastRunAt)) {return { due: true, why: 'requested' };}
  if (Number(conf.intervalMin) === 0) {return { due: false, why: 'manual-only' };}
  const every = Math.max(1, Number(conf.intervalMin) || 10) * 60e3;
  const last = state && state.lastRunAt ? Date.parse(state.lastRunAt) : 0;
  return now - last >= every - 15e3 ? { due: true, why: 'schedule' } : { due: false, why: 'not-due' };
}

export function nextDue(conf, state) {
  if (!conf || !conf.enabled || conf.paused || Number(conf.intervalMin) === 0) {return null;}
  const last = state && state.lastRunAt ? Date.parse(state.lastRunAt) : 0;
  return last ? new Date(last + (Number(conf.intervalMin) || 10) * 60e3) : new Date();
}
