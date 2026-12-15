// 7-1-7 engine, aligned with the RTSL "BRD: 7-1-7 Performance Tracking and EWAR coordination in EMS" (v4, Nov 2026)
// and the 7-1-7 Alliance definitions:
//  - emergence (t0) -> detection (td) <= 7 days; detection -> notification (tn) <= 1 day;
//  - notification -> completion of all applicable early response actions (max ERA date) <= 7 days;
//  - intervals are counted in calendar days; the full target is met only if all three are met.
import { get } from './api.js';
import { IDS } from './ids.js';
import { cfg } from './config.js';
import { S, DE_KEY, STAGE_KEY } from './store.js';
import { localDateInput, parseUtc } from './ui.js';
import { getLang } from './i18n.js';

export const ERAS = [
  { n: 1, en: 'Initiate investigation or deploy an investigation or response team', fr: 'Lancer une investigation ou déployer une équipe d’investigation / de riposte', ar: 'بدء التحقيق أو نشر فريق تحقيق / استجابة', short: { en: 'Investigation / RRT', fr: 'Investigation / ERR', ar: 'التحقيق / الفريق' } },
  { n: 2, en: 'Conduct epidemiological analysis and an initial risk assessment', fr: 'Réaliser l’analyse épidémiologique et une évaluation initiale des risques', ar: 'إجراء التحليل الوبائي وتقييم أولي للمخاطر', short: { en: 'Epi analysis & risk assessment', fr: 'Analyse épi & évaluation', ar: 'التحليل وتقييم المخاطر' } },
  { n: 3, en: 'Obtain laboratory confirmation of the outbreak etiology', fr: 'Obtenir la confirmation de laboratoire de l’étiologie', ar: 'الحصول على التأكيد المختبري للمسبب', short: { en: 'Lab confirmation', fr: 'Confirmation labo', ar: 'التأكيد المختبري' } },
  { n: 4, en: 'Initiate appropriate case management and IPC measures in health facilities', fr: 'Mettre en place la prise en charge et les mesures PCI dans les formations sanitaires', ar: 'بدء إدارة الحالات وتدابير الوقاية من العدوى في المرافق', short: { en: 'Case management & IPC', fr: 'Prise en charge & PCI', ar: 'إدارة الحالات والوقاية' } },
  { n: 5, en: 'Initiate appropriate public health countermeasures in affected communities', fr: 'Mettre en place les contre-mesures de santé publique dans les communautés touchées', ar: 'بدء تدابير الصحة العامة في المجتمعات المتأثرة', short: { en: 'PH countermeasures', fr: 'Contre-mesures', ar: 'تدابير الصحة العامة' } },
  { n: 6, en: 'Initiate appropriate risk communication and community engagement', fr: 'Lancer la communication sur les risques et l’engagement communautaire', ar: 'بدء الإبلاغ عن المخاطر والمشاركة المجتمعية', short: { en: 'RCCE', fr: 'CREC', ar: 'الإبلاغ والمشاركة' } },
  { n: 7, en: 'Establish a coordination mechanism', fr: 'Mettre en place un mécanisme de coordination', ar: 'إنشاء آلية تنسيق', short: { en: 'Coordination', fr: 'Coordination', ar: 'التنسيق' } }
];
export const eraLabel = (n, short) => { const e = ERAS[n - 1]; const L = getLang(); return short ? (e.short[L] || e.short.en) : (e[L] || e.en); };

// Operational action types that, when completed, set the matching early response action (7-1-7 as a by-product of normal work).
export const ACTION_TO_ERA = { INVESTIGATION: 1, RRT: 1, SAMPLING: 3, CASE_MGMT: 4, IPC: 4, VACCINATION: 5, VECTOR: 5, WASH: 5, ANIMAL: 5, DECON: 5, FOOD_RECALL: 5, EVACUATION: 5, RISK_COMM: 6, COORDINATION: 7 };

