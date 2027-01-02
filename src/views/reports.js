// Reports (Word / PDF / print), in the style of the Health Facility Assessment app: pick a template, set filters,
// preview, then Print, Export PDF or Export Word; "booklet" combines the main templates.
import { h, mount, select, input, toast, download, fmtDate, fmtDateTime, emptyState, checkbox } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { S, isOpen, isOverdue, ouName, ouAncestor, ouLabel, loadSignal, stageClock, loadSignals } from '../store.js';
import { OPTION_CODES } from '../ids.js';
import { cfg, hazardGroupOf } from '../config.js';
import { perfData, scoped, groupPerf, peopleStats, metricValues } from './performance.js';
import { compute717, kpis, ERAS, eraLabel, categoryLabel, themeOf, periodKey, daysBetween, dayOf } from '../s717.js';
import { text717 } from './tab717.js';
import { vbars, hbars, lines, mapSvg, loadGeo, svgToPng, COLORS, PALETTE } from '../charts.js';
import { buildDocx } from '../report/docx.js';
import { blocksToPdf } from '../report/pdf.js';
import { aiAvailable, aiCfg, aiChat, hostedProvider } from '../ai.js';
import { aiMayUse, reportFacts } from '../report-ai.js';

export const TEMPLATES = ['executive', 'operational', 'synthesis', 'performance', 'ear', 'signal', 'qira'];
const R = { tpl: 'executive', region: '', hazardGroup: '', hazard: '', verification: 'all', status: 'all', from: '', to: '', sig: '', ev: '', selected: null, aiNotes: {} };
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
const fill717 = (st) => ({ pending: 'notdone', missing: 'notdone', overdue: 'missed', notApplicable: 'na', na: 'notdone' })[st] || st;
const cellK = (st, txt) => ({ text: txt, fill: FILL[st] || '', color: FILLTXT[st] || '', align: 'center' });

