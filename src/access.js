// Server-side access rules. Everything the app restricts is also restricted by DHIS2 sharing, so a user
// calling the DHIS2 API directly gets no more than the app shows them.
//  - Data store entries (signal-mgmt namespace): each key has its own sharing.
//  - Routes (AI and open sources): only the groups that run enrichment can use them; only configuration
//    admins can change them.
//  - Personal and confidential content: moved to the "Restricted details" stage (see restricted.js), with a
//    one-time migration of signals recorded before version 1.3.0.
import { get, post, dsGet, NS } from './api.js';
import { IDS } from './ids.js';
import { RESTRICTED_LEVELS, maskedTitle, MASKED_REPORT } from './restricted.js';
import { optLabel } from './i18n.js';

const G = IDS.userGroups;
const acc = (map) => Object.entries(map).map(([k, access]) => ({ id: G[k], access }));

// key -> { public, groups } (metadata access positions: r = read, w = write)
export const DATASTORE_RULES = {
  'config':         { public: 'r-------', groups: { admins: 'rw------' } },
  'config-history': { public: '--------', groups: { admins: 'rw------' } },
  'notify-state':   { public: '--------', groups: { triage: 'rw------', assessors: 'rw------', managers: 'rw------', admins: 'rw------' } },
  'ibs-state':      { public: 'r-------', groups: { managers: 'rw------', admins: 'rw------' } },
  'eios-state':     { public: 'r-------', groups: { admins: 'rw------', managers: 'rw------' }, connectorUser: true }
};

// Sharing object for routes (used when a route is created or updated).
export function routeSharing() {
  const userGroups = {};
  for (const [k, access] of Object.entries({ triage: 'r-------', assessors: 'r-------', managers: 'r-------', admins: 'rw------' })) userGroups[G[k]] = { id: G[k], access };
  return { public: '--------', external: false, users: {}, userGroups };
}

async function setSharing(type, id, publicAccess, userGroupAccesses, userAccesses = []) {
  await post(`/sharing?type=${type}&id=${id}`, { object: { publicAccess, externalAccess: false, userGroupAccesses, userAccesses } });
}

async function keyMeta(key) {
  try { return await get(`/dataStore/${NS}/${key}/metaData`); } catch (e) { if (e.status === 404) return null; throw e; }
}

// Applies the data store and route sharing. Creates missing keys first so that they never start public.
export async function applyAccessRules(log = () => {}) {
  for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
    let meta = await keyMeta(key);
    if (!meta) { await post(`/dataStore/${NS}/${key}`, {}); meta = await keyMeta(key); }
    const users = [];
    if (rule.connectorUser) {
      const st = await dsGet(key, {}).catch(() => ({}));
      const uname = st && st.connector && st.connector.user;
      if (uname) {
        const u = await get(`/users?filter=username:eq:${encodeURIComponent(uname)}&fields=id&paging=false`).catch(() => ({ users: [] }));
        if (u.users && u.users[0]) users.push({ id: u.users[0].id, access: 'rw------' });
      }
    }
    await setSharing('dataStore', meta.id, rule.public, acc(rule.groups), users);
    log(`Data store ${key}: public ${rule.public}, ${Object.keys(rule.groups).join(', ')}${users.length ? ', connector user' : ''}`);
  }
  const routes = (await get('/routes?fields=id,code&paging=false').catch(() => ({ routes: [] }))).routes || [];
  const sh = routeSharing();
  for (const r of routes.filter(r => /^sig-/.test(r.code || ''))) {
    await setSharing('route', r.id, sh.public, Object.values(sh.userGroups));
    log(`Route ${r.code}: enrichment groups can run it, admins can change it`);
  }
}

// What is (not yet) enforced on this server, for the readiness check.
export async function accessStatus() {
  const out = { datastore: true, restrictedStage: !!IDS.stages.restricted, intakeClean: true };
  try {
    for (const [key, rule] of Object.entries(DATASTORE_RULES)) {
      const meta = await keyMeta(key);
      if (!meta) { if (key === 'config') out.datastore = false; continue; }
      const pub = (meta.sharing && meta.sharing.public) || '';
      if (pub[1] === 'w' || (rule.public === '--------' && pub[0] === 'r')) out.datastore = false;
    }
  } catch { out.datastore = null; }
  try {
    const st = await get(`/programStages/${IDS.stages.intake}?fields=programStageDataElements[dataElement[id]]`);
    const des = (st.programStageDataElements || []).map(p => p.dataElement.id);
    out.intakeClean = !des.includes(IDS.des.reporterName) && !des.includes(IDS.des.reporterPhone);
    await get(`/programStages/${IDS.stages.restricted}?fields=id`);
  } catch (e) { if (e.status === 404) out.restrictedStage = false; else out.intakeClean = null; }
  return out;
}

// Metadata for the migration window: the final metadata plus the old reporter fields still attached to the
// shared stages, so their values can be copied and cleared before the final metadata detaches them.
export function transitionalMetadata(md) {
  const copy = JSON.parse(JSON.stringify(md));
  const add = (stageKey, deKeys) => {
    const st = copy.programStages.find(s => s.id === IDS.stages[stageKey]);
    for (const k of deKeys) if (!st.programStageDataElements.some(p => p.dataElement.id === IDS.des[k]))
      st.programStageDataElements.push({ dataElement: { id: IDS.des[k] }, compulsory: false, allowProvidedElsewhere: false, displayInReports: false, sortOrder: st.programStageDataElements.length + 1 });
  };
  add('intake', ['reporterName', 'reporterPhone']);
  add('sourceReport', ['srcReporter']);
  return copy;
}