// Annex A taxonomy (7-1-7 Alliance Data Reporting Indicator Guidance): each bottleneck has a paired enabler; same code.
const TAX = [
  ['CLINICAL', 'Clinical or health care worker', 'Personnel clinique ou de santé', [
    ['CLIN_TRAINING', 'Health professional with inadequate training in surveillance and response', 'Health professionals with adequate training in surveillance and response'],
    ['CLIN_CASE_MGMT', 'Limited clinical case management capacity', 'Strong clinical case management capacity'],
    ['CLIN_SUSPICION', 'Low awareness or clinical suspicion by health workers', 'High awareness and clinical suspicion by health workers'],
    ['CLIN_FOCAL', 'Inadequate clinical surveillance focal point / capacity', 'Adequate clinical surveillance focal point / capacity']]],
  ['COORDINATION', 'Coordination', 'Coordination', [
    ['COORD_AGENCIES', 'Inadequate coordination across public health units or agencies', 'Adequate coordination across public health units or agencies'],
    ['COORD_MULTISECTORAL', 'Inadequate multisectoral/disciplinary response teams', 'Adequate multisectoral/disciplinary response teams'],
    ['COORD_ONE_HEALTH', 'Inadequate One Health information sharing/collaboration', 'Adequate One Health information sharing/collaboration'],
    ['COORD_RESPONSE', 'Weak response coordination, including incident management and rapid response team capacity', 'Strong response coordination, including incident management and rapid response team capacity'],
    ['COORD_NEIGHBOURS', 'Inadequate coordination with neighboring countries', 'Adequate coordination with neighboring countries'],
    ['COORD_PUBLIC_PRIVATE', 'Inadequate coordination between public and private sectors', 'Adequate coordination between public and private sectors']]],
  ['LABORATORY', 'Laboratory', 'Laboratoire', [
    ['LAB_CAPACITY', 'Inadequate laboratory diagnostic capacity', 'Adequate laboratory diagnostic capacity'],
    ['LAB_COLLECTION', 'Delayed specimen collection', 'Timely specimen collection'],
    ['LAB_TRANSPORT', 'Delayed specimen transportation', 'Timely specimen transportation'],
    ['LAB_COMMODITIES', 'Inadequate diagnostic commodities (lab reagents, RDTs, specimen collection kits)', 'Adequate diagnostic commodities (lab reagents, RDTs, specimen collection kits)'],
    ['LAB_REPORTING', 'Laboratory reporting failure or delay', 'Timely and accurate laboratory reporting'],
    ['LAB_TAT', 'Slow internal laboratory turnaround time', 'Fast internal laboratory turnaround time']]],
  ['DATA_SYSTEMS', 'Data systems', 'Systèmes de données', [
    ['DATA_TIMELY', 'Lack of timely or complete surveillance data', 'Timely and complete surveillance data'],
    ['DATA_TECH', 'Technological challenge for electronic surveillance/reporting systems (e.g. network coverage)', 'Reliable technology for electronic surveillance/reporting systems (e.g. network coverage)']]],
  ['EVENT', 'Event characteristics', 'Caractéristiques de l’événement', [
    ['EVENT_ACCESS', 'Access issues (e.g. remote, fragile, conflict settings, climate conditions)', 'Adequate access (e.g. in remote, fragile, conflict settings, and varying climate conditions)']]],
  ['COMMUNITY', 'Patient & community', 'Patient et communauté', [
    ['COMM_CARE_SEEKING', 'Delay in care-seeking by patient', 'Timely care-seeking by patient'],
    ['COMM_DETECTION', 'Inadequate sensitivity of community detection', 'Adequate sensitivity of community detection'],
    ['COMM_TRUST', 'Low community knowledge or trust', 'High community knowledge and trust'],
    ['COMM_RCCE', 'Inadequate risk communications or community engagement', 'Adequate risk communications and community engagement']]],
  ['PROCEDURES', 'Planning & procedures', 'Planification et procédures', [
    ['PROC_NOTIFICATION', 'Failure to follow event notification procedures', 'Consistent adherence to event notification procedures'],
    ['PROC_RA_VERIFICATION', 'Failure to follow initial risk assessment or event verification procedures', 'Consistent adherence to initial risk assessment and event verification procedures'],
    ['PROC_NOTIF_IN_PLACE', 'Inadequate procedures in place for event notification', 'Adequate procedures in place for event notification'],
    ['PROC_PLANS', 'Inadequate risk assessments, preparedness, or response plans', 'Adequate risk assessments, preparedness, and response plans'],
    ['PROC_POLICIES', 'Inadequate surveillance or response policies and guidelines', 'Adequate surveillance and response policies and guidelines']]],
  ['RESOURCES', 'Resources & procurement', 'Ressources et approvisionnement', [
    ['RES_FINANCING', 'Inadequate financing or resources for response initiation or rapid resource mobilization', 'Adequate financing and resources for response initiation and rapid resource mobilization'],
    ['RES_COUNTERMEASURES', 'Limited availability of treatments, countermeasures or personal protective equipment', 'Sufficient availability of treatments, countermeasures and personal protective equipment'],
    ['RES_LOGISTICS', 'Logistics and shipment delays', 'Timely logistics and shipment'],
    ['RES_HR', 'Human resources gaps for public health', 'Adequate human resources for public health'],
    ['RES_APPROVALS', 'Delayed approvals (e.g. bureaucratic, regulatory, etc.)', 'Timely approvals (e.g. bureaucratic, regulatory, etc.)'],
    ['RES_PUBLIC_ASSISTANCE', 'Inadequate public financial assistance (e.g. treatments; to offset PHSM impacts)', 'Adequate public financial assistance (e.g. treatments; to offset PHSM impacts)']]]
];
export const DEFAULT_TAXONOMY = TAX.flatMap(([theme, en, fr, items]) => items.map(([code, b, e]) => ({ code, theme, themeEn: en, themeFr: fr, bottleneck: b, enabler: e })));

