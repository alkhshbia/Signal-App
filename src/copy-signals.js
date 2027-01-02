// Optional, one-time copy of the signals in the program that versions up to 1.3.0 used (and another app still uses)
// into this app's own program. The earlier program is only read. Safe to run again: a signal whose key is already here
// is skipped, and a signal is written with its events in one import, so none is ever half copied.
import { get, trackerImport, newUid } from './api.js';
import { IDS } from './ids.js';
import { OLD } from './old-ids.js';
import { S } from './store.js';
import { utcStamp } from './ui.js';
import { compute717, dayOf, parseEraMeta } from './s717.js';
import { responseAttrs } from './era-record.js';
import { suggestEra } from './tasks.js';
import { saveConfig, defaultConfig } from './config.js';

const OLD_NS = 'signal-mgmt';
const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v, k]));
const ATTR = invert(OLD.attributes), DE = invert(OLD.des), STAGE = invert(OLD.stages), REL = invert(OLD.relationshipTypes);
const at = (e) => String(e.occurredAt || e.createdAt || '');

// Where a saved ERA date came from, read from the log the earlier version wrote: { auto, date, text, at, by } or null.
export function eraOrigin(events, n) {
  const auto = new RegExp(`^ERA${n} .*= (\\d{4}-\\d{2}-\\d{2}) \\(`);
  const logs = events.filter(e => e.stage === 'log' && ((e.v.logAction === 'ERA_AUTO' && auto.test(e.v.logReason || '')) || (e.v.logAction === 'ERA_UPDATE' && new RegExp(`ERA${n}:`).test(e.v.logReason || ''))));
  const last = logs[logs.length - 1]; if (!last) return null;
  const isAuto = last.v.logAction === 'ERA_AUTO';
  return { auto: isAuto, date: isAuto ? auto.exec(last.v.logReason)[1] : '', text: last.v.logReason, at: at(last), by: last.v.logUser || '' };
}

// Values of fields this program leaves out. What another field already says is dropped; anything else goes to the history.
function leftOut(a, events) {
  const notes = []; const all = (stage) => events.filter(e => e.stage === stage); const latest = (k) => a[k] || '';
  for (const e of all('intake')) {
    if (e.v.cases && e.v.cases !== latest('cases')) notes.push(`Cases at intake: ${e.v.cases}`);
    if (e.v.deaths && e.v.deaths !== latest('deaths')) notes.push(`Deaths at intake: ${e.v.deaths}`);
    if (e.v.sourceDetection && e.v.sourceDetection !== dayOf(a.detectedAt)) notes.push(`Source detection date: ${e.v.sourceDetection}`);
  }
  if (a.externalRef && !String(a.extId || '').includes(a.externalRef)) notes.push(`External reference: ${a.externalRef}`);
  if (a.assessedAt && !all('risk').some(e => dayOf(at(e)) === dayOf(a.assessedAt))) notes.push(`Risk assessed at: ${a.assessedAt}`);
  for (const e of all('ibs')) if (e.v.ibsDataElement) notes.push(`Threshold data element: ${e.v.ibsDataElement}`);
  for (const e of all('enrichment')) if (e.v.enrUser) notes.push(`Enrichment of ${dayOf(at(e))} requested by: ${e.v.enrUser}`);
  for (const e of all('action')) if (e.v.actMandatory === 'false') notes.push(`Not mandatory for early response: ${e.v.actType} ${e.v.actDescription || ''}`.trim());
  for (const e of all('closure')) for (const [k, label] of [['finalClass', 'Final classification'], ['earWell', 'What went well'], ['earBottlenecks', 'Review bottlenecks']]) if (e.v[k]) notes.push(`${label}: ${e.v[k]}`);
  return notes;
}