export async function needsMigration() {
  try {
    const st = await get(`/programStages/${IDS.stages.intake}?fields=programStageDataElements[dataElement[id]]`);
    return (st.programStageDataElements || []).some(p => [IDS.des.reporterName, IDS.des.reporterPhone].includes(p.dataElement.id));
  } catch { return false; }
}

// Copies reporter details and the content of restricted signals into "Restricted details" events, then clears
// them from the shared stages and masks the shared title. Safe to run again: signals already done are skipped.
export async function migrateRestricted(log = () => {}) {
  const P = IDS.program, S = IDS.stages, D = IDS.des, A = IDS.attributes;
  const tes = []; let page = 1;
  for (;;) {
    const res = await get(`/tracker/trackedEntities?program=${P}&orgUnitMode=ACCESSIBLE&fields=trackedEntity,orgUnit,attributes[attribute,value],enrollments[enrollment,program,orgUnit,enrolledAt,occurredAt,status,events[event,programStage,orgUnit,occurredAt,status,dataValues[dataElement,value]]]&page=${page}&pageSize=200`);
    const list = res.trackedEntities || res.instances || [];
    tes.push(...list); if (list.length < 200 || ++page > 100) break;
  }
  const uid = () => { const a = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', b = a + '0123456789'; const r = crypto.getRandomValues(new Uint8Array(11)); let s = a[r[0] % 52]; for (let i = 1; i < 11; i++) s += b[r[i] % 62]; return s; };
  let done = 0, skipped = 0;
  const batch = { enrollments: [], events: [] };
  const flush = async () => {
    if (!batch.events.length && !batch.enrollments.length) return;
    const res = await post('/tracker?async=false&importStrategy=CREATE_AND_UPDATE&atomicMode=OBJECT', batch).catch(e => e.body || { status: 'ERROR', message: e.message });
    const errs = (res.validationReport && res.validationReport.errorReports) || [];
    if (errs.length) log('Errors: ' + errs.slice(0, 5).map(e => e.message).join(' | '));
    batch.enrollments = []; batch.events = [];
  };
  for (const te of tes) {
    const en = (te.enrollments || []).find(e => e.program === P); if (!en) continue;
    const attr = Object.fromEntries((te.attributes || []).map(a => [a.attribute, a.value]));
    const level = attr[A.confidentiality] || 'OPEN';
    const restrictedSig = RESTRICTED_LEVELS.includes(level);
    const evs = en.events || [];
    const val = (ev, k) => ((ev.dataValues || []).find(d => d.dataElement === D[k]) || {}).value || '';
    const hasRestricted = evs.some(e => e.programStage === S.restricted && (val(e, 'rdKind') || 'INTAKE') === 'INTAKE');
    const intake = evs.find(e => e.programStage === S.intake);
    const base = (ev) => ({ event: ev.event, program: P, programStage: ev.programStage, enrollment: en.enrollment, trackedEntity: te.trackedEntity, orgUnit: ev.orgUnit || en.orgUnit, occurredAt: ev.occurredAt, status: ev.status || 'COMPLETED' });
    const newEv = (values) => ({ event: uid(), program: P, programStage: S.restricted, enrollment: en.enrollment, trackedEntity: te.trackedEntity, orgUnit: en.orgUnit, occurredAt: (intake && intake.occurredAt) || en.enrolledAt, status: 'COMPLETED',
      dataValues: Object.entries(values).filter(([, v]) => v).map(([k, v]) => ({ dataElement: D[k], value: String(v) })) });
    let touched = false;
    if (intake) {
      const rn = val(intake, 'reporterName'), rp = val(intake, 'reporterPhone'), report = val(intake, 'report');
      const title = attr[A.title] || '';
      const alreadyMasked = report === MASKED_REPORT;
      if ((rn || rp || (restrictedSig && !alreadyMasked)) && !hasRestricted) {
        batch.events.push(newEv({ rdKind: 'INTAKE', reporterName: rn, reporterPhone: rp, ...(restrictedSig ? { rdTitle: title, rdReport: report } : {}) }));
        touched = true;
      }
      const clear = [];
      if (rn) clear.push({ dataElement: D.reporterName, value: null });
      if (rp) clear.push({ dataElement: D.reporterPhone, value: null });
      if (restrictedSig && !alreadyMasked) clear.push({ dataElement: D.report, value: MASKED_REPORT });
      if (clear.length) { batch.events.push({ ...base(intake), dataValues: clear }); touched = true; }
      if (restrictedSig && !alreadyMasked) {
        const attrs = Object.entries(attr).map(([attribute, value]) => ({ attribute, value }));
        const ti = attrs.find(a => a.attribute === A.title);
        const masked = maskedTitle(level, optLabel('hazard', attr[A.hazard]));
        if (ti) ti.value = masked; else attrs.push({ attribute: A.title, value: masked });
        batch.enrollments.push({ enrollment: en.enrollment, trackedEntity: te.trackedEntity, program: P, orgUnit: en.orgUnit, status: en.status, enrolledAt: en.enrolledAt, occurredAt: en.occurredAt, attributes: attrs });
        touched = true;
      }
    }
    for (const ev of evs.filter(e => e.programStage === S.sourceReport)) {
      const who = val(ev, 'srcReporter');
      if (!who) continue;
      batch.events.push(newEv({ rdKind: 'SOURCE', srcReporter: who }));
      batch.events.push({ ...base(ev), dataValues: [{ dataElement: D.srcReporter, value: null }] });
      touched = true;
    }
    if (touched) done++; else skipped++;
    if (batch.events.length + batch.enrollments.length >= 60) await flush();
  }
  await flush();
  log(`Restricted details: ${done} signal(s) migrated, ${skipped} had nothing to move.`);
  return { done, skipped };
}