// JEE (3rd edition) technical areas
export const JEE_AREAS = [
  ['P1', 'Legal instruments'], ['P2', 'Financing'], ['P3', 'IHR coordination, NFP functions and advocacy'], ['P4', 'Antimicrobial resistance'], ['P5', 'Zoonotic disease'],
  ['P6', 'Food safety'], ['P7', 'Biosafety and biosecurity'], ['P8', 'Immunization'], ['D1', 'National laboratory system'], ['D2', 'Surveillance'], ['D3', 'Human resources'],
  ['R1', 'Health emergency management'], ['R2', 'Linking public health with security authorities'], ['R3', 'Health services provision'], ['R4', 'Infection prevention and control'],
  ['R5', 'Risk communication and community engagement'], ['PoE', 'Points of entry and border health'], ['CE', 'Chemical events'], ['RE', 'Radiation emergencies']
].map(([code, label]) => ({ code, label }));

export function taxonomy() { const c = cfg(); return (c.taxonomy && c.taxonomy.length ? c.taxonomy : DEFAULT_TAXONOMY); }
export function categoryLabel(code, kind) {
  const x = taxonomy().find(t => t.code === code); if (!x) return code || '';
  return kind === 'ENABLER' ? x.enabler : x.bottleneck;
}
export function themeOf(code) { const x = taxonomy().find(t => t.code === code); return x ? (getLang() === 'fr' ? x.themeFr || x.themeEn : x.themeEn) : ''; }

// ---- Day arithmetic in the display time zone ----
export function dayOf(v) { if (!v) return null; const s = /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : localDateInput(v); return s; }
export function daysBetween(a, b) {
  const x = dayOf(a), y = dayOf(b); if (!x || !y) return null;
  return Math.round((Date.UTC(...y.split('-').map((n, i) => i === 1 ? n - 1 : +n)) - Date.UTC(...x.split('-').map((n, i) => i === 1 ? n - 1 : +n))) / 864e5);
}
const today = () => localDateInput(new Date());