// ---------- Template builders (return report model) ----------
async function executive(D, f) {
  const sc = scoped(D, f); const K = kpis(sc.rows, sc.bes, sc.cas); const open = sc.sigs.filter(isOpen); const hi = open.filter(s => ['HIGH', 'VERY_HIGH'].includes(s.a.risk));
  const geo = await loadGeo().catch(() => new Map());
  const byReg = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 2)); const byHaz = groupPerf(sc.rows, sc.sigs, s => s.a.hazard);
  const bott = sc.bes.filter(b => (b.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'); const freq = new Map(); for (const b of bott) freq.set(b.v.beCategory || '—', (freq.get(b.v.beCategory || '—') || 0) + 1);
  const topB = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const caOver = sc.cas.filter(c => c.v.caStatus !== 'COMPLETED' && c.v.caEnd && daysBetween(c.v.caEnd, dayOf(new Date())) > 0);
  const incomplete = sc.rows.filter(r => isOpen(r.sig) && r.k.incompleteEras.length && r.k.notification && daysBetween(r.k.notification, dayOf(new Date())) > 7);
  const msgs = [
    t('msgReceived', { n: sc.sigs.length, v: sc.sigs.filter(s => s.a.verifiedAt).length, o: open.length }),
    K.full.n ? t('msgFull', { p: K.full.pct, m: K.full.met, n: K.full.n }) : t('msgNoFull'),
    K.detection.n ? t('msgIntervals', { d: K.detection.pct ?? '—', no: K.notification.pct ?? '—', r: K.response.pct ?? '—' }) : null,
    byHaz.length ? t('msgTopHazards', { list: byHaz.slice(0, 3).map(g => `${optLabel('hazard', g.key)} (${g.n})`).join(', ') }) : null,
    K.response.late || K.response.overdue ? t('responseSplit', { late: K.response.late, open: K.response.overdue }) : null,
    hi.length ? t('msgHighRisk', { n: hi.length }) : t('msgNoHighRisk'),
    topB.length ? t('msgTopBottleneck', { b: categoryLabel(topB[0][0], 'BOTTLENECK') || t('uncategorised'), n: topB[0][1] }) : null,
    sc.cas.length ? t('msgCorrective', { p: K.corrective.pct ?? 0, o: caOver.length }) : null
  ].filter(Boolean);
  const recs = [];
  if (K.detection.n && K.detection.pct < 80) recs.push(t('recDetection'));
  if (K.notification.n && K.notification.pct < 80) recs.push(t('recNotification'));
  if (K.response.n && K.response.pct < 80) recs.push(t('recResponse'));
  if (incomplete.length) recs.push(t('recIncompleteEras', { n: incomplete.length }));
  if (caOver.length) recs.push(t('recCorrectiveOverdue', { n: caOver.length }));
  if (topB.length) recs.push(t('recBottleneck', { b: categoryLabel(topB[0][0], 'BOTTLENECK') || t('uncategorised') }));
  if (K.review.n && K.review.pct < 50) recs.push(t('recReview'));
  const counts = new Map(byReg.map(g => [g.key, g.n]));
  return { title: `${country()} — ${t('tpl_executive')}`, blocks: [
    banner('executive', `${country()} — ${t('execTitle')}`, f),
    { type: 'h1', text: t('keyMessages') }, { type: 'bullets', items: msgs },
    R.aiNotes.executive ? { type: 'note', text: '✨ ' + t('aiDraftLabel') + '\n' + R.aiNotes.executive } : null,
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
  const ct = (st, d) => st === 'achieved' ? '✓' : st === 'na' ? 'N/A' : st === 'notdone' ? t('notDone') : st === 'invalid' ? '⚠ ' + d : d === null || d === undefined ? '—' : String(d);
  return { type: 'table', head: [t('incident'), t('detect7'), t('notify1'), ...ERAS.map(e => 'ERA' + e.n), t('respond7')], widths: [0.22, ...Array(10).fill(0.078)], zebra: false,
    rows: rows.map(r => [{ text: `${r.sig.a.key}\n${optLabel('hazard', r.sig.a.hazard)}`, size: 8 }, cellK(r.k.detection_.status === 'na' ? 'notdone' : r.k.detection_.status, ct(r.k.detection_.status === 'na' ? 'notdone' : r.k.detection_.status, r.k.detection_.days)), cellK(r.k.notification_.status === 'na' ? 'notdone' : r.k.notification_.status, ct(r.k.notification_.status === 'na' ? 'notdone' : r.k.notification_.status, r.k.notification_.days)),
      ...r.k.eras.map(e => cellK(e.cell, ct(e.cell, e.days))), cellK(fill717(r.k.response_.status), r.k.response_.days ?? text717(r.k.response_.status))]) };
}

async function synthesis(D, f) {
  const sc0 = scoped(D, f); const rows = R.selected ? sc0.rows.filter(r => R.selected.has(r.sig.id)) : sc0.rows; const ids = new Set(rows.map(r => r.sig.id));
  const bes = D.bes.filter(b => ids.has(b.trackedEntity)), cas = D.cas.filter(c => ids.has(c.trackedEntity)); const K = kpis(rows, bes, cas);
  const periods = [...new Set(rows.map(r => periodKey(r.sig, 'year')).filter(Boolean))].sort();
  const byP = periods.map(p => ({ p, k: kpis(rows.filter(r => periodKey(r.sig, 'year') === p), [], cas.filter(c => { const s = sigById(c.trackedEntity); return s && periodKey(s, 'year') === p; })) }));
  const bott = bes.filter(b => (b.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'), en = bes.filter(b => b.v.beKind === 'ENABLER');
  const freq = (list, kind) => { const m = new Map(); for (const b of list) { const k = b.v.beCategory || '—'; if (!m.has(k)) m.set(k, { n: 0, iv: {} }); const x = m.get(k); x.n++; x.iv[b.v.beInterval] = (x.iv[b.v.beInterval] || 0) + 1; } return [...m.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, x]) => [categoryLabel(k, kind) || t('uncategorised'), themeOf(k), x.n, ...OPTION_CODES.interval717.map(iv => x.iv[iv] || 0)]); };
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
    { type: 'h1', text: t('conclusions') }, R.aiNotes.synthesis ? { type: 'note', text: '✨ ' + t('aiDraftLabel') + '\n' + R.aiNotes.synthesis } : { type: 'p', text: t('conclusionsPlaceholder'), muted: true }] };
}

async function performance(D, f) {
  const sc = scoped(D, f); const geo = await loadGeo().catch(() => new Map());
  const byHaz = groupPerf(sc.rows, sc.sigs, s => s.a.hazard), byReg = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 2)), byDist = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, 3)), bySrc = groupPerf(sc.rows, sc.sigs, s => s.a.source);
  const ppl = peopleStats(sc);
  const ptab = (groups, lab, title) => ({ type: 'table', head: [title, t('kpiReceived'), t('eventsN'), t('cases'), t('deaths'), t('medDetDays'), t('detection7'), t('notification1'), t('response7'), t('allTargets')], widths: [0.22, 0.08, 0.07, 0.07, 0.07, 0.09, 0.1, 0.1, 0.1, 0.1],
    rows: groups.map(g => [lab(g.key), g.n, g.events, g.cases, g.deaths, g.K.median.detection ?? '—', ...['detection', 'notification', 'response', 'full'].map(k => g.K[k].n ? { text: `${g.K[k].pct}%`, fill: g.K[k].pct >= 80 ? 'C8E6C9' : g.K[k].pct >= 50 ? 'FFF3E0' : 'FFCDD2', align: 'center' } : '—')]) });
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
  if (!R.sig) return { title: t('tpl_ear'), blocks: [{ type: 'p', text: t('pickSignal') }] };
  const s = await oneSignal(R.sig); const rec = ((s.events || []).filter(e => e.stage === 's717').slice(-1)[0] || { v: {} }).v; const k = compute717(s, rec);
  const bes = (s.events || []).filter(e => e.stage === 'bottleneck'), cas = (s.events || []).filter(e => e.stage === 'corrective');
  return { title: `${s.a.key} — ${t('tpl_ear')}`, blocks: [
    banner('ear', `${t('earTitle')}: ${s.a.title || optLabel('hazard', s.a.hazard)}`, { verification: 'all', status: 'all' }),
    { type: 'table', rows: [[{ text: t('key'), bold: true }, s.a.key, { text: t('hazard'), bold: true }, optLabel('hazard', s.a.hazard)], [{ text: t('location'), bold: true }, ouLabel(s.orgUnit), { text: t('risk'), bold: true }, optLabel('risk', s.a.risk) || '—'], [{ text: t('cases'), bold: true }, `${s.a.cases || 0} (${t('casesConfirmed')}: ${rec.casesConfirmed || '—'})`, { text: t('deaths'), bold: true }, s.a.deaths || '0'], [{ text: t('status'), bold: true }, optLabel('stage', s.a.stage), { text: t('reviewDate'), bold: true }, fmtDate(rec.reviewDate) || '—']], widths: [0.16, 0.34, 0.16, 0.34] },
    { type: 'h1', text: t('results717') },
    { type: 'table', head: [t('interval'), t('target'), t('actual'), t('result')], rows: [[t('emergence') + ' → ' + t('detected'), '≤ 7 d', k.detection_.days ?? '—', cellK(k.detection_.status, text717(k.detection_.status))], [t('detected') + ' → ' + t('notified'), '≤ 1 d', k.notification_.days ?? '—', cellK(fill717(k.notification_.status), text717(k.notification_.status))], [t('notified') + ' → ' + t('responseDone'), '≤ 7 d', k.response_.days ?? '—', cellK(fill717(k.response_.status), text717(k.response_.status))], [{ text: t('full717'), bold: true }, '7-1-7', '', cellK(fill717(k.full), text717(k.full))]] },
    { type: 'h1', text: t('milestones') },
    { type: 'table', head: [t('milestone'), t('date'), t('narrative')], widths: [0.2, 0.15, 0.65], rows: [[t('emergence'), fmtDate(k.emergence), rec.msEmergenceNarr || ''], [t('detected'), fmtDate(k.detection), rec.msDetectionNarr || ''], [t('notified'), fmtDate(k.notification), [rec.msNotificationNarr || '', [rec.notifDistrict && `${t('district')}: ${rec.notifDistrict}`, rec.notifRegion && `${t('region')}: ${rec.notifRegion}`, rec.notifNational && `${t('national')}: ${rec.notifNational}`].filter(Boolean).join(' · ')].filter(Boolean).join('\n')], [t('responseDone'), fmtDate(k.completion), rec.msResponseNarr || '']] },
    { type: 'h1', text: t('eraTitle') },
    { type: 'table', head: ['#', t('action'), t('status'), t('date'), t('daysFromNotif')], widths: [0.06, 0.52, 0.14, 0.14, 0.14], rows: k.eras.map(e => [String(e.n), eraLabel(e.n) + (e.state === 'NA' && e.reason ? `\n${t('naRationale')}: ${e.reason}` : ''), t('era_' + e.state), e.state === 'ACHIEVED' ? fmtDate(e.date) : '', cellK(e.cell, e.state === 'NA' ? 'N/A' : e.state === 'ACHIEVED' ? e.days ?? '✓' : t('notDone'))]) },
    { type: 'h1', text: t('bottlenecks') + ' / ' + t('enablers') },
    bes.length ? { type: 'table', head: [t('type'), t('interval'), t('description'), t('category'), 'JEE', '★'], widths: [0.12, 0.13, 0.35, 0.28, 0.06, 0.06], rows: bes.map(b => [optLabel('beKind', b.v.beKind), optLabel('interval717', b.v.beInterval), b.v.beDescription, categoryLabel(b.v.beCategory, b.v.beKind), b.v.beJee || '', b.v.beTop === 'true' ? '★' : '']) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('correctiveActions') },
    cas.length ? { type: 'table', head: [t('correctiveAction'), t('caTerm'), t('responsible'), t('targetEnd') + ' / ' + t('timeframe'), t('status')], widths: [0.38, 0.12, 0.2, 0.15, 0.15], rows: cas.map(c => [c.v.caDescription, optLabel('caTerm', c.v.caTerm), [c.v.caPerson, c.v.caInstitution].filter(Boolean).join(' – '), c.v.caTerm === 'LONG_TERM' ? c.v.caTimeframe : fmtDate(c.v.caEnd), optLabel('caStatus', c.v.caStatus)]) } : { type: 'p', text: '—', muted: true },
    { type: 'h1', text: t('discussion') }, { type: 'bullets', items: [t('disc1'), t('disc2'), t('disc3'), t('disc4')] }] };
}

