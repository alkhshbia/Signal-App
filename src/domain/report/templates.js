/**
 * Full report template builders (executive, operational, synthesis, performance,
 * EAR, signal summary, QIRA) for Signal Management.
 * Returns report models consumed by ReportPreview + PDF/Word exporters.
 */
import i18n from '@dhis2/d2-i18n'
import { isRtl } from 'dhis2-i18n-kit'
import { buildDocx } from 'dhis2-report'
import {
    COLORS,
    PALETTE,
    vbars,
    hbars,
    lines,
    mapSvg,
    loadGeo,
    svgToPng,
} from '../charts.js'
import { cfg, effectiveQira } from '../config.js'
import { blocksToPdf } from '../exportGuard.js'
import { OPTION_CODES } from '../ids.js'
import { currentLanguage } from '../language.js'
import { optLabel } from '../options.js'
import {
    groupPerf,
    peopleStats,
    metricValues,
    overdueCorrectives,
    scoped,
} from '../perf.js'
import {
    compute717,
    kpis,
    ERAS,
    eraLabel,
    categoryLabel,
    themeOf,
    periodKey,
    daysBetween,
    dayOf,
} from '../s717.js'
import {
    S,
    isOpen,
    isOverdue,
    ouName,
    ouAncestor,
    ouLabel,
    loadSignal,
    stageClock,
} from '../store.js'
import { fmtDate, fmtDateTime } from '../time.js'

const t = (key, vars) => i18n.t(key, vars)

export const TEMPLATES = ['executive', 'operational', 'synthesis', 'performance', 'ear', 'signal', 'qira', 'bulletin'];
const R = { tpl: 'executive', region: '', hazardGroup: '', hazard: '', verification: 'all', status: 'all', from: '', to: '', sig: '', ev: '', selected: null, aiNotes: {} };
/** Prefer React-passed filter state; fall back to module R for callers without filter state. */
const fSig = (f) => (f && f.sig) || R.sig || ''
const fEv = (f) => (f && f.ev) || R.ev || ''
const fSelected = (f) => (f && f.selected !== undefined ? f.selected : R.selected)
const fAiNotes = (f) => (f && f.aiNotes) || R.aiNotes || {}
const FILL = { met: '2E7D32', missed: 'C62828', notdone: 'F9A825', na: 'CFD8DC', pending: 'F9A825', historical: 'CFD8DC', invalid: 'B39DDB' };
const FILLTXT = { met: 'FFFFFF', missed: 'FFFFFF', notdone: '3E2723', na: '37474F', pending: '3E2723', historical: '37474F', invalid: '311B92' };
const pct = (x) => x && x.pct !== null && x.pct !== undefined ? `${x.pct}% (${x.met}/${x.n})` : '—';
const country = () => (S.ous.get([...S.ous.values()].find(o => o.level === 1)?.id) || {}).displayName || cfg().countryCode || '';
const sigById = (id) => S.signals.find(s => s.id === id);

function filterText(f) {
  return [f.from && `${t('from')} ${f.from}`, f.to && `${t('to')} ${f.to}`, f.region && ouName(f.region), f.hazardGroup && optLabel('hazardGroup', f.hazardGroup), f.hazard && optLabel('hazard', f.hazard),
    f.verification !== 'all' && t(f.verification === 'verified' ? 'verifiedOnly' : 'unverifiedOnly'), f.status !== 'all' && t(f.status === 'open' ? 'openOnly' : 'closedOnly')].filter(Boolean).join(' · ') || t('allData');
}
const banner = (kind, title, f) => ({ type: 'banner', kicker: `${(cfg().reportOrg || 'SIGNAL MANAGEMENT').toUpperCase()} · ${country().toUpperCase()} · ${t('tpl_' + kind).toUpperCase()}`, title, subtitle: `${filterText(f)} · ${t('generated')} ${fmtDateTime(new Date())}` });
const cellK = (st, txt) => ({ text: txt, fill: FILL[st] || '', color: FILLTXT[st] || '', align: 'center' });