// ---- Event-level computation ----
// rec: values of the 7-1-7 record event (may be {}), sig: signal with attributes in sig.a
export function compute717(sig, rec = {}) {
  const a = sig.a || {}; const t = cfg().sla || {};
  const T = { det: t.detectionD || 7, not: Math.max(1, Math.round((t.notificationH || 24) / 24)), res: t.responseD || 7 };
  const historical = a.historical === 'true';
  const emergence = a.onset || null, detection = dayOf(a.detectedAt), notification = dayOf(a.notifiedAt);
  const eras = ERAS.map(e => {
    const st = rec['era' + e.n + 'Status'] || 'NOT_DONE', date = rec['era' + e.n + 'Date'] || '', reason = rec['era' + e.n + 'Reason'] || '';
    const days = st === 'DONE' && date && notification ? daysBetween(notification, date) : null;
    return { n: e.n, status: st, date, reason, days, cell: st === 'NA' ? 'na' : st === 'DONE' && date ? (days !== null && days <= T.res ? 'met' : days !== null ? 'missed' : 'met') : 'notdone' };
  });
  const applicable = eras.filter(e => e.status !== 'NA');
  const done = applicable.filter(e => e.status === 'DONE' && e.date);
  const allDone = applicable.length > 0 && done.length === applicable.length;
  const completion = allDone ? done.map(e => e.date).sort().slice(-1)[0] : null;
  const initiation = done.length ? done.map(e => e.date).sort()[0] : null;
  const det = emergence && detection ? daysBetween(emergence, detection) : null;
  const not = detection && notification ? daysBetween(detection, notification) : null;
  const res = notification && completion ? daysBetween(notification, completion) : null;
  const status = (v, lim, started, runningDays) => historical ? 'historical' : v !== null && v < 0 ? 'invalid' : v !== null ? (v <= lim ? 'met' : 'missed') : !started ? 'na' : (runningDays !== null && runningDays > lim ? 'missed' : 'pending');
  const r = {
    historical, emergence, detection, notification, completion, initiation, eras, allDone,
    detection_: { days: det, target: T.det, status: status(det, T.det, false, null) },
    notification_: { days: not, target: T.not, status: status(not, T.not, !!detection, detection ? daysBetween(detection, today()) : null) },
    response_: { days: res, target: T.res, status: status(res, T.res, !!notification, notification ? daysBetween(notification, today()) : null) },
    initiationDays: notification && initiation ? daysBetween(notification, initiation) : null,
    reviewHeld: rec.reviewHeld === 'true', reviewDate: rec.reviewDate || '',
    eventEnd: rec.eventEndDate || '', lastOnset: rec.lastOnset || ''
  };
  r.full = historical ? 'historical' : [r.detection_, r.notification_, r.response_].some(x => x.status === 'invalid') ? 'invalid' : [r.detection_, r.notification_, r.response_].every(x => x.status === 'met') ? 'met' : [r.detection_, r.notification_, r.response_].some(x => x.status === 'missed') ? 'missed' : 'pending';
  // KPI 1: complete 7-1-7 data = all milestone dates and each ERA done (with date) or not applicable (with reason)
  r.complete = !!(emergence && detection && notification) && eras.every(e => (e.status === 'DONE' && e.date) || (e.status === 'NA'));
  // Out-of-sequence checks (REQ-MS-02): emergence <= detection <= notification <= ERA dates
  r.issues = [];
  if (emergence && detection && daysBetween(emergence, detection) < 0) r.issues.push('detectionBeforeEmergence');
  if (detection && notification && daysBetween(detection, notification) < 0) r.issues.push('notificationBeforeDetection');
  for (const e of done) if (notification && daysBetween(notification, e.date) < 0) r.issues.push('eraBeforeNotification:' + e.n);
  r.incompleteEras = !historical && notification ? eras.filter(e => e.status === 'NOT_DONE').map(e => e.n) : [];
  return r;
}

// Validation of a milestone edit (REQ-MS-02). Returns list of message keys.
export function validateMilestones({ emergence, detection, notification, eraDates = [] }) {
  const out = [];
  if (emergence && detection && daysBetween(emergence, detection) < 0) out.push('detectionBeforeEmergence');
  if (detection && notification && daysBetween(detection, notification) < 0) out.push('notificationBeforeDetection');
  const now = today();
  for (const [k, v] of Object.entries({ emergence, detection, notification })) if (v && daysBetween(now, v) > 0) out.push('futureDate:' + k);
  for (const d of eraDates) if (d && notification && daysBetween(notification, d) < 0) { out.push('eraBeforeNotification'); break; }
  return out;
}