// One tracked entity of the earlier program as an import for this one. Pure apart from new ids.
export function convertSignal(te, { now = utcStamp(), user = (S.me && S.me.username) || '' } = {}) {
  const en = (te.enrollments || []).find(e => e.program === OLD.program); if (!en) return null;
  const a = Object.fromEntries((te.attributes || en.attributes || []).filter(x => ATTR[x.attribute]).map(x => [ATTR[x.attribute], x.value]));
  const events = (en.events || []).filter(e => STAGE[e.programStage]).map(e => ({ ...e, id: newUid(), stage: STAGE[e.programStage], v: Object.fromEntries((e.dataValues || []).filter(d => DE[d.dataElement]).map(d => [DE[d.dataElement], d.value])) }))
    .sort((x, y) => at(x).localeCompare(at(y)));
  const idOf = Object.fromEntries(events.map(e => [e.event, e.id]));
  const notes = leftOut(a, events); const counts = { links: 0, loose: 0, review: 0 };

  for (const e of events.filter(x => x.stage === 'action')) { const era = suggestEra(e.v.actType); if (era) { e.v.actEra = era; counts.links++; } else counts.loose++; }
  for (const e of events.filter(x => x.stage === 'restricted' && x.v.srcReporter)) e.v.reporterName = e.v.reporterName || e.v.srcReporter;
  for (const e of events.filter(x => x.stage === 'corrective' && x.v.caBottleneck)) e.v.caBottleneck = idOf[e.v.caBottleneck] || '';

  // The earlier version set ERA dates by itself when a task was finished or an assessment was saved. That is not
  // necessarily the day the action was achieved, so those keep their date and wait for review.
  const rec = events.filter(e => e.stage === 's717').slice(-1)[0];
  if (rec) {
    const meta = parseEraMeta(rec.v.eraMeta); const review = [];
    for (let n = 1; n <= 7; n++) {
      const date = rec.v[`era${n}Date`], status = rec.v[`era${n}Status`]; if (!['DONE', 'NA'].includes(status)) continue;
      const from = eraOrigin(events, n);
      meta[n] = { src: 'LEGACY', ...(from ? { note: from.text, at: from.at, by: from.by } : {}) };
      if (status === 'DONE' && from && from.auto && from.date === date) { meta[n].review = 1; review.push(`ERA${n} ${date}`); counts.review++; }
    }
    rec.v.eraMeta = JSON.stringify(meta);
    const sig = { a }; const next = responseAttrs(sig, rec.v);
    if (review.length) notes.push(`Set automatically, to review: ${review.join(', ')}`);
    if (a.responseDoneAt && dayOf(a.responseDoneAt) !== compute717(sig, rec.v).completion) notes.push(`Early response completed before the copy: ${dayOf(a.responseDoneAt)}`);
    Object.assign(a, next);
  }
  const id = newUid(), enrollment = newUid(); const orgUnit = en.orgUnit || te.orgUnit;
  const list = (obj, ids, key) => Object.entries(obj).filter(([k, v]) => ids[k] && v !== '' && v !== null && v !== undefined).map(([k, v]) => ({ [key]: ids[k], value: String(v) }));
  const base = { program: IDS.program, enrollment, trackedEntity: id, status: 'COMPLETED' };
  const out = events.map(e => ({ ...base, event: e.id, programStage: IDS.stages[e.stage], orgUnit: e.orgUnit || orgUnit, occurredAt: e.occurredAt || e.createdAt, dataValues: list(e.v, IDS.des, 'dataElement') }));
  out.push({ ...base, event: newUid(), programStage: IDS.stages.log, orgUnit, occurredAt: now, dataValues: list({ logFrom: a.stage, logTo: a.stage, logAction: 'COPIED', logReason: ['Copied from the earlier program', ...notes].join(' · '), logUser: user }, IDS.des, 'dataElement') });
  return { key: a.key, oldId: te.trackedEntity, id, counts, notes,
    payload: { trackedEntities: [{ trackedEntity: id, trackedEntityType: IDS.tet, orgUnit: te.orgUnit || orgUnit, enrollments: [{ enrollment, program: IDS.program, orgUnit, status: en.status || 'ACTIVE', enrolledAt: en.enrolledAt, occurredAt: en.occurredAt || en.enrolledAt, attributes: list(a, IDS.attributes, 'attribute'), events: out }] }] } };
}