// ---------- Template builders (return report model) ----------
async function executive(D, f) {
  const sc = scoped(D, f); const K = kpis(sc.rows, sc.bes, sc.cas); const open = sc.sigs.filter(isOpen); const hi = open.filter(s => ['HIGH', 'VERY_HIGH'].includes(s.a.risk));
  const geo = await loadGeo().catch(() => new Map());
  const byReg = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 2)); const byHaz = groupPerf(sc.rows, sc.sigs, s => s.a.hazard);
  const bott = sc.bes.filter(b => (b.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'); const freq = new Map(); for (const b of bott) {freq.set(b.v.beCategory || '—', (freq.get(b.v.beCategory || '—') || 0) + 1);}
  const topB = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const caOver = overdueCorrectives(sc.cas);
  const incomplete = sc.rows.filter(r => isOpen(r.sig) && r.k.incompleteEras.length && r.k.notification && daysBetween(r.k.notification, dayOf(new Date())) > 7);
  const msgs = [
    t('msgReceived', { n: sc.sigs.length, v: sc.sigs.filter(s => s.a.verifiedAt).length, o: open.length }),
    K.full.n ? t('msgFull', { p: K.full.pct, m: K.full.met, n: K.full.n }) : t('msgNoFull'),
    K.detection.n ? t('msgIntervals', { d: K.detection.pct ?? '—', no: K.notification.pct ?? '—', r: K.response.pct ?? '—' }) : null,
    byHaz.length ? t('msgTopHazards', { list: byHaz.slice(0, 3).map(g => `${optLabel('hazard', g.key)} (${g.n})`).join(', ') }) : null,
    hi.length ? t('msgHighRisk', { n: hi.length }) : t('msgNoHighRisk'),
    topB.length ? t('msgTopBottleneck', { b: categoryLabel(topB[0][0], 'BOTTLENECK') || t('uncategorised'), n: topB[0][1] }) : null,
    sc.cas.length ? t('msgCorrective', { p: K.corrective.pct ?? 0, o: caOver.length }) : null
  ].filter(Boolean);
  const recs = [];
  if (K.detection.n && K.detection.pct < 80) {recs.push(t('recDetection'));}
  if (K.notification.n && K.notification.pct < 80) {recs.push(t('recNotification'));}
  if (K.response.n && K.response.pct < 80) {recs.push(t('recResponse'));}
  if (incomplete.length) {recs.push(t('recIncompleteEras', { n: incomplete.length }));}
  if (caOver.length) {recs.push(t('recCorrectiveOverdue', { n: caOver.length }));}
  if (topB.length) {recs.push(t('recBottleneck', { b: categoryLabel(topB[0][0], 'BOTTLENECK') || t('uncategorised') }));}
  if (K.review.n && K.review.pct < 50) {recs.push(t('recReview'));}
  const counts = new Map(byReg.map(g => [g.key, g.n]));
  return { title: `${country()} — ${t('tpl_executive')}`, blocks: [
    banner('executive', `${country()} — ${t('execTitle')}`, f),
    { type: 'h1', text: t('keyMessages') }, { type: 'bullets', items: msgs },
    fAiNotes(f).executive ? { type: 'note', text: '✨ ' + t('aiDraftLabel') + '\n' + fAiNotes(f).executive } : null,
    { type: 'kpis', items: [{ label: t('kpiReceived'), value: sc.sigs.length }, { label: t('eventsN'), value: sc.rows.length }, { label: t('kpiOpen'), value: open.length }, { label: t('highRiskOpen'), value: hi.length, color: hi.length ? 'C62828' : '' }, { label: t('full717'), value: K.full.pct === null ? '—' : K.full.pct + '%', sub: `${K.full.met}/${K.full.n}` }, { label: t('kpiOverdue'), value: sc.sigs.filter(isOverdue).length }] },
    { type: 'h1', text: t('perf717') },
    { type: 'image', svg: vbars([{ label: t('detection7'), value: K.detection.pct, color: COLORS.detection, sub: `${K.detection.met}/${K.detection.n}` }, { label: t('notification1'), value: K.notification.pct, color: COLORS.notification, sub: `${K.notification.met}/${K.notification.n}` }, { label: t('response7'), value: K.response.pct, color: COLORS.response, sub: `${K.response.met}/${K.response.n}` }, { label: t('allTargets'), value: K.full.pct, color: COLORS.full, sub: `${K.full.met}/${K.full.n}` }], { pct: true }), caption: t('cap717') },
    { type: 'table', head: [t('interval'), t('target'), t('eventsMeeting'), t('medianDays')], widths: [0.4, 0.15, 0.25, 0.2], rows: [[t('emergence') + ' → ' + t('detected'), '≤ 7 d', pct(K.detection), K.median.detection ?? '—'], [t('detected') + ' → ' + t('notified'), '≤ 1 d', pct(K.notification), K.median.notification ?? '—'], [t('notified') + ' → ' + t('responseDone'), '≤ 7 d', pct(K.response), K.median.response ?? '—'], [{ text: t('allTargets'), bold: true }, '7-1-7', pct(K.full), '']] },
    { type: 'h1', text: t('geoDistribution') },
    { type: 'image', svg: mapSvg(geo, { level: 2, values: counts, legendTitle: t('kpiReceived'), markers: hi.map(s => ({ ou: s.orgUnit, color: s.a.risk === 'VERY_HIGH' ? '#b71c1c' : '#e65100', r: 7, label: s.a.key })) }), caption: t('capMap') },
    { type: 'h1', text: t('hazardsTitle') },
    { type: 'image', svg: hbars(byHaz.slice(0, 10).map(g => ({ label: optLabel('hazard', g.key), value: g.n })), { labelW: 280 }), caption: t('capHazards') },
    { type: 'h1', text: t('bottlenecksAndCorrective') },
    topB.length ? { type: 'table', head: [t('category'), t('theme'), t('count')], widths: [0.6, 0.3, 0.1], rows: topB.map(([c, n]) => [categoryLabel(c, 'BOTTLENECK') || t('uncategorised'), themeOf(c), n]) } : { type: 'p', text: t('noBottlenecks'), muted: true },
    { type: 'table', head: OPTION_CODES.caStatus.map(s => optLabel('caStatus', s)), rows: [OPTION_CODES.caStatus.map(s => ({ text: String(sc.cas.filter(c => c.v.caStatus === s).length), align: 'center' }))] },
    { type: 'h1', text: t('priorityEvents') },
    hi.length ? { type: 'table', head: [t('key'), t('hazard'), t('location'), t('risk'), t('stage'), t('owner')], widths: [0.2, 0.25, 0.2, 0.1, 0.13, 0.12], rows: hi.map(s => [s.a.key, optLabel('hazard', s.a.hazard), ouName(s.orgUnit), optLabel('risk', s.a.risk), optLabel('stage', s.a.stage), s.a.owner || '']) } : { type: 'p', text: t('msgNoHighRisk'), muted: true },
    { type: 'h1', text: t('recommendations') }, recs.length ? { type: 'bullets', items: recs } : { type: 'p', text: t('noRecs'), muted: true },
    { type: 'note', text: t('methodNote') }] };
}

async function operational(D, f) {
  const sc = scoped(D, f); const open = sc.sigs.filter(isOpen); const over = open.filter(isOverdue); const geo = await loadGeo().catch(() => new Map());
  const incomplete = sc.rows.filter(r => isOpen(r.sig) && r.k.incompleteEras.length && r.k.notification);
  const reviews = open.filter(s => s.a.stage === 'MONITORING' && s.a.nextReview).sort((a, b) => a.a.nextReview.localeCompare(b.a.nextReview));
  const since = f.from || dayOf(new Date(Date.now() - 7 * 864e5)); const recent = sc.sigs.filter(s => (dayOf(s.enrolledAt) || '') >= since);
  const st = (s) => { const c = stageClock(s); return c.status === 'overdue' ? { text: t('overdue'), fill: 'FFCDD2' } : c.status === 'warn' ? { text: t('atRisk'), fill: 'FFF3E0' } : c.status === 'ok' ? { text: t('onTrack'), fill: 'E8F5E9' } : '—'; };
  const counts = new Map(); for (const s of open) { const r = ouAncestor(s.orgUnit, 2); counts.set(r, (counts.get(r) || 0) + 1); }
  return { title: `${country()} — ${t('tpl_operational')}`, blocks: [
    banner('operational', `${t('opsTitle')} — ${fmtDate(new Date())}`, f),
    { type: 'kpis', items: [{ label: t('newSince', { d: fmtDate(since) }), value: recent.length }, { label: t('kpiOpen'), value: open.length }, { label: t('kpiOverdue'), value: over.length, color: over.length ? 'C62828' : '' }, { label: t('incompleteEras'), value: incomplete.length }, { label: t('upcomingReviews'), value: reviews.length }] },
    { type: 'h1', text: t('byStage') },
    { type: 'image', svg: vbars(['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'].map((c, i) => ({ label: optLabel('stage', c), value: open.filter(s => (s.a.stage || 'RAW') === c).length, color: PALETTE[i] })), { height: 210 }) },
    { type: 'h1', text: t('openSignals') },
    open.length ? { type: 'table', head: [t('key'), t('hazard'), t('location'), t('stage'), t('risk'), t('owner'), t('daysOpen'), t('sla')], widths: [0.17, 0.2, 0.17, 0.12, 0.08, 0.1, 0.07, 0.09], rows: open.map(s => [s.a.key, optLabel('hazard', s.a.hazard), ouName(s.orgUnit), optLabel('stage', s.a.stage), optLabel('risk', s.a.risk) || '—', s.a.owner || '—', daysBetween(s.enrolledAt, new Date()), st(s)]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('openSignalsMap') }, { type: 'image', svg: mapSvg(geo, { level: 2, values: counts, legendTitle: t('kpiOpen'), markers: open.map(s => ({ ou: s.orgUnit, color: ({ VERY_HIGH: '#b71c1c', HIGH: '#e65100', MODERATE: '#f9a825', LOW: '#2e7d32' })[s.a.risk] || '#546e7a', r: 6 })) }) },
    { type: 'h1', text: t('incompleteEras') }, { type: 'p', text: t('incompleteErasHelp'), muted: true },
    incomplete.length ? { type: 'table', head: [t('key'), t('notified'), t('daysSinceNotif'), t('missingEras'), t('owner')], widths: [0.2, 0.15, 0.15, 0.35, 0.15], rows: incomplete.map(r => { const d = daysBetween(r.k.notification, new Date()); return [r.sig.a.key, fmtDate(r.k.notification), { text: String(d), fill: d > 7 ? 'FFCDD2' : '' }, r.k.incompleteEras.map(n => 'ERA' + n + ' ' + eraLabel(n, true)).join('; '), r.sig.a.owner || '—']; }) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('upcomingReviews') },
    reviews.length ? { type: 'table', head: [t('key'), t('hazard'), t('nextReview'), t('risk')], rows: reviews.map(s => [s.a.key, optLabel('hazard', s.a.hazard), fmtDate(s.a.nextReview), optLabel('risk', s.a.risk)]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('newSince', { d: fmtDate(since) }) },
    recent.length ? { type: 'table', head: [t('key'), t('title'), t('hazard'), t('location'), t('source'), t('stage')], widths: [0.16, 0.3, 0.18, 0.14, 0.11, 0.11], rows: recent.map(s => [s.a.key, s.a.title || '', optLabel('hazard', s.a.hazard), ouName(s.orgUnit), optLabel('source', s.a.source), optLabel('stage', s.a.stage)]) } : { type: 'p', text: '—', muted: true }] };
}

function gridTable(rows) {
  const ct = (st, d) => st === 'na' ? 'N/A' : st === 'notdone' ? t('notDone') : st === 'invalid' ? '⚠ ' + d : d === null || d === undefined ? '—' : String(d);
  return { type: 'table', head: [t('incident'), t('detect7'), t('notify1'), ...ERAS.map(e => 'ERA' + e.n), t('respond7')], widths: [0.22, ...Array(10).fill(0.078)], zebra: false,
    rows: rows.map(r => [{ text: `${r.sig.a.key}\n${optLabel('hazard', r.sig.a.hazard)}`, size: 8 }, cellK(r.k.detection_.status === 'na' ? 'notdone' : r.k.detection_.status, ct(r.k.detection_.status === 'na' ? 'notdone' : r.k.detection_.status, r.k.detection_.days)), cellK(r.k.notification_.status === 'na' ? 'notdone' : r.k.notification_.status, ct(r.k.notification_.status === 'na' ? 'notdone' : r.k.notification_.status, r.k.notification_.days)),
      ...r.k.eras.map(e => cellK(e.cell, ct(e.cell, e.days))), cellK(r.k.response_.status === 'pending' || r.k.response_.status === 'na' ? 'notdone' : r.k.response_.status, r.k.response_.days ?? t('notDone'))]) };
}

async function synthesis(D, f) {
  const sel = fSelected(f); const sc0 = scoped(D, f); const rows = sel ? sc0.rows.filter(r => sel.has(r.sig.id)) : sc0.rows; const ids = new Set(rows.map(r => r.sig.id));
  const bes = D.bes.filter(b => ids.has(b.trackedEntity)), cas = D.cas.filter(c => ids.has(c.trackedEntity)); const K = kpis(rows, bes, cas);
  const periods = [...new Set(rows.map(r => periodKey(r.sig, 'year')).filter(Boolean))].sort();
  const byP = periods.map(p => ({ p, k: kpis(rows.filter(r => periodKey(r.sig, 'year') === p), [], cas.filter(c => { const s = sigById(c.trackedEntity); return s && periodKey(s, 'year') === p; })) }));
  const bott = bes.filter(b => (b.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'), en = bes.filter(b => b.v.beKind === 'ENABLER');
  const freq = (list, kind) => { const m = new Map(); for (const b of list) { const k = b.v.beCategory || '—'; if (!m.has(k)) {m.set(k, { n: 0, iv: {} });} const x = m.get(k); x.n++; x.iv[b.v.beInterval] = (x.iv[b.v.beInterval] || 0) + 1; } return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, x]) => [categoryLabel(k, kind) || t('uncategorised'), themeOf(k), x.n, ...OPTION_CODES.interval717.map(iv => x.iv[iv] || 0)]); };
  const topPri = bott.filter(b => b.v.beTop === 'true');
  const lt = cas.filter(c => c.v.caTerm === 'LONG_TERM');
  return { title: `${country()} — ${t('tpl_synthesis')}`, blocks: [
    banner('synthesis', `${t('synthesisTitle')} — ${country()}`, f),
    { type: 'h1', text: t('introduction') }, { type: 'p', text: t('synthIntro', { n: rows.length, p: periods.join(', ') || '—' }) },
    { type: 'h1', text: t('eventsIncluded') },
    { type: 'table', head: [t('key'), t('hazard'), t('region'), t('emergence'), t('detected'), t('notified'), t('status')], widths: [0.18, 0.22, 0.14, 0.12, 0.12, 0.12, 0.1], rows: rows.map(r => [r.sig.a.key, optLabel('hazard', r.sig.a.hazard), ouName(ouAncestor(r.sig.orgUnit, 2)), fmtDate(r.k.emergence), fmtDate(r.k.detection), fmtDate(r.k.notification), isOpen(r.sig) ? t('open') : t('closed')]) },
    { type: 'h1', text: t('perfSummary') },
    { type: 'kpis', items: [{ label: t('detectionMet'), value: `${K.detection.met}/${K.detection.n}`, color: 'C0392B' }, { label: t('notificationMet'), value: `${K.notification.met}/${K.notification.n}`, color: 'E67E22' }, { label: t('responseMet'), value: `${K.response.met}/${K.response.n}`, color: '7B3FA0' }, { label: t('allTargetsMet'), value: `${K.full.met}/${K.full.n}`, color: '1F3A60' }] },
    { type: 'image', svg: vbars([{ label: t('kDetection'), value: K.detection.pct, color: COLORS.detection }, { label: t('kNotification'), value: K.notification.pct, color: COLORS.notification }, { label: t('kResponse'), value: K.response.pct, color: COLORS.response }, { label: t('allTargets'), value: K.full.pct, color: COLORS.full }], { pct: true }), caption: t('mediansLine', { d: K.median.detection ?? '—', n: K.median.notification ?? '—', r: K.median.response ?? '—' }) },
    periods.length > 1 ? { type: 'image', svg: lines([['detection', COLORS.detection, t('kDetection')], ['notification', COLORS.notification, t('kNotification')], ['response', COLORS.response, t('kResponse')], ['full', COLORS.full, t('allTargets')]].map(([k, c, n]) => ({ name: n, color: c, points: byP.map(x => ({ label: x.p, value: x.k[k].pct })) })), { pct: true, labels: periods }), caption: t('trends717') } : null,
    { type: 'h2', text: t('kpiTitle') },
    { type: 'table', head: ['KPI', t('indicator'), ...periods], widths: [0.07, 0.43, ...periods.map(() => 0.5 / Math.max(1, periods.length))], rows: [['1', t('kpi1'), ...byP.map(x => String(x.k.withData))], ['2', t('kpi2'), ...byP.map(x => pct(x.k.full))], ['2a', t('kpi2a'), ...byP.map(x => pct(x.k.detection))], ['2b', t('kpi2b'), ...byP.map(x => pct(x.k.notification))], ['2c', t('kpi2c'), ...byP.map(x => pct(x.k.response))], ['3', t('kpi3'), ...byP.map(x => pct(x.k.review))], ['4', t('kpi4'), ...byP.map(x => pct(x.k.corrective))]] },
    { type: 'h1', text: t('eventTable') }, gridTable(rows), { type: 'p', text: t('gridLegendTxt'), muted: true },
    { type: 'h1', text: t('bottlenecks') }, bott.length ? { type: 'table', head: [t('category'), t('theme'), t('count'), ...OPTION_CODES.interval717.map(iv => optLabel('interval717', iv))], widths: [0.42, 0.2, 0.08, 0.1, 0.1, 0.1], rows: freq(bott, 'BOTTLENECK') } : { type: 'p', text: t('noBottlenecks'), muted: true },
    { type: 'h1', text: t('enablers') }, en.length ? { type: 'table', head: [t('category'), t('theme'), t('count'), ...OPTION_CODES.interval717.map(iv => optLabel('interval717', iv))], widths: [0.42, 0.2, 0.08, 0.1, 0.1, 0.1], rows: freq(en, 'ENABLER') } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('topPriorityBottlenecks') },
    topPri.length ? { type: 'table', head: [t('key'), t('interval'), t('bottleneck'), t('correctiveAction'), t('responsible'), t('status')], widths: [0.15, 0.11, 0.27, 0.27, 0.1, 0.1], rows: topPri.flatMap(b => { const s = sigById(b.trackedEntity); const cs = cas.filter(c => c.v.caBottleneck === b.event); return (cs.length ? cs : [null]).map(c => [s ? s.a.key : '', optLabel('interval717', b.v.beInterval), b.v.beDescription, c ? c.v.caDescription : '—', c ? c.v.caPerson : '', c ? optLabel('caStatus', c.v.caStatus) : '']); }) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('longTermForPlanning') },
    lt.length ? { type: 'table', head: [t('key'), t('correctiveAction'), t('responsibleInstitution'), t('opportunities'), t('timeframe')], widths: [0.14, 0.3, 0.16, 0.28, 0.12], rows: lt.map(c => [(sigById(c.trackedEntity) || { a: {} }).a.key, c.v.caDescription, c.v.caInstitution, c.v.caOpportunities, c.v.caTimeframe]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('conclusions') }, fAiNotes(f).synthesis ? { type: 'note', text: '✨ ' + t('aiDraftLabel') + '\n' + fAiNotes(f).synthesis } : { type: 'p', text: t('conclusionsPlaceholder'), muted: true }] };
}

async function performance(D, f) {
  const sc = scoped(D, f); const geo = await loadGeo().catch(() => new Map());
  const byHaz = groupPerf(sc.rows, sc.sigs, s => s.a.hazard), byReg = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 2)), byDist = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 3)), bySrc = groupPerf(sc.rows, sc.sigs, s => s.a.source);
  const ppl = peopleStats(sc, D.logs);
  const ptab = (groups, lab, title) => ({ type: 'table', head: [title, t('kpiReceived'), t('eventsN'), t('cases'), t('deaths'), t('medDetDays'), t('detection7'), t('notification1'), t('response7'), t('allTargets')], widths: [0.22, 0.08, 0.07, 0.07, 0.07, 0.09, 0.1, 0.1, 0.1, 0.1],
    rows: groups.map(g => [lab(g.key), g.n, g.events, g.cases ?? "—", g.deaths ?? "—", g.K.median.detection ?? '—', ...['detection', 'notification', 'response', 'full'].map(k => g.K[k].n ? { text: `${g.K[k].pct}%`, fill: g.K[k].pct >= 80 ? 'C8E6C9' : g.K[k].pct >= 50 ? 'FFF3E0' : 'FFCDD2', align: 'center' } : '—')]) });
  const dur = (x) => x === null || x === undefined ? '—' : x >= 48 ? `${Math.round(x / 24)} d` : `${Math.round(x)} h`;
  return { title: `${country()} — ${t('tpl_performance')}`, blocks: [
    banner('performance', `${t('perfReportTitle')} — ${country()}`, f),
    { type: 'h1', text: t('perfByHazard') }, { type: 'image', svg: hbars(byHaz.slice(0, 12).map(g => ({ label: optLabel('hazard', g.key), value: g.n })), { labelW: 280 }) }, ptab(byHaz, k => optLabel('hazard', k), t('hazard')),
    { type: 'h1', text: t('perfByLocation') },
    { type: 'image', svg: mapSvg(geo, { level: 2, values: metricValues(byReg, 'full'), max: 100, hue: 'rag', fmt: v => Math.round(v) + '%', legendTitle: t('pctFull') }), caption: t('capMapFull') },
    { type: 'image', svg: mapSvg(geo, { level: 3, values: metricValues(byDist, 'signals'), legendTitle: t('kpiReceived'), labels: false }), caption: t('capMapDistrict') },
    ptab(byReg, k => ouName(k), t('region')), ptab(byDist, k => ouName(k), t('district')),
    { type: 'h1', text: t('perfByPeople') }, { type: 'p', text: t('peopleHelp'), muted: true },
    ppl.length ? { type: 'table', head: [t('user'), t('reported'), t('triaged'), t('medianTime'), t('verified'), t('medianTime'), t('assessed'), t('medianTime'), t('actionsN'), t('ownedOpen'), t('ownedOverdue')], rows: ppl.map(p => [p.user, p.created, p.triageN, dur(p.mTriage), p.verifyN, dur(p.mVerify), p.riskN, dur(p.mRisk), p.actions, p.ownedOpen, { text: String(p.ownedOverdue), fill: p.ownedOverdue ? 'FFCDD2' : '' }]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('perfBySource') }, ptab(bySrc, k => optLabel('source', k), t('source'))] };
}