// ---- Bulk loading of stage events for dashboards ----
const cache = new Map();
export function clearStageCache() { cache.clear(); }
export async function loadStageEvents(stageKey, { force } = {}) {
  if (!force && cache.has(stageKey)) return cache.get(stageKey);
  const out = []; let page = 1;
  for (;;) {
    const r = await get(`/tracker/events?program=${IDS.program}&programStage=${IDS.stages[stageKey]}&orgUnitMode=ACCESSIBLE&fields=event,trackedEntity,enrollment,orgUnit,occurredAt,createdAt,updatedAt,createdBy[username],dataValues[dataElement,value]&page=${page}&pageSize=1000`);
    const list = r.events || r.instances || [];
    out.push(...list.map(ev => ({ ...ev, stage: STAGE_KEY[IDS.stages[stageKey]] || stageKey, v: Object.fromEntries((ev.dataValues || []).map(d => [DE_KEY[d.dataElement] || d.dataElement, d.value])) })));
    if (list.length < 1000 || page > 30) break; page++;
  }
  cache.set(stageKey, out);
  return out;
}

// Which signals count as "events" for 7-1-7 (verified true, or with a 7-1-7 record), excluding historical.
export function isEvent(sig, recBySig) { return sig.a.historical !== 'true' && (!!sig.a.verifiedAt || !!(recBySig && recBySig.has(sig.id))); }

// Aggregate KPIs (BRD section 5): KPI1-5 + monitoring indicators. rows: [{sig, k (compute717)}], bes, cas
export function kpis(rows, bes = [], cas = []) {
  const n = rows.length;
  const withData = rows.filter(r => r.k.complete).length;
  const elig = (key) => rows.filter(r => ['met', 'missed'].includes(r.k[key].status));
  const met = (key) => rows.filter(r => r.k[key].status === 'met').length;
  const det = elig('detection_'), not = elig('notification_'), res = elig('response_');
  const fullElig = rows.filter(r => ['met', 'missed'].includes(r.k.full));
  const reviewed = rows.filter(r => r.k.reviewHeld).length;
  const caDone = cas.filter(c => c.v.caStatus === 'COMPLETED').length;
  const pct = (a, b) => b ? Math.round((a / b) * 100) : null;
  return {
    events: n, withData, kpi1: withData,
    detection: { met: met('detection_'), n: det.length, pct: pct(met('detection_'), det.length) },
    notification: { met: met('notification_'), n: not.length, pct: pct(met('notification_'), not.length) },
    response: { met: met('response_'), n: res.length, pct: pct(met('response_'), res.length) },
    full: { met: rows.filter(r => r.k.full === 'met').length, n: fullElig.length, pct: pct(rows.filter(r => r.k.full === 'met').length, fullElig.length) },
    review: { met: reviewed, n, pct: pct(reviewed, n) },
    corrective: { met: caDone, n: cas.length, pct: pct(caDone, cas.length) },
    bottlenecks: bes.filter(b => b.v.beKind !== 'ENABLER').length, enablers: bes.filter(b => b.v.beKind === 'ENABLER').length,
    median: {
      detection: median(det.map(r => r.k.detection_.days)), notification: median(not.map(r => r.k.notification_.days)), response: median(res.map(r => r.k.response_.days))
    }
  };
}
export function median(arr) { const a = arr.filter(x => x !== null && x !== undefined && !isNaN(x)).sort((x, y) => x - y); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }

export function yearOf(sig) { const d = dayOf(sig.a.detectedAt || sig.enrolledAt); return d ? d.slice(0, 4) : ''; }
export function periodKey(sig, gran) {
  const d = dayOf(sig.a.detectedAt || sig.enrolledAt); if (!d) return '';
  if (gran === 'month') return d.slice(0, 7);
  if (gran === 'quarter') return d.slice(0, 4) + 'Q' + (Math.floor((+d.slice(5, 7) - 1) / 3) + 1);
  return d.slice(0, 4);
}
export const CELL_CLASS = { met: 'c-met', missed: 'c-missed', notdone: 'c-notdone', na: 'c-na', pending: 'c-notdone', historical: 'c-na', invalid: 'c-invalid' };
export function isFuture(d) { const x = parseUtc(d); return x && x > new Date(); }