async function readAll(program, fields) {
  const out = [];
  for (let page = 1; page <= 200; page++) {
    const r = await get(`/tracker/trackedEntities?program=${program}&orgUnitMode=ACCESSIBLE&fields=${fields}&page=${page}&pageSize=100`);
    const list = r.trackedEntities || r.instances || []; out.push(...list); if (list.length < 100) break;
  }
  return out;
}
const REL_FIELDS = 'relationships[relationshipType,from[trackedEntity[trackedEntity]],to[trackedEntity[trackedEntity]]]';
const keysHere = async () => new Map((await readAll(IDS.program, 'trackedEntity,attributes[attribute,value]')).map(te => [((te.attributes || []).find(x => x.attribute === IDS.attributes.key) || {}).value, te.trackedEntity]));

// What a run would do, without writing anything. null when there is no earlier program to read.
export async function planCopy() {
  try { await get(`/programs/${OLD.program}?fields=id`); } catch { return null; }
  const old = await readAll(OLD.program, `trackedEntity,orgUnit,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,attributes[attribute,value],events[event,programStage,orgUnit,occurredAt,createdAt,status,dataValues[dataElement,value]]],${REL_FIELDS}`);
  const here = await keysHere(); const all = old.map(te => convertSignal(te)).filter(Boolean); const items = all.filter(x => !here.has(x.key));
  const sum = (k) => items.reduce((n, x) => n + x.counts[k], 0);
  return { old, items, keyOf: new Map(all.map(x => [x.oldId, x.key])), counts: { total: all.length, n: items.length, skip: all.length - items.length, links: sum('links'), loose: sum('loose'), review: sum('review') } };
}

// Links between signals, for every pair that is here and not linked yet.
async function copyLinks(plan) {
  const here = await keysHere(); const pair = (type, a, b) => type + [a, b].sort().join('-');
  const ends = (r) => [r.from && r.from.trackedEntity && r.from.trackedEntity.trackedEntity, r.to && r.to.trackedEntity && r.to.trackedEntity.trackedEntity];
  const have = new Set((await readAll(IDS.program, 'trackedEntity,' + REL_FIELDS)).flatMap(te => (te.relationships || []).map(r => pair(r.relationshipType, ...ends(r)))));
  const out = [];
  for (const r of plan.old.flatMap(te => te.relationships || [])) {
    const type = IDS.relationshipTypes[REL[r.relationshipType]]; const [from, to] = ends(r).map(x => here.get(plan.keyOf.get(x))); if (!type || !from || !to) continue;
    const p = pair(type, from, to); if (have.has(p)) continue; have.add(p);
    out.push({ relationship: newUid(), relationshipType: type, from: { trackedEntity: { trackedEntity: from } }, to: { trackedEntity: { trackedEntity: to } } });
  }
  if (out.length) await trackerImport({ relationships: out }, { strategy: 'CREATE' });
  return out.length;
}

export async function runCopy(plan, log = () => {}) {
  let copied = 0, failed = 0;
  for (const x of plan.items) {
    try { await trackerImport(x.payload, { strategy: 'CREATE' }); copied++; log(`✓ ${x.key}`); }
    catch (e) { failed++; log(`✕ ${x.key}: ${e.message}`); }
  }
  const links = await copyLinks(plan); if (links) log(`${links} link(s) between signals`);
  return { copied, failed, links };
}

// The settings of the earlier app. Nothing that sends or fetches by itself is switched on, so that two apps do not
// notify twice; API keys live in DHIS2 routes and are never read.
export async function copySettings(user) {
  const res = await get(`/dataStore/${OLD_NS}/config`).catch(() => null); if (!res) throw new Error('No earlier settings found.');
  const own = defaultConfig(); const next = { ...own, ...Object.fromEntries(Object.entries(res).filter(([k]) => k in own || ['ai', 'enrichSources', 'related', 'taxonomy', 'reportOrg', 'emailFooter'].includes(k))) };
  next.autoNotify = false; next.eios = { ...(next.eios || {}), enabled: false };
  if (next.ai) { next.ai = { ...next.ai, enabled: false }; delete next.ai.routeCode; delete next.ai.route; }
  // versions up to 1.3.0 knew one country's neighbours without a setting
  if (!(res.enrichNeighbours || []).length && String(res.countryCode).toUpperCase() === 'DJ') next.enrichNeighbours = ['Ethiopia', 'Somalia', 'Somaliland', 'Eritrea', 'Yemen'];
  return saveConfig(next, user);
}