async function oneSignal(id) { const s = await loadSignal(id); return s; }

async function ear(D, f) {
  const sigId = fSig(f)
  if (!sigId) {return { title: t('tpl_ear'), blocks: [{ type: 'p', text: t('pickSignal') }] };}
  const s = await oneSignal(sigId); const rec = ((s.events || []).filter(e => e.stage === 's717').slice(-1)[0] || { v: {} }).v; const k = compute717(s, rec);
  const bes = (s.events || []).filter(e => e.stage === 'bottleneck'), cas = (s.events || []).filter(e => e.stage === 'corrective');
  const mk = (st) => ({ met: '✓ ' + t('met'), missed: '✕ ' + t('missed'), pending: '… ' + t('notReached'), na: '—', historical: t('historical') })[st];
  return { title: `${s.a.key} — ${t('tpl_ear')}`, blocks: [
    banner('ear', `${t('earTitle')}: ${s.a.title || optLabel('hazard', s.a.hazard)}`, { verification: 'all', status: 'all' }),
    { type: 'table', rows: [[{ text: t('key'), bold: true }, s.a.key, { text: t('hazard'), bold: true }, optLabel('hazard', s.a.hazard)], [{ text: t('location'), bold: true }, ouLabel(s.orgUnit), { text: t('risk'), bold: true }, optLabel('risk', s.a.risk) || '—'], [{ text: t('cases'), bold: true }, `${s.a.cases || 0} (${t('casesConfirmed')}: ${rec.casesConfirmed || '—'})`, { text: t('deaths'), bold: true }, s.a.deaths || '0'], [{ text: t('status'), bold: true }, optLabel('stage', s.a.stage), { text: t('reviewDate'), bold: true }, fmtDate(rec.reviewDate) || '—']], widths: [0.16, 0.34, 0.16, 0.34] },
    { type: 'h1', text: t('results717') },
    { type: 'table', head: [t('interval'), t('target'), t('actual'), t('result')], rows: [[t('emergence') + ' → ' + t('detected'), '≤ 7 d', k.detection_.days ?? '—', cellK(k.detection_.status, mk(k.detection_.status))], [t('detected') + ' → ' + t('notified'), '≤ 1 d', k.notification_.days ?? '—', cellK(k.notification_.status, mk(k.notification_.status))], [t('notified') + ' → ' + t('responseDone'), '≤ 7 d', k.response_.days ?? '—', cellK(k.response_.status === 'pending' ? 'notdone' : k.response_.status, mk(k.response_.status))], [{ text: t('full717'), bold: true }, '7-1-7', '', cellK(k.full === 'pending' ? 'notdone' : k.full, mk(k.full))]] },
    { type: 'h1', text: t('milestones') },
    { type: 'table', head: [t('milestone'), t('date'), t('narrative')], widths: [0.2, 0.15, 0.65], rows: [[t('emergence'), fmtDate(k.emergence), rec.msEmergenceNarr || ''], [t('detected'), fmtDate(k.detection), rec.msDetectionNarr || ''], [t('notified'), fmtDate(k.notification), [rec.msNotificationNarr || '', [rec.notifDistrict && `${t('district')}: ${rec.notifDistrict}`, rec.notifRegion && `${t('region')}: ${rec.notifRegion}`, rec.notifNational && `${t('national')}: ${rec.notifNational}`].filter(Boolean).join(' · ')].filter(Boolean).join('\n')], [t('responseDone'), fmtDate(k.completion), rec.msResponseNarr || '']] },
    { type: 'h1', text: t('eraTitle') },
    { type: 'table', head: ['#', t('action'), t('status'), t('date'), t('daysFromNotif')], widths: [0.06, 0.52, 0.14, 0.14, 0.14], rows: k.eras.map(e => [String(e.n), eraLabel(e.n) + (e.status === 'NA' && e.reason ? `\n${t('naRationale')}: ${e.reason}` : ''), optLabel('eraStatus', e.status), fmtDate(e.date), cellK(e.cell, e.status === 'NA' ? 'N/A' : e.days ?? t('notDone'))]) },
    { type: 'h1', text: t('bottlenecks') + ' / ' + t('enablers') },
    bes.length ? { type: 'table', head: [t('type'), t('interval'), t('description'), t('category'), 'JEE', '★'], widths: [0.12, 0.13, 0.35, 0.28, 0.06, 0.06], rows: bes.map(b => [optLabel('beKind', b.v.beKind), optLabel('interval717', b.v.beInterval), b.v.beDescription, categoryLabel(b.v.beCategory, b.v.beKind), b.v.beJee || '', b.v.beTop === 'true' ? '★' : '']) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('correctiveActions') },
    cas.length ? { type: 'table', head: [t('correctiveAction'), t('caTerm'), t('responsible'), t('targetEnd') + ' / ' + t('timeframe'), t('status')], widths: [0.38, 0.12, 0.2, 0.15, 0.15], rows: cas.map(c => [c.v.caDescription, optLabel('caTerm', c.v.caTerm), [c.v.caPerson, c.v.caInstitution].filter(Boolean).join(' – '), c.v.caTerm === 'LONG_TERM' ? c.v.caTimeframe : fmtDate(c.v.caEnd), optLabel('caStatus', c.v.caStatus)]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('discussion') }, { type: 'bullets', items: [t('disc1'), t('disc2'), t('disc3'), t('disc4')] }] };
}

async function signalReport(D, f) {
  const sigId = fSig(f)
  if (!sigId) {return { title: t('tpl_signal'), blocks: [{ type: 'p', text: t('pickSignal') }] };}
  const s = await oneSignal(sigId); const intake = ((s.events || []).find(e => e.stage === 'intake') || { v: {} }).v; const rec = ((s.events || []).filter(e => e.stage === 's717').slice(-1)[0] || { v: {} }).v; const k = compute717(s, rec);
  const logs = (s.events || []).filter(e => e.stage === 'log'); const risks = (s.events || []).filter(e => e.stage === 'risk'); const enr = (s.events || []).filter(e => e.stage === 'enrichment').slice(-1)[0];
  let enrSum = null; if (enr && enr.v.enrSummary) { try { const j = JSON.parse(enr.v.enrSummary); enrSum = j.summary || enr.v.enrSummary; } catch { enrSum = enr.v.enrSummary; } }
  return { title: `${s.a.key} — ${t('tpl_signal')}`, blocks: [
    banner('signal', `${s.a.key}: ${s.a.title || optLabel('hazard', s.a.hazard)}`, { verification: 'all', status: 'all' }),
    { type: 'table', widths: [0.18, 0.32, 0.18, 0.32], rows: [[{ text: t('hazard'), bold: true }, optLabel('hazard', s.a.hazard), { text: t('stage'), bold: true }, optLabel('stage', s.a.stage)], [{ text: t('location'), bold: true }, ouLabel(s.orgUnit), { text: t('risk'), bold: true }, optLabel('risk', s.a.risk) || '—'], [{ text: t('source'), bold: true }, optLabel('source', s.a.source), { text: t('owner'), bold: true }, s.a.owner || '—'], [{ text: t('onset'), bold: true }, fmtDate(s.a.onset), { text: t('detected'), bold: true }, fmtDateTime(s.a.detectedAt)], [{ text: t('cases'), bold: true }, s.a.cases || '0', { text: t('deaths'), bold: true }, s.a.deaths || '0'], [{ text: t('sectors'), bold: true }, (s.a.sectors || '').split(',').filter(Boolean).map(x => optLabel('sector', x)).join(', '), { text: t('full717'), bold: true }, k.full]] },
    { type: 'h1', text: t('originalReport') }, { type: 'p', text: intake.report || '—' },
    enrSum ? { type: 'h1', text: t('enrichment') } : null, enrSum ? { type: 'note', text: enrSum } : null,
    risks.length ? { type: 'h1', text: t('riskAssessment') } : null,
    risks.length ? { type: 'table', head: [t('date'), t('raTool'), t('risk'), t('confidence'), t('decision'), t('justification')], widths: [0.14, 0.12, 0.1, 0.1, 0.14, 0.4], rows: risks.map(r => [fmtDate(r.createdAt), optLabel('raTool', r.v.raTool), optLabel('risk', r.v.raDecided), optLabel('confidence', r.v.raConfidence), optLabel('decision', r.v.raDecision), r.v.raJustification || '']) } : null,
    { type: 'h1', text: t('eraTitle') }, { type: 'table', head: ['#', t('action'), t('status'), t('date')], widths: [0.06, 0.6, 0.17, 0.17], rows: k.eras.map(e => [String(e.n), eraLabel(e.n), optLabel('eraStatus', e.status), fmtDate(e.date)]) },
    { type: 'h1', text: t('timeline') }, { type: 'table', head: [t('date'), t('action'), t('from') + ' → ' + t('to'), t('reason'), t('user')], widths: [0.17, 0.17, 0.2, 0.34, 0.12], rows: logs.map(l => [fmtDateTime(l.createdAt), l.v.logAction, l.v.logFrom !== l.v.logTo ? `${optLabel('stage', l.v.logFrom) || '∅'} → ${optLabel('stage', l.v.logTo)}` : '', l.v.logReason || '', l.v.logUser || '']) }] };
}

async function qiraReport(D, f) {
  const sigId = fSig(f)
  if (!sigId) {return { title: t('tpl_qira'), blocks: [{ type: 'p', text: t('pickSignal') }] };}
  const s = await oneSignal(sigId); const risks = (s.events || []).filter(e => e.stage === 'risk'); const ev = risks.find(r => r.event === fEv(f)) || risks.slice(-1)[0];
  if (!ev) {return { title: t('tpl_qira'), blocks: [{ type: 'p', text: t('noAssessment') }] };}
  let ans = {}; try { ans = JSON.parse(ev.v.raAnswers || '{}'); } catch {
    /* ignore */
  }
  const q = effectiveQira() || {}; const L = currentLanguage(); const ver = risks.indexOf(ev) + 1;
  const ansTxt = (v) => v === 'YES' || v === 'true' ? t('yes') : v === 'NO' || v === 'false' ? t('no') : v === 'UNKNOWN' ? t('unknown') : v === 'SKIPPED' ? t('skipped') : (v || '—');
  const qrows = (q.domains || []).flatMap(d => d.questions.map(x => [{ text: d[L] || d.en, size: 8 }, x[L] || x.en, { text: ansTxt((ans.answers || {})[x.code]), bold: true }, (ans.rationale || {})[x.code] || '']));
  const lvl = ev.v.raDecided || ev.v.raComputed; const fillR = { VERY_HIGH: 'B71C1C', HIGH: 'E65100', MODERATE: 'F9A825', LOW: '2E7D32' }[lvl];
  return { title: `${s.a.key} — QIRA`, blocks: [
    banner('qira', `${t('qiraTitle')}: ${s.a.title || optLabel('hazard', s.a.hazard)}`, { verification: 'all', status: 'all' }),
    { type: 'table', widths: [0.25, 0.25, 0.25, 0.25], rows: [[{ text: t('signalEvent'), bold: true }, `${s.a.key} – ${optLabel('hazard', s.a.hazard)}`, { text: t('area'), bold: true }, ouLabel(s.orgUnit)], [{ text: t('dateDone'), bold: true }, fmtDateTime(ev.createdAt), { text: t('version'), bold: true }, `${ver} / ${risks.length}`], [{ text: t('riskLevel'), bold: true }, { text: optLabel('risk', lvl), fill: fillR, color: 'FFFFFF', bold: true }, { text: t('confidence'), bold: true }, optLabel('confidence', ev.v.raConfidence)], [{ text: t('assessor'), bold: true }, (ev.createdBy || {}).username || '', { text: t('decision'), bold: true }, optLabel('decision', ev.v.raDecision) || '—']] },
    ev.v.raTool === 'QIRA' && q.draft ? { type: 'note', text: t('qiraNote') } : null,
    { type: 'h1', text: t('rationale') }, qrows.length ? { type: 'table', head: [t('domain'), t('question'), t('answer'), t('rationale')], widths: [0.16, 0.38, 0.1, 0.36], rows: qrows } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('proposedActions') }, { type: 'bullets', items: ((q.actions || {})[lvl] || []).map(a => typeof a === 'string' ? a : (a[L] || a.en)).concat(ev.v.raJustification ? [t('justification') + ': ' + ev.v.raJustification] : []) },
    ev.v.raIhr === 'true' ? { type: 'note', text: t('ihr') } : null] };
}