async function signalReport(D, f) {
  if (!R.sig) return { title: t('tpl_signal'), blocks: [{ type: 'p', text: t('pickSignal') }] };
  const s = await oneSignal(R.sig); const intake = ((s.events || []).find(e => e.stage === 'intake') || { v: {} }).v; const rec = ((s.events || []).filter(e => e.stage === 's717').slice(-1)[0] || { v: {} }).v; const k = compute717(s, rec);
  const logs = (s.events || []).filter(e => e.stage === 'log'); const risks = (s.events || []).filter(e => e.stage === 'risk'); const enr = (s.events || []).filter(e => e.stage === 'enrichment').slice(-1)[0];
  let enrSum = null; if (enr && enr.v.enrSummary) { try { const j = JSON.parse(enr.v.enrSummary); enrSum = j.summary || enr.v.enrSummary; } catch { enrSum = enr.v.enrSummary; } }
  return { title: `${s.a.key} — ${t('tpl_signal')}`, blocks: [
    banner('signal', `${s.a.key}: ${s.a.title || optLabel('hazard', s.a.hazard)}`, { verification: 'all', status: 'all' }),
    { type: 'table', widths: [0.18, 0.32, 0.18, 0.32], rows: [[{ text: t('hazard'), bold: true }, optLabel('hazard', s.a.hazard), { text: t('stage'), bold: true }, optLabel('stage', s.a.stage)], [{ text: t('location'), bold: true }, ouLabel(s.orgUnit), { text: t('risk'), bold: true }, optLabel('risk', s.a.risk) || '—'], [{ text: t('source'), bold: true }, optLabel('source', s.a.source), { text: t('owner'), bold: true }, s.a.owner || '—'], [{ text: t('onset'), bold: true }, fmtDate(s.a.onset), { text: t('detected'), bold: true }, fmtDateTime(s.a.detectedAt)], [{ text: t('cases'), bold: true }, s.a.cases || '0', { text: t('deaths'), bold: true }, s.a.deaths || '0'], [{ text: t('sectors'), bold: true }, (s.a.sectors || '').split(',').filter(Boolean).map(x => optLabel('sector', x)).join(', '), { text: t('full717'), bold: true }, text717(k.full)]] },
    { type: 'h1', text: t('originalReport') }, { type: 'p', text: intake.report || '—' },
    enrSum ? { type: 'h1', text: t('enrichment') } : null, enrSum ? { type: 'note', text: enrSum } : null,
    risks.length ? { type: 'h1', text: t('riskAssessment') } : null,
    risks.length ? { type: 'table', head: [t('date'), t('raTool'), t('risk'), t('confidence'), t('decision'), t('justification')], widths: [0.14, 0.12, 0.1, 0.1, 0.14, 0.4], rows: risks.map(r => [fmtDate(r.createdAt), optLabel('raTool', r.v.raTool), optLabel('risk', r.v.raDecided), optLabel('confidence', r.v.raConfidence), optLabel('decision', r.v.raDecision), r.v.raJustification || '']) } : null,
    { type: 'h1', text: t('eraTitle') }, { type: 'table', head: ['#', t('action'), t('status'), t('date')], widths: [0.06, 0.6, 0.17, 0.17], rows: k.eras.map(e => [String(e.n), eraLabel(e.n), t('era_' + e.state), e.state === 'ACHIEVED' ? fmtDate(e.date) : '']) },
    { type: 'h1', text: t('timeline') }, { type: 'table', head: [t('date'), t('action'), t('from') + ' → ' + t('to'), t('reason'), t('user')], widths: [0.17, 0.17, 0.2, 0.34, 0.12], rows: logs.map(l => [fmtDateTime(l.createdAt), l.v.logAction, l.v.logFrom !== l.v.logTo ? `${optLabel('stage', l.v.logFrom) || '∅'} → ${optLabel('stage', l.v.logTo)}` : '', l.v.logReason || '', l.v.logUser || '']) }] };
}