async function bulletin(D, f) {
  const sc = scoped(D, f)
  const {
    loadReportingSites,
    computeSiteKpis,
    weekStartOf,
  } = await import('../reportingSites.js')
  const pack = await import('../whoPack.js')
  const { loadPartners, PRIORITY_DISEASES } = await import('../ewarStore.js')
  const weekStart = weekStartOf()
  const epi = pack.isoWeekLabel(weekStart)
  const sites = await loadReportingSites().catch(() => ({ sites: [], weeks: [] }))
  const partners = await loadPartners().catch(() => [])
  const k = computeSiteKpis(sites, weekStart)
  const ytd = pack.ytdSiteRates(sites, weekStart)
  const perf = pack.alertPerformance(sc.sigs, weekStart)
  const sources = pack.sourceCounts(sc.sigs, weekStart)
  const formCounts = { INDICATOR: 0, MORTALITY: 0, EVENT: 0 }
  for (const w of sites.weeks || []) {
    if (w.weekStart === weekStart && formCounts[w.formType] != null) {
      formCounts[w.formType] += 1
    }
  }
  const byPlace = pack.completenessByPlace(sites, weekStart, 2)
  const byPartner = pack.partnerPerformance(partners, sites, weekStart)
  const alertPlace = pack.alertsByPlace(sc.sigs, weekStart, 2)
  const byDisease = pack.alertsByDisease(sc.sigs, weekStart)
  const morbidity = pack.proportionalMorbidity(sc.sigs, weekStart)
  const geo = await loadGeo().catch(() => new Map())
  const completeMap = new Map(byPlace.map((r) => [r.ou, r.completenessPct || 0]))
  const alertMap = new Map(alertPlace.map((r) => [r.ou, r.alerts]))
  const diseaseBlocks = []
  for (const d of PRIORITY_DISEASES) {
    const mine = sc.sigs.filter((s) => s.a?.hazard === d.hazard)
    const weekMine = mine.filter((s) => pack.inWeek(s, weekStart))
    const demo = pack.diseaseSexAge(mine, d.hazard)
    const caseVals = new Map()
    const alertVals = new Map()
    for (const s of weekMine) {
      const ou = ouAncestor(s.orgUnit, 2) || s.orgUnit
      caseVals.set(ou, (caseVals.get(ou) || 0) + (Number(s.a?.cases) || 1))
      if (pack.isAlert(s)) {
        alertVals.set(ou, (alertVals.get(ou) || 0) + 1)
      }
    }
    const verifiedN = weekMine.filter((s) => s.a?.verifiedAt).length
    diseaseBlocks.push(
      { type: 'h1', text: optLabel('hazard', d.hazard) },
      { type: 'p', text: `${t('Threshold') || 'Threshold'}: ${d.threshold}` },
      {
        type: 'bullets',
        items: [
          `${t('Signals')}: ${weekMine.length}; ${t('Alerts') || 'Alerts'}: ${weekMine.filter(pack.isAlert).length}; verified ${verifiedN}`,
          `Sex: male ${demo.male} · female ${demo.female}`,
          `Age: under 5 ${demo.under5} · 5 and over ${demo.fivePlus}`,
        ],
      },
      {
        type: 'image',
        svg: mapSvg(geo, {
          level: 2,
          values: caseVals,
          hue: 'blue',
          legendTitle: t('cases'),
          height: 280,
        }),
        caption: t('Case map') || 'Case map',
      },
      {
        type: 'image',
        svg: mapSvg(geo, {
          level: 2,
          values: alertVals,
          hue: 'red',
          legendTitle: t('Alerts') || 'Alerts',
          height: 280,
        }),
        caption: t('Alert map') || 'Alert map',
      }
    )
  }
  return {
    title: `${country()} — ${t('tpl_bulletin', { defaultValue: 'EWAR bulletin' })}`,
    blocks: [
      banner(
        'bulletin',
        t('tpl_bulletin', { defaultValue: 'EWAR weekly bulletin' }),
        f
      ),
      {
        type: 'p',
        text: `Epidemiological week ${epi.week}, ${epi.year} (${weekStart}). Printed ${fmtDateTime(new Date().toISOString())}.`,
      },
      { type: 'h1', text: 'Highlights' },
      {
        type: 'bullets',
        items: [
          `Coverage: ${k.enrolled} reporting sites (org units). Submitted ${k.submitted}.`,
          `Completeness this week ${k.completenessPct ?? '—'}% · timeliness ${k.timelinessPct ?? '—'}%.`,
          `Year to date completeness ${ytd.completenessPct ?? '—'}% · timeliness ${ytd.timelinessPct ?? '—'}% (${ytd.weeks} weeks).`,
          `Alerts raised ${perf.raised}; verified ${perf.verifiedPct ?? '—'}%; auto-discarded ${perf.autoDiscardedPct ?? '—'}%; in risk assessment ${perf.inRiskAssessmentPct ?? '—'}%; risk assessment completed ${perf.riskCompletedPct ?? '—'}%.`,
          `Sources — weekly indicator form: ${Math.max(sources.indicator, formCounts.INDICATOR)}; mortality form: ${Math.max(sources.mortality, formCounts.MORTALITY)}; event-based form: ${Math.max(sources.eventBased, formCounts.EVENT)}.`,
        ],
      },
      { type: 'h1', text: 'Completeness by organisation unit' },
      {
        type: 'image',
        svg: mapSvg(geo, {
          level: 2,
          values: completeMap,
          max: 100,
          hue: 'rag',
          fmt: (v) => `${Math.round(v)}%`,
          legendTitle: t('Completeness %') || 'Completeness %',
        }),
        caption: 'Completeness map by org unit',
      },
      byPlace.length
        ? {
            type: 'table',
            head: ['Org unit', 'Facilities', 'Completeness %', 'Timeliness %'],
            rows: byPlace.map((r) => [
              ouName(r.ou) || r.ou,
              r.facilities,
              r.completenessPct ?? '—',
              r.timelinessPct ?? '—',
            ]),
          }
        : { type: 'p', text: '—', muted: true },
      { type: 'h1', text: 'Performance by reporting partner' },
      {
        type: 'table',
        head: [
          'Partner',
          'Facilities',
          'Reported',
          'Zero',
          'Missing',
          'Completeness %',
          'Timeliness %',
        ],
        rows: byPartner.map((r) => [
          r.name,
          r.facilities,
          r.reported,
          r.zero,
          r.missing,
          r.completenessPct ?? '—',
          r.timelinessPct ?? '—',
        ]),
      },
      { type: 'h1', text: 'Alerts by place' },
      {
        type: 'image',
        svg: mapSvg(geo, {
          level: 2,
          values: alertMap,
          hue: 'red',
          legendTitle: t('Alerts') || 'Alerts',
        }),
        caption: 'Alert counts by org unit',
      },
      alertPlace.length
        ? {
            type: 'table',
            head: ['Org unit', 'Alerts', 'Verified %'],
            rows: alertPlace.map((r) => [
              ouName(r.ou) || r.ou,
              r.alerts,
              r.verifiedPct ?? '—',
            ]),
          }
        : { type: 'p', text: '—', muted: true },
      { type: 'h1', text: 'Alerts by disease' },
      {
        type: 'bullets',
        items: [
          ...byDisease.diseases.map(
            (r) => `${optLabel('hazard', r.hazard)} — ${r.n}`
          ),
          `Event-based total — ${byDisease.eventBasedTotal}`,
        ],
      },
      { type: 'h1', text: 'Risk assessment counts' },
      {
        type: 'bullets',
        items: [
          `Low ${perf.risk.LOW}`,
          `Moderate ${perf.risk.MODERATE}`,
          `High ${perf.risk.HIGH}`,
          `Very high ${perf.risk.VERY_HIGH}`,
        ],
      },
      { type: 'h1', text: 'Disease annex — proportional morbidity' },
      morbidity.length
        ? {
            type: 'table',
            head: ['Disease', 'Cases', '%'],
            rows: morbidity.map((r) => [
              optLabel('hazard', r.hazard),
              r.n,
              r.pct,
            ]),
          }
        : { type: 'p', text: '—', muted: true },
      { type: 'h1', text: 'Priority disease pages' },
      ...diseaseBlocks,
      {
        type: 'note',
        text: t('bulletinNote', {
          defaultValue:
            'Staff EWAR bulletin pack. Places are DHIS2 organisation units. Confirm figures before sharing.',
        }),
      },
    ],
  }
}

const BUILD = {
  executive,
  operational,
  synthesis,
  performance,
  ear,
  signal: signalReport,
  qira: qiraReport,
  bulletin,
}


export { BUILD, R }

export async function buildReport(tpl, D, state = R) {
    // Keep module R in sync for module readers, and always pass the
    // React filter state into builders (ear / signal / qira read f.sig).
    if (state && state !== R) {
        Object.assign(R, {
            tpl,
            region: state.region ?? '',
            hazardGroup: state.hazardGroup ?? '',
            hazard: state.hazard ?? '',
            verification: state.verification ?? 'all',
            status: state.status ?? 'all',
            from: state.from ?? '',
            to: state.to ?? '',
            sig: state.sig ?? '',
            ev: state.ev ?? '',
            selected:
                state.selected !== undefined ? state.selected : null,
            aiNotes: state.aiNotes || {},
        })
    } else {
        R.tpl = tpl
    }
    const fn = BUILD[tpl]
    if (!fn) {throw new Error(`Unknown template: ${tpl}`)}
    return fn(D, state || R)
}

export async function exportReportWord(model) {
    const blocks = []
    for (const b of model.blocks || []) {
        if (b && b.type === 'image' && b.svg) {
            const png = await svgToPng(b.svg)
            blocks.push({ ...b, dataUrl: png.dataUrl, w: png.w, h: png.h })
        } else {
            blocks.push(b)
        }
    }
    const lang = currentLanguage()
    return buildDocx({ ...model, blocks }, { rtl: isRtl(lang), lang })
}

export async function exportReportPdf(hostChildren, filename, title) {
    return blocksToPdf([...hostChildren], filename, { title, landscape: false })
}