async function qiraReport(D, f) {
  if (!R.sig) return { title: t('tpl_qira'), blocks: [{ type: 'p', text: t('pickSignal') }] };
  const s = await oneSignal(R.sig); const risks = (s.events || []).filter(e => e.stage === 'risk'); const ev = risks.find(r => r.event === R.ev) || risks.slice(-1)[0];
  if (!ev) return { title: t('tpl_qira'), blocks: [{ type: 'p', text: t('noAssessment') }] };
  let ans = {}; try { ans = JSON.parse(ev.v.raAnswers || '{}'); } catch {}
  const q = cfg().risk.qira || {}; const L = getLang(); const ver = risks.indexOf(ev) + 1;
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

const BUILD = { executive, operational, synthesis, performance, ear, signal: signalReport, qira: qiraReport };

// ---------- HTML rendering ----------
export function renderModel(model) {
  const doc = h('div', { class: 'report-doc', dir: getLang() === 'ar' ? 'rtl' : 'ltr' });
  for (const b of model.blocks) {
    if (!b) continue;
    let el;
    switch (b.type) {
      case 'banner': el = h('div', { class: 'r-banner' }, h('div', { class: 'r-kicker' }, b.kicker), h('div', { class: 'r-title' }, b.title), h('div', { class: 'r-sub' }, b.subtitle)); break;
      case 'h1': el = h('h2', { class: 'r-h1' }, b.text); break;
      case 'h2': el = h('h3', { class: 'r-h2' }, b.text); break;
      case 'h3': el = h('h4', { class: 'r-h3' }, b.text); break;
      case 'p': el = h('p', { class: b.muted ? 'r-p muted' : 'r-p' }, b.text); break;
      case 'note': el = h('div', { class: 'r-note' }, b.text); break;
      case 'bullets': el = h('ul', { class: 'r-ul' }, b.items.map(i => h('li', null, i))); break;
      case 'kpis': el = h('div', { class: 'r-kpis' }, b.items.map(k => h('div', { class: 'r-kpi' }, h('div', { class: 'r-kpi-v', style: k.color ? { color: '#' + String(k.color).replace('#', '') } : null }, String(k.value)), h('div', { class: 'r-kpi-l' }, k.label), k.sub ? h('div', { class: 'sub' }, k.sub) : null))); break;
      case 'table': el = h('div', { class: 'r-table-wrap' }, b.title ? h('div', { class: 'r-table-title' }, b.title) : null, h('table', { class: 'r-table' }, b.head ? h('thead', null, h('tr', null, b.head.map(c => h('th', null, typeof c === 'object' ? c.text : c)))) : null,
        h('tbody', null, b.rows.map(r => h('tr', null, r.map(c => { const o = c !== null && typeof c === 'object' ? c : { text: c }; return h('td', { style: { background: o.fill ? '#' + o.fill : '', color: o.color ? '#' + String(o.color).replace('#', '') : '', fontWeight: o.bold ? '700' : '', textAlign: o.align || '' } }, String(o.text ?? '')); })))))); break;
      case 'image': el = h('figure', { class: 'r-fig' }, b.svg ? b.svg : b.dataUrl ? h('img', { src: b.dataUrl, alt: b.caption || '' }) : null, b.caption ? h('figcaption', null, b.caption) : null); break;
      case 'pagebreak': el = h('div', { class: 'page-break' }); break;
    }
    if (el) doc.appendChild(el);
  }
  return doc;
}
async function toWord(model, filename) {
  const blocks = [];
  for (const b of model.blocks) { if (b && b.type === 'image' && b.svg) { const png = await svgToPng(b.svg); blocks.push({ ...b, dataUrl: png.dataUrl, w: png.w, h: png.h }); } else blocks.push(b); }
  const blob = buildDocx({ ...model, blocks }, { rtl: getLang() === 'ar', lang: getLang() });
  const a = h('a', { href: URL.createObjectURL(blob), download: filename }); document.body.appendChild(a); a.click(); a.remove();
}

// ---------- Page ----------
export async function renderReports(root, query = {}) {
  if (query.tpl && TEMPLATES.includes(query.tpl)) R.tpl = query.tpl;
  if (query.sig) R.sig = query.sig; if (query.ev) R.ev = query.ev;
  mount(root, h('p', { class: 'loading' }, t('loading')));
  let D; try { D = await perfData(); } catch (e) { return mount(root, emptyState(e.message)); }
  const preview = h('div', { class: 'report-preview' });
  const needsSig = ['ear', 'signal', 'qira'].includes(R.tpl);
  const regions = [...S.ous.values()].filter(o => o.level === 2).map(o => ({ value: o.id, label: o.displayName }));
  const sigOpts = S.signals.slice().sort((a, b) => String(b.enrolledAt).localeCompare(String(a.enrolledAt))).map(s => ({ value: s.id, label: `${s.a.key} – ${s.a.title || optLabel('hazard', s.a.hazard)}` }));
  const tplSel = select('tpl', TEMPLATES.map(k => ({ value: k, label: t('tpl_' + k) })), R.tpl, { empty: false });
  const ctrl = h('div', { class: 'filters card filter-grid' },
    h('label', null, t('template'), tplSel),
    needsSig ? h('label', { class: 'wide' }, t('signal'), select('sig', sigOpts, R.sig)) : null,
    !needsSig ? h('label', null, t('region'), select('region', regions, R.region)) : null,
    !needsSig ? h('label', null, t('hazardGroup'), select('hazardGroup', OPTION_CODES.hazardGroup.map(c => ({ value: c, label: optLabel('hazardGroup', c) })), R.hazardGroup)) : null,
    !needsSig ? h('label', null, t('verificationF'), select('verification', [{ value: 'all', label: t('all') }, { value: 'verified', label: t('verifiedOnly') }, { value: 'unverified', label: t('unverifiedOnly') }], R.verification, { empty: false })) : null,
    !needsSig ? h('label', null, t('statusF'), select('status', [{ value: 'all', label: t('all') }, { value: 'open', label: t('openOnly') }, { value: 'closed', label: t('closedOnly') }], R.status, { empty: false })) : null,
    !needsSig ? h('label', null, t('detectedFrom'), input('from', R.from, 'date')) : null, !needsSig ? h('label', null, t('detectedTo'), input('to', R.to, 'date')) : null);
  const busy = (btn, fn) => async () => { btn.disabled = true; btn.classList.add('busy'); try { await fn(); } catch (e) { console.error(e); toast(e.message, 'error'); } finally { btn.disabled = false; btn.classList.remove('busy'); } };
  let model = null;
  const fname = (ext) => `${t('tpl_' + R.tpl).replace(/[^\p{L}\p{N}]+/gu, '-')}-${new Date().toISOString().slice(0, 10)}.${ext}`;
  const bPrint = h('button', { class: 'btn' }, '🖨 ' + t('print')); bPrint.onclick = () => { document.body.classList.add('print-report'); window.print(); setTimeout(() => document.body.classList.remove('print-report'), 500); };
  const bPdf = h('button', { class: 'btn btn-danger-outline' }, '⬇ PDF'); bPdf.onclick = busy(bPdf, async () => { await blocksToPdf([...preview.querySelector('.report-doc').children], fname('pdf'), { title: model.title, landscape: false }); });
  const bWord = h('button', { class: 'btn btn-primary' }, '⬇ Word'); bWord.onclick = busy(bWord, async () => { await toWord(model, fname('docx')); });
  const bBooklet = h('button', { class: 'btn' }, '📚 ' + t('booklet'));
  bBooklet.onclick = busy(bBooklet, async () => {
    const parts = []; for (const k of ['executive', 'operational', 'synthesis', 'performance']) { const m = await BUILD[k](D, R); if (parts.length) parts.push({ type: 'pagebreak' }); parts.push(...m.blocks); }
    const book = { title: `${country()} — ${t('booklet')}`, blocks: parts }; model = book; mount(preview, renderModel(book)); toast(t('bookletReady'));
  });
  const bAi = h('button', { class: 'btn', title: t('aiDraftHelp') }, '✨ ' + t('aiDraft'));
  bAi.onclick = busy(bAi, async () => {
    if (!(await aiAvailable())) { toast(t('aiNotConfigured'), 'warn'); return; }
    const ai = aiCfg(); const shared = await BUILD[R.tpl](D, { ...R, aiNotes: {}, allow: aiMayUse(ai) }); // built again from the signals AI may use
    const facts = reportFacts(shared.blocks, S.signals, ai);
    const out = await aiChat([{ role: 'system', content: t('aiReportSystem') }, { role: 'user', content: `${t('aiReportAsk', { kind: t('tpl_' + R.tpl), lang: ({ en: 'English', fr: 'French', ar: 'Arabic' })[getLang()] })}\n\n${facts}` }], { maxTokens: 700 });
    R.aiNotes[R.tpl] = out.text.trim(); await draw();
  });
  const head = h('div', { class: 'page-head' }, h('h1', null, t('navReports')), h('div', { class: 'head-actions' }, bPrint, bPdf, bWord, bBooklet, (R.tpl === 'executive' || R.tpl === 'synthesis') ? bAi : null));
  const hosted = (R.tpl === 'executive' || R.tpl === 'synthesis') && hostedProvider() ? h('p', { class: 'notice' }, t('aiHosted', { p: hostedProvider() })) : null;
  // Synthesis: incident selection (B9)
  const selBox = h('div');
  async function draw() {
    mount(preview, h('p', { class: 'loading' }, t('loading')));
    try { model = await BUILD[R.tpl](D, R); mount(preview, renderModel(model)); } catch (e) { console.error(e); mount(preview, emptyState(e.message)); }
  }
  function drawSelection() {
    if (R.tpl !== 'synthesis') { mount(selBox); return; }
    const rows = scoped(D, R).rows; if (!R.selected) R.selected = new Set(rows.filter(r => r.k.complete || !isOpen(r.sig)).map(r => r.sig.id));
    const all = h('input', { type: 'checkbox', checked: rows.every(r => R.selected.has(r.sig.id)), onchange: (e) => { rows.forEach(r => e.target.checked ? R.selected.add(r.sig.id) : R.selected.delete(r.sig.id)); drawSelection(); draw(); } });
    mount(selBox, h('details', { class: 'card', open: true }, h('summary', null, `☑ ${t('selectIncidents')} — ${[...R.selected].filter(id => rows.some(r => r.sig.id === id)).length} / ${rows.length}`),
      h('div', { class: 'table-wrap', style: { maxHeight: '320px' } }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, h('th', null, all), ...[t('incident'), t('createdOn'), t('detect7'), t('notify1'), t('respond7'), t('dataComplete')].map(x => h('th', null, x)))),
        h('tbody', null, rows.map(r => h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: R.selected.has(r.sig.id), onchange: (e) => { e.target.checked ? R.selected.add(r.sig.id) : R.selected.delete(r.sig.id); draw(); } })),
          h('td', null, h('a', { href: '#/signal/' + r.sig.id }, r.sig.a.key), h('div', { class: 'sub' }, optLabel('hazard', r.sig.a.hazard))), h('td', null, fmtDate(r.sig.enrolledAt)), h('td', null, r.k.detection_.days ?? '—'), h('td', null, r.k.notification_.days ?? '—'), h('td', null, r.k.response_.days ?? t('notDone')), h('td', null, r.k.complete ? '✓' : '—'))))))));
  }
  for (const el of ctrl.querySelectorAll('select,input')) el.addEventListener('change', () => { R[el.name] = el.value; if (el.name === 'tpl') { location.hash = '#/reports?tpl=' + el.value + (R.sig ? '&sig=' + R.sig : ''); return; } if (el.name !== 'sig') R.selected = null; drawSelection(); draw(); });
  mount(root, head, hosted, ctrl, selBox, preview);
  drawSelection(); await draw();
}
