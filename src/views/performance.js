// Dashboards (RTSL BRD Annex B): overview, 7-1-7 performance & KPIs (B1), bottlenecks & enablers (B2), corrective actions (B3),
// operational / PHEOC view, performance by hazard / location / people, and the risk assessment register (B10).
import { h, mount, select, input, download, csvEscape, fmtDate, fmtDateTime, fmtDuration, badge, emptyState, toast } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { S, isOpen, isOverdue, ouName, ouAncestor, ouLabel, hoursBetween, loadSignals, stageClock } from '../store.js';
import { OPTION_CODES } from '../ids.js';
import { cfg, hazardGroupOf } from '../config.js';
import { section, stageBadge, slaBadge, riskBadge, barChart } from '../components.js';
import { compute717, kpis, loadStageEvents, clearStageCache, isEvent, median, periodKey, ERAS, eraLabel, categoryLabel, themeOf, taxonomy, daysBetween, dayOf, CELL_CLASS } from '../s717.js';
import { vbars, hbars, lines, sparkline, donut, mapSvg, loadGeo, COLORS, PALETTE } from '../charts.js';
import { intervalBadge, caStatusBadge, mark717, text717 } from './tab717.js';
import { originOf } from '../components.js';
import { elementToPdf } from '../report/pdf.js';

const TABS = ['overview', 'k717', 'bottlenecks', 'corrective', 'operational', 'hazard', 'location', 'people', 'risk'];
const TAB_LABEL = { overview: 'perfOverview', k717: 'perf717', bottlenecks: 'perfBottlenecks', corrective: 'perfCorrective', operational: 'perfOperational', hazard: 'perfHazard', location: 'perfLocation', people: 'perfPeople', risk: 'perfRisk' };
export const F = { tab: 'overview', region: '', hazardGroup: '', hazard: '', verification: 'all', status: 'all', from: '', to: '', gran: 'year', interval: '', caStatus: '', level: 2, metric: 'signals', method: '' };
let D = null; // loaded stage data

export async function perfData(force) {
  if (D && !force) return D;
  if (force) clearStageCache();
  const [rec, bes, cas, risks, logs] = await Promise.all([loadStageEvents('s717'), loadStageEvents('bottleneck'), loadStageEvents('corrective'), loadStageEvents('risk'), loadStageEvents('log')]);
  D = { recBySig: new Map(rec.map(e => [e.trackedEntity, e.v])), bes, cas, risks, logs };
  return D;
}

// Filtered signal list + 7-1-7 rows
export function scoped(d = D, f = F) {
  const sigs = S.signals.filter(s => (!f.allow || f.allow(s)) && (!f.region || ouAncestor(s.orgUnit, 2) === f.region) && (!f.hazardGroup || s.a.hazardGroup === f.hazardGroup) && (!f.hazard || s.a.hazard === f.hazard)
    && (!f.method || s.a.method === f.method)
    && (f.status === 'all' || (f.status === 'open' ? isOpen(s) : !isOpen(s)))
    && (f.verification === 'all' || (f.verification === 'verified' ? !!s.a.verifiedAt : !s.a.verifiedAt))
    && (!f.from || (dayOf(s.a.detectedAt || s.enrolledAt) || '') >= f.from) && (!f.to || (dayOf(s.a.detectedAt || s.enrolledAt) || '') <= f.to));
  const events = sigs.filter(s => isEvent(s, d.recBySig) || (f.verification === 'unverified' && s.a.historical !== 'true'));
  const rows = events.map(s => ({ sig: s, k: compute717(s, d.recBySig.get(s.id) || {}) }));
  const ids = new Set(sigs.map(s => s.id));
  const bes = d.bes.filter(b => ids.has(b.trackedEntity) && (!f.interval || b.v.beInterval === f.interval));
  const cas = d.cas.filter(c => ids.has(c.trackedEntity));
  return { sigs, rows, bes, cas, ids };
}
const sigById = (id) => S.signals.find(s => s.id === id);
const incident = (s) => s ? h('a', { href: '#/signal/' + s.id }, s.a.key, h('div', { class: 'sub' }, `${optLabel('hazard', s.a.hazard)} · ${ouName(ouAncestor(s.orgUnit, 2) || s.orgUnit)}`)) : '—';
const pctTxt = (x) => x.pct === null || x.pct === undefined ? '—' : `${x.pct}%`;
const csv = (name, rows) => download(`${name}-${new Date().toISOString().slice(0, 10)}.csv`, rows.map(r => r.map(csvEscape).join(',')).join('\n'));

export async function renderPerformance(root, sub) {
  if (sub && TABS.includes(sub)) F.tab = sub;
  mount(root, h('p', { class: 'loading' }, t('loading')));
  try { await perfData(); } catch (e) { return mount(root, emptyState(e.message)); }
  draw(root);
}

function filterBar(root, extra = []) {
  const regions = [...S.ous.values()].filter(o => o.level === 2).sort((a, b) => a.displayName.localeCompare(b.displayName)).map(o => ({ value: o.id, label: o.displayName }));
  const hazards = OPTION_CODES.hazard.filter(c => !F.hazardGroup || hazardGroupOf(c) === F.hazardGroup).map(c => ({ value: c, label: optLabel('hazard', c) }));
  const bar = h('div', { class: 'filters card filter-grid' },
    h('label', null, t('region'), select('region', regions, F.region)),
    h('label', null, t('hazardGroup'), select('hazardGroup', OPTION_CODES.hazardGroup.map(c => ({ value: c, label: optLabel('hazardGroup', c) })), F.hazardGroup)),
    h('label', null, t('hazard'), select('hazard', hazards, F.hazard)),
    h('label', null, t('verificationF'), select('verification', [{ value: 'all', label: t('all') }, { value: 'verified', label: t('verifiedOnly') }, { value: 'unverified', label: t('unverifiedOnly') }], F.verification, { empty: false })),
    h('label', null, t('statusF'), select('status', [{ value: 'all', label: t('all') }, { value: 'open', label: t('openOnly') }, { value: 'closed', label: t('closedOnly') }], F.status, { empty: false })),
    h('label', null, t('detectedFrom'), input('from', F.from, 'date')), h('label', null, t('detectedTo'), input('to', F.to, 'date')),
    ...extra,
    h('div', { class: 'filter-actions' }, h('button', { class: 'btn', onclick: async () => { await loadSignals(); await perfData(true); draw(root); toast(t('refreshed')); } }, '↻ ' + t('refresh')),
      h('button', { class: 'btn', onclick: () => { Object.assign(F, { region: '', hazardGroup: '', hazard: '', verification: 'all', status: 'all', from: '', to: '', interval: '', caStatus: '', method: '' }); draw(root); } }, t('reset'))));
  for (const el of bar.querySelectorAll('select,input')) el.addEventListener('change', () => { F[el.name] = el.type === 'number' ? +el.value : el.value; if (el.name === 'hazardGroup') F.hazard = ''; draw(root); });
  return bar;
}

function draw(root) {
  const page = h('div', { class: 'perf-page', id: 'perf-page' });
  const pdfBtn = h('button', { class: 'btn btn-danger-outline', onclick: async (e) => { e.target.disabled = true; try { await elementToPdf(page, `${t(TAB_LABEL[F.tab])}-${new Date().toISOString().slice(0, 10)}.pdf`, { title: t(TAB_LABEL[F.tab]) }); } catch (x) { toast(x.message, 'error'); } finally { e.target.disabled = false; } } }, '⬇ PDF');
  mount(root,
    h('div', { class: 'page-head' }, h('h1', null, t('navDashboard')), h('div', { class: 'head-actions' }, pdfBtn, h('a', { class: 'btn', href: '#/reports' }, '📄 ' + t('navReports')))),
    h('div', { class: 'tabs', role: 'tablist' }, TABS.map(k => h('button', { role: 'tab', 'aria-selected': F.tab === k, class: F.tab === k ? 'on' : '', onclick: () => { F.tab = k; window.location.hash = '#/dashboard/' + k; } }, t(TAB_LABEL[k])))),
    page);
  const extra = F.tab === 'k717' || F.tab === 'overview' ? [h('label', null, t('granularity'), select('gran', [{ value: 'year', label: t('year') }, { value: 'quarter', label: t('quarter') }, { value: 'month', label: t('month') }], F.gran, { empty: false }))]
    : F.tab === 'bottlenecks' ? [h('label', null, t('interval717'), select('interval', OPTION_CODES.interval717.map(c => ({ value: c, label: optLabel('interval717', c) })), F.interval))]
    : F.tab === 'corrective' ? [h('label', null, t('implStatus'), select('caStatus', OPTION_CODES.caStatus.map(c => ({ value: c, label: optLabel('caStatus', c) })), F.caStatus))]
    : F.tab === 'location' ? [h('label', null, t('mapLevel'), select('level', [{ value: '2', label: t('region') }, { value: '3', label: t('district') }], String(F.level), { empty: false })),
      h('label', null, t('mapMetric'), select('metric', [{ value: 'signals', label: t('kpiReceived') }, { value: 'events', label: t('eventsN') }, { value: 'full', label: t('pctFull') }, { value: 'detection', label: t('pctDetection') }, { value: 'notification', label: t('pctNotification') }, { value: 'response', label: t('pctResponse') }, { value: 'medDet', label: t('medianDetection') }, { value: 'cases', label: t('cases') }], F.metric, { empty: false }))]
    : [];
  page.appendChild(filterBar(root, extra));
  const sc = scoped();
  const body = VIEWS[F.tab](sc, root);
  if (body instanceof Promise) body.then(b => page.appendChild(b)); else page.appendChild(body);
}

// ---------------- Overview ----------------
function overview(sc) {
  const { sigs, rows } = sc; const live = sigs.filter(s => s.a.historical !== 'true');
  const open = sigs.filter(isOpen), overdue = sigs.filter(isOverdue);
  const K = kpis(rows, sc.bes, sc.cas);
  const count = (list, fn) => { const m = new Map(); for (const s of list) { const key = fn(s) || '—'; m.set(key, (m.get(key) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const mTriage = median(live.filter(s => s.a.triagedAt).map(s => hoursBetween(s.enrolledAt, s.a.triagedAt)).filter(x => x !== null && x >= 0));
  const mVerif = median(live.filter(s => s.a.triagedAt && s.a.verifiedAt).map(s => hoursBetween(s.a.triagedAt, s.a.verifiedAt)).filter(x => x !== null && x >= 0));
  const byPeriod = new Map(); for (const s of sigs) { const p = periodKey(s, F.gran === 'year' ? 'month' : F.gran); byPeriod.set(p, (byPeriod.get(p) || 0) + 1); }
  const per = [...byPeriod.entries()].filter(([p]) => p).sort();
  const kpi = (label, val, cls = '', sub) => h('div', { class: 'kpi ' + cls }, h('div', { class: 'kpi-val' }, String(val)), h('div', { class: 'kpi-label' }, label), sub ? h('div', { class: 'sub' }, sub) : null);
  return h('div', null,
    h('div', { class: 'kpis' }, kpi(t('kpiReceived'), sigs.length), kpi(t('kpiOpen'), open.length), kpi(t('kpiOverdue'), overdue.length, overdue.length ? 'bad' : ''), kpi(t('kpiVerified'), sigs.filter(s => s.a.verifiedAt).length),
      kpi(t('kpiDiscarded'), sigs.filter(s => ['DISCARDED', 'DUPLICATE'].includes(s.a.stage)).length), kpi(t('full717'), pctTxt(K.full), K.full.pct >= 80 ? 'good' : K.full.pct !== null && K.full.pct < 50 ? 'bad' : '', `${K.full.met}/${K.full.n}`)),
    h('div', { class: 'grid2' },
      section(t('s717'), vbars([{ label: t('detection7'), value: K.detection.pct, color: COLORS.detection, sub: `${K.detection.met}/${K.detection.n}` }, { label: t('notification1'), value: K.notification.pct, color: COLORS.notification, sub: `${K.notification.met}/${K.notification.n}` }, { label: t('response7'), value: K.response.pct, color: COLORS.response, sub: `${K.response.met}/${K.response.n}` }, { label: t('allTargets'), value: K.full.pct, color: COLORS.full, sub: `${K.full.met}/${K.full.n}` }], { pct: true, height: 220 }),
        h('div', { class: 'kv-row' }, h('span', null, `${t('medianTriage')}: `, h('strong', null, mTriage !== null ? fmtDuration(mTriage) : '—')), h('span', null, `${t('medianVerif')}: `, h('strong', null, mVerif !== null ? fmtDuration(mVerif) : '—'))), h('p', { class: 'sub' }, t('excludesHistorical'))),
      section(t('byStage'), hbars(['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'].map((c, i) => ({ label: optLabel('stage', c), value: open.filter(s => (s.a.stage || 'RAW') === c).length, color: PALETTE[i] })), { labelW: 160 })),
      section(t('byHazard'), hbars(count(sigs, s => s.a.hazard).slice(0, 10).map(([c, v]) => ({ label: optLabel('hazard', c), value: v })), { labelW: 260 })),
      section(t('bySource'), donut(count(sigs, s => s.a.source).slice(0, 8).map(([c, v], i) => ({ label: optLabel('source', c), value: v, color: PALETTE[i] })))),
      section(t('byOrigin'), donut(count(sigs, s => originOf(s)).map(([c, v], i) => ({ label: optLabel('origin', c), value: v, color: PALETTE[(i + 3) % PALETTE.length] }))))),
    section(t('signalsPerPeriod'), per.length ? lines([{ name: t('kpiReceived'), color: COLORS.primary, points: per.map(([p, v]) => ({ label: p, value: v })) }]) : h('p', { class: 'muted' }, '—')),
    section(`${t('overdueList')} (${overdue.length})`, overdue.length ? h('table', { class: 'table compact' }, h('tbody', null, overdue.slice(0, 25).map(s => h('tr', null, h('td', null, h('a', { href: '#/signal/' + s.id }, s.a.key)), h('td', null, optLabel('hazard', s.a.hazard)), h('td', null, ouName(s.orgUnit)), h('td', null, stageBadge(s.a.stage)), h('td', null, s.a.owner || '—'), h('td', null, slaBadge(s)))))) : h('p', { class: 'muted' }, '—')));
}

// ---------------- 7-1-7 performance (B1) ----------------
export function kpiTable(rows, cas) {
  const periods = [...new Set(rows.map(r => periodKey(r.sig, F.gran)).filter(Boolean))].sort().slice(-4);
  const byP = Object.fromEntries(periods.map(p => [p, kpis(rows.filter(r => periodKey(r.sig, F.gran) === p), [], cas.filter(c => { const s = sigById(c.trackedEntity); return s && periodKey(s, F.gran) === p; }))]));
  const line = (id, label, fn, cls = '') => {
    const vals = periods.map(p => fn(byP[p]));
    return h('tr', { class: cls }, h('td', null, id), h('td', null, label), ...vals.map(v => h('td', { class: 'num' }, v ? [h('strong', null, v.txt), v.sub ? h('div', { class: 'sub' }, v.sub) : null] : '—')),
      h('td', null, sparkline(vals.map(v => v ? v.num : null), { color: cls.includes('det') ? COLORS.detection : cls.includes('not') ? COLORS.notification : cls.includes('res') ? COLORS.response : COLORS.full })));
  };
  const pc = (x) => ({ txt: x.pct === null ? '—' : x.pct + '%', sub: `${x.met} / ${x.n}`, num: x.pct });
  const delta = (key) => (k, i) => { const p = periods.indexOf(Object.keys(byP).find(q => byP[q] === k)); if (p < 1) return null; const prev = byP[periods[p - 1]][key].pct, cur = k[key].pct; if (prev === null || cur === null) return null; const d = cur - prev; return { txt: (d >= 0 ? '▲ +' : '▼ ') + d + ' pts', sub: t('vsPeriod', { p: periods[p - 1] }), num: d }; };
  const tbl = h('table', { class: 'table kpi-table' }, h('thead', null, h('tr', null, h('th', null, 'KPI'), h('th', null, t('indicator')), ...periods.map(p => h('th', { class: 'num' }, p)), h('th', null, t('trend')))),
    h('tbody', null,
      line('1', t('kpi1'), k => ({ txt: String(k.withData), sub: t('ofEvents', { n: k.events }), num: k.withData })),
      line('2', t('kpi2'), k => pc(k.full), 'kpi-main'),
      line('2a', t('kpi2a'), k => pc(k.detection), 'det'), line('2b', t('kpi2b'), k => pc(k.notification), 'not'), line('2c', t('kpi2c'), k => pc(k.response), 'res'),
      line('3', t('kpi3'), k => pc(k.review)), line('4', t('kpi4'), k => pc(k.corrective)),
      line('5', t('kpi5'), delta('full'), 'kpi-main'), line('5a', t('kpi5a'), delta('detection'), 'det'), line('5b', t('kpi5b'), delta('notification'), 'not'), line('5c', t('kpi5c'), delta('response'), 'res')));
  const exportCsv = () => csv('7-1-7-kpis', [['KPI', t('indicator'), ...periods], ...[['1', t('kpi1'), k => k.withData], ['2', t('kpi2'), k => k.full.pct], ['2a', t('kpi2a'), k => k.detection.pct], ['2b', t('kpi2b'), k => k.notification.pct], ['2c', t('kpi2c'), k => k.response.pct], ['3', t('kpi3'), k => k.review.pct], ['4', t('kpi4'), k => k.corrective.pct]].map(([id, l, fn]) => [id, l, ...periods.map(p => fn(byP[p]) ?? '')])]);
  return { tbl, periods, byP, exportCsv };
}
export function eventGrid(rows, { limit = 200 } = {}) {
  const cellTxt = (st, days) => st === 'achieved' ? '✓' : st === 'na' ? 'N/A' : st === 'notdone' ? t('notDone') : st === 'invalid' ? '⚠ ' + days : days === null || days === undefined ? '—' : String(days);
  return h('table', { class: 'table compact grid717' },
    h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, t('incident')), h('th', null, t('createdOn')), h('th', null, t('detect7')), h('th', null, t('notify1')), ...ERAS.map(e => h('th', { title: eraLabel(e.n) }, 'ERA' + e.n)), h('th', null, t('respond7')))),
    h('tbody', null, rows.slice(0, limit).map((r, i) => h('tr', null, h('td', null, String(i + 1)), h('td', null, incident(r.sig)), h('td', null, fmtDate(r.sig.enrolledAt)),
      h('td', { class: 'cell ' + CELL_CLASS[r.k.detection_.status] }, cellTxt(r.k.detection_.status === 'na' ? 'notdone' : r.k.detection_.status, r.k.detection_.days)),
      h('td', { class: 'cell ' + CELL_CLASS[r.k.notification_.status] }, cellTxt(r.k.notification_.status === 'na' ? 'notdone' : r.k.notification_.status, r.k.notification_.days)),
      ...r.k.eras.map(e => h('td', { class: 'cell ' + CELL_CLASS[e.cell] }, cellTxt(e.cell, e.days))),
      h('td', { class: 'cell ' + CELL_CLASS[r.k.response_.status] }, r.k.response_.days !== null ? String(r.k.response_.days) : text717(r.k.response_.status))))));
}
export function gridLegend() { return h('div', { class: 'legend' }, [['c-met', t('targetMet')], ['c-missed', t('targetNotMet')], ['c-notdone', t('notDone')], ['c-na', t('notApplicable')]].map(([c, l]) => h('span', null, h('i', { class: c }), l))); }

function k717(sc) {
  const { rows, cas, bes } = sc; const K = kpis(rows, bes, cas);
  const trendP = [...new Set(rows.map(r => periodKey(r.sig, F.gran)).filter(Boolean))].sort();
  const trend = (key) => trendP.map(p => { const k = kpis(rows.filter(r => periodKey(r.sig, F.gran) === p)); return { label: p, value: k[key].pct }; });
  const kt = kpiTable(rows, cas);
  const card = (label, x, color) => h('div', { class: 'stat-card', style: { background: color } }, h('div', { class: 'stat-l' }, label), h('div', { class: 'stat-v' }, String(x.met), h('small', null, ` / ${x.n}`)));
  return h('div', null,
    h('div', { class: 'ktiles' },
      h('div', { class: 'ktile dark' }, h('div', null, t('totalEvents')), h('strong', null, String(K.events))),
      h('div', { class: 'ktile blue' }, h('div', null, t('eventsWith717')), h('strong', null, String(K.withData)), h('span', null, ` / ${K.events} (${K.events ? Math.round(K.withData / K.events * 100) : 0}%)`)),
      h('div', { class: 'ktile teal' }, h('div', null, t('eventsWithReview')), h('strong', null, String(K.review.met)), h('span', null, ` / ${K.events} (${K.review.pct ?? 0}%)`))),
    section(t('perfSummary'), h('div', { class: 'stat-row' }, card(t('detectionMet'), K.detection, COLORS.detection), card(t('notificationMet'), K.notification, COLORS.notification), card(t('responseMet'), K.response, COLORS.response), card(t('allTargetsMet'), K.full, COLORS.full)),
      vbars([{ label: t('kDetection'), value: K.detection.pct, color: COLORS.detection }, { label: t('kNotification'), value: K.notification.pct, color: COLORS.notification }, { label: t('kResponse'), value: K.response.pct, color: COLORS.response }, { label: t('allTargets'), value: K.full.pct, color: COLORS.full }], { pct: true, title: t('perfSummary') }),
      K.response.late || K.response.overdue ? h('p', { class: 'sub' }, t('responseSplit', { late: K.response.late, open: K.response.overdue })) : null,
      h('p', { class: 'sub' }, t('mediansLine', { d: K.median.detection ?? '—', n: K.median.notification ?? '—', r: K.median.response ?? '—' }))),
    section(t('trends717'), trendP.length ? lines([{ name: t('kDetection'), color: COLORS.detection, points: trend('detection') }, { name: t('kNotification'), color: COLORS.notification, points: trend('notification') }, { name: t('kResponse'), color: COLORS.response, points: trend('response') }, { name: t('allTargets'), color: COLORS.full, points: trend('full') }], { pct: true, labels: trendP }) : h('p', { class: 'muted' }, '—')),
    section(t('kpiTitle'), h('div', { class: 'table-wrap' }, kt.tbl), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: kt.exportCsv }, '⬇ CSV'))),
    section(`${t('eventTable')} (${rows.length})`, h('div', { class: 'table-wrap' }, eventGrid(rows)), gridLegend(),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => exportEvents(rows) }, '⬇ ' + t('exportEvents')), h('button', { class: 'btn btn-ok', onclick: () => exportBe(sc, 'BOTTLENECK') }, '⬇ ' + t('exportBottlenecks')),
        h('button', { class: 'btn btn-ok', onclick: () => exportBe(sc, 'ENABLER') }, '⬇ ' + t('exportEnablers')), h('button', { class: 'btn btn-ok', onclick: () => exportCa(sc) }, '⬇ ' + t('exportCorrective')))));
}

// ---- B7 exports (7-1-7 Alliance reporting structure) ----
function eventCols(r) {
  const s = r.sig, k = r.k, rec = D.recBySig.get(s.id) || {};
  const eraCols = k.eras.flatMap(e => [e.state === 'NA' ? 'N/A' : e.state === 'ACHIEVED' ? (e.days ?? '') : e.state === 'PENDING' ? 'Pending review' : 'Not Done', e.state === 'NA' ? 'N/A' : e.state === 'ACHIEVED' ? e.date : '']);
  return [s.a.key, optLabel('hazard', s.a.hazard), optLabel('hazardGroup', s.a.hazardGroup), isOpen(s) ? 'Open' : 'Closed', s.a.verifiedAt ? 'Confirmed' : 'Unverified', ouName(ouAncestor(s.orgUnit, 2)), ouName(ouAncestor(s.orgUnit, 3)), dayOf(s.enrolledAt), dayOf(s.raw && s.raw.updatedAt) || '',
    s.a.cases || '', rec.casesConfirmed || '', s.a.deaths || '', k.emergence || '', k.detection_.days ?? '', k.detection || '', k.notification_.days ?? '', k.notification || '', ...eraCols, k.response_.days ?? (k.notification ? 'Not Done' : ''), k.completion || '', RESPONSE_STATUS[k.response_.status], k.response_.deadline || '', k.response_.byNotification ? 'Yes' : '',
    rec.eventEndDate && k.emergence ? daysBetween(k.emergence, rec.eventEndDate) : '', dayOf(s.a.closedAt) || '', k.reviewHeld ? 'Yes' : 'No', k.reviewDate];
}
const RESPONSE_STATUS = { met: 'Met', missed: 'Missed (completed late)', pending: 'In progress', overdue: 'Overdue (still open)', missing: 'Notification date missing', notApplicable: 'Not applicable', historical: 'Historical' };
const EVENT_HEAD = ['Event ID', 'Event type', 'Hazard group', 'Status', 'Verification status', 'Region', 'District', 'Created', 'Edited', 'Suspected', 'Confirmed', 'Deaths', 'Emergence date', 'Detect 7Days', 'Detect date', 'Notify 1Day', 'Notify date', ...ERAS.flatMap(e => ['ERA' + e.n, 'ERA' + e.n + ' Date']), 'Respond 7Days', 'Respond date', 'Response status', 'Response due', 'Completed by notification', 'Days to end of outbreak', 'Close date', 'Early action review', 'Review date'];
function exportEvents(rows) { csv('7-1-7-events', [['S/N', ...EVENT_HEAD], ...rows.map((r, i) => [i + 1, ...eventCols(r)])]); }
function exportBe(sc, kind) {
  const rowsBySig = new Map(sc.rows.map(r => [r.sig.id, r]));
  const list = D.bes.filter(b => sc.ids.has(b.trackedEntity) && (b.v.beKind || 'BOTTLENECK') === kind);
  csv(kind === 'ENABLER' ? '7-1-7-enablers' : '7-1-7-bottlenecks', [['S/N', kind === 'ENABLER' ? 'Enabler' : 'Bottleneck', '7-1-7 Interval', 'Thematic Area', 'Category', 'JEE Technical Area', 'Top priority', 'Early response action', ...EVENT_HEAD],
    ...list.map((b, i) => { const s = sigById(b.trackedEntity); const r = rowsBySig.get(b.trackedEntity) || { sig: s, k: compute717(s, D.recBySig.get(s.id) || {}) }; return [i + 1, b.v.beDescription, optLabel('interval717', b.v.beInterval), themeOf(b.v.beCategory), categoryLabel(b.v.beCategory, kind), b.v.beJee || '', b.v.beTop === 'true' ? 'Yes' : '', b.v.beEra || '', ...eventCols(r)]; })]);
}
function exportCa(sc) {
  const list = D.cas.filter(c => sc.ids.has(c.trackedEntity));
  csv('7-1-7-corrective-actions', [['S/N', 'Event ID', 'Incident', 'Region', 'District', 'Verification Status', 'Date of Emergence', 'Date of Detection', 'Incident Status', '7-1-7 Interval', 'Bottleneck Description', 'Corrective Action', 'Immediate / long-term', 'Responsible Person', 'Responsible Institution', 'Target Start', 'Target End', 'Implementation Status', 'Completion date', 'Opportunities for planning and funding', 'Target timeframe', 'Top priority', 'Created Date', 'Last Updated'],
    ...list.map((c, i) => { const s = sigById(c.trackedEntity) || { a: {} }; const b = D.bes.find(x => x.event === c.v.caBottleneck) || { v: {} };
      return [i + 1, s.a.key, optLabel('hazard', s.a.hazard), ouName(ouAncestor(s.orgUnit, 2)), ouName(ouAncestor(s.orgUnit, 3)), s.a.verifiedAt ? 'Confirmed' : 'Unverified', s.a.onset || '', dayOf(s.a.detectedAt) || '', s.a.stage && isOpen(s) ? 'Open' : 'Closed', optLabel('interval717', b.v.beInterval), b.v.beDescription || '', c.v.caDescription, optLabel('caTerm', c.v.caTerm), c.v.caPerson, c.v.caInstitution, c.v.caStart, c.v.caEnd, optLabel('caStatus', c.v.caStatus), c.v.caCompleted, c.v.caOpportunities, c.v.caTimeframe, c.v.caTop === 'true' ? 'Yes' : '', dayOf(c.createdAt), dayOf(c.updatedAt)]; })]);
}

// ---------------- Bottlenecks & enablers (B2) ----------------
function bottlenecks(sc) {
  const b = sc.bes.filter(x => (x.v.beKind || 'BOTTLENECK') === 'BOTTLENECK'), e = sc.bes.filter(x => x.v.beKind === 'ENABLER');
  const byIv = (list) => Object.fromEntries(OPTION_CODES.interval717.map(iv => [iv, list.filter(x => x.v.beInterval === iv).length]));
  const freq = (list, kind) => { const m = new Map(); for (const x of list) { const k = x.v.beCategory || '—'; m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, c) => c[1] - a[1]).map(([k, v]) => ({ label: k === '—' ? t('uncategorised') : categoryLabel(k, kind), value: v, color: kind === 'ENABLER' ? COLORS.enabler : COLORS.bottleneck })); };
  const themes = (list) => { const m = new Map(); for (const x of list) { const k = themeOf(x.v.beCategory) || t('uncategorised'); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, c) => c[1] - a[1]).map(([k, v], i) => ({ label: k, value: v, color: PALETTE[i % PALETTE.length] })); };
  const jee = (list) => { const m = new Map(); for (const x of list) if (x.v.beJee) m.set(x.v.beJee, (m.get(x.v.beJee) || 0) + 1); return [...m.entries()].sort((a, c) => c[1] - a[1]).map(([k, v]) => ({ label: k, value: v })); };
  const head = (title, n, iv, cls) => h('div', { class: 'be-head ' + cls }, h('div', { class: 'be-title' }, h('span', null, title), h('strong', null, String(n))),
    h('div', { class: 'be-iv' }, OPTION_CODES.interval717.map(k => h('div', null, h('span', { class: 'dot iv-' + k.toLowerCase() }), optLabel('interval717', k), h('strong', null, String(iv[k]))))));
  const table = (list, kind) => h('table', { class: 'table compact' }, h('thead', null, h('tr', null, ['#', t('incident'), t('createdOn'), t('detected'), t('region'), kind === 'ENABLER' ? t('enabler') : t('bottleneck'), t('interval'), t('category'), kind === 'BOTTLENECK' ? 'JEE' : null, '★'].filter(x => x !== null).map(x => h('th', null, x)))),
    h('tbody', null, list.map((x, i) => { const s = sigById(x.trackedEntity); return h('tr', null, h('td', null, String(i + 1)), h('td', null, incident(s)), h('td', null, fmtDate(x.createdAt)), h('td', null, s ? fmtDate(s.a.detectedAt) : ''), h('td', null, s ? ouName(ouAncestor(s.orgUnit, 2)) : ''), h('td', null, x.v.beDescription), h('td', null, intervalBadge(x.v.beInterval)), h('td', { class: 'small' }, categoryLabel(x.v.beCategory, kind)), kind === 'BOTTLENECK' ? h('td', null, x.v.beJee || '') : null, h('td', null, x.v.beTop === 'true' ? '★' : '')); })));
  return h('div', null,
    h('div', { class: 'grid2' }, head(t('totalBottlenecks'), b.length, byIv(b), 'blue'), head(t('totalEnablers'), e.length, byIv(e), 'green')),
    h('div', { class: 'grid2' }, section(t('bottleneckCategories'), b.length ? hbars(freq(b, 'BOTTLENECK'), { labelW: 330 }) : h('p', { class: 'muted' }, '—')), section(t('enablerCategories'), e.length ? hbars(freq(e, 'ENABLER'), { labelW: 330 }) : h('p', { class: 'muted' }, '—'))),
    h('div', { class: 'grid2' }, section(t('bottleneckThemes'), b.length ? donut(themes(b)) : h('p', { class: 'muted' }, '—')), section(t('jeeAreas'), jee(b).length ? hbars(jee(b), { labelW: 60 }) : h('p', { class: 'muted' }, '—'))),
    section(`${t('bottleneckTable')} (${b.length})`, h('div', { class: 'table-wrap' }, table(b, 'BOTTLENECK')), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => exportBe(sc, 'BOTTLENECK') }, '⬇ CSV'))),
    section(`${t('enablerTable')} (${e.length})`, h('div', { class: 'table-wrap' }, table(e, 'ENABLER')), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => exportBe(sc, 'ENABLER') }, '⬇ CSV'))));
}

// ---------------- Corrective actions (B3) ----------------
function corrective(sc) {
  const all = sc.cas.filter(c => !F.caStatus || c.v.caStatus === F.caStatus);
  const imm = all.filter(c => (c.v.caTerm || 'IMMEDIATE') === 'IMMEDIATE'), lt = all.filter(c => c.v.caTerm === 'LONG_TERM');
  const by = (list) => Object.fromEntries(OPTION_CODES.caStatus.map(s => [s, list.filter(c => c.v.caStatus === s).length]));
  const ib = by(imm); const colors = { NOT_STARTED: '#546e7a', IN_PROGRESS: '#1565c0', STUCK: '#c62828', DEFERRED: '#ef6c00', COMPLETED: '#2e7d32' };
  const overdue = imm.filter(c => c.v.caStatus !== 'COMPLETED' && c.v.caEnd && daysBetween(c.v.caEnd, dayOf(new Date())) > 0);
  const bDesc = (id) => (D.bes.find(x => x.event === id) || { v: {} }).v;
  const tbl = (list, longTerm) => h('table', { class: 'table compact' }, h('thead', null, h('tr', null, ['#', t('incident'), t('interval'), t('bottleneck'), t('correctiveAction'), t('responsible'), t('responsibleInstitution'), ...(longTerm ? [t('opportunities'), t('timeframe')] : [t('targetStart'), t('targetEnd'), t('status')]), '★'].map(x => h('th', null, x)))),
    h('tbody', null, list.map((c, i) => { const s = sigById(c.trackedEntity); const bv = bDesc(c.v.caBottleneck); const od = overdue.includes(c);
      return h('tr', { class: od ? 'row-overdue' : '' }, h('td', null, String(i + 1)), h('td', null, incident(s)), h('td', null, intervalBadge(bv.beInterval)), h('td', { class: 'small' }, bv.beDescription || ''), h('td', null, c.v.caDescription), h('td', null, c.v.caPerson), h('td', null, c.v.caInstitution),
        ...(longTerm ? [h('td', { class: 'small' }, c.v.caOpportunities), h('td', null, c.v.caTimeframe)] : [h('td', null, fmtDate(c.v.caStart)), h('td', null, fmtDate(c.v.caEnd), od ? h('div', { class: 'sub danger' }, '⚠ ' + t('overdue')) : null), h('td', null, caStatusBadge(c.v.caStatus))]), h('td', null, c.v.caTop === 'true' ? '★' : '')); })));
  return h('div', null,
    h('div', { class: 'grid2' },
      h('div', { class: 'be-head blue' }, h('div', { class: 'be-title' }, h('span', null, '⚡ ' + t('immediateActions')), h('strong', null, String(imm.length))), h('div', { class: 'be-iv' }, OPTION_CODES.caStatus.map(s => h('div', null, h('span', { class: 'dot', style: { background: colors[s] } }), optLabel('caStatus', s), h('strong', null, String(ib[s])), h('span', { class: 'sub' }, imm.length ? ` ${Math.round(ib[s] / imm.length * 100)}%` : ''))))),
      h('div', { class: 'be-head purple' }, h('div', { class: 'be-title' }, h('span', null, '◷ ' + t('longTermActions')), h('strong', null, String(lt.length))), h('div', { class: 'be-iv' }, h('div', null, '★ ' + t('topPriority'), h('strong', null, String(lt.filter(c => c.v.caTop === 'true').length)), h('span', { class: 'sub' }, ` / ${lt.length}`)), h('div', null, '⚠ ' + t('overdueImmediate'), h('strong', null, String(overdue.length)))))),
    h('div', { class: 'grid2' }, section(t('kpi4'), vbars([{ label: t('kpi4'), value: kpis([], [], sc.cas).corrective.pct, color: COLORS.ok, sub: `${sc.cas.filter(c => c.v.caStatus === 'COMPLETED').length}/${sc.cas.length}` }], { pct: true, height: 200, width: 300 })),
      section(t('immediateByStatus'), vbars(OPTION_CODES.caStatus.map(s => ({ label: optLabel('caStatus', s), value: ib[s], color: colors[s] })), { height: 220 }))),
    section(`${t('immediateList')} (${imm.length})`, imm.length ? h('div', { class: 'table-wrap' }, tbl(imm, false)) : h('p', { class: 'muted' }, '—'), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => exportCa(sc) }, '⬇ CSV'))),
    section(`${t('longTermList')} (${lt.length})`, lt.length ? h('div', { class: 'table-wrap' }, tbl(lt, true)) : h('p', { class: 'muted' }, '—')));
}

// ---------------- Operational / PHEOC ----------------
async function operational(sc) {
  const open = sc.sigs.filter(isOpen); const geo = await loadGeo().catch(() => new Map());
  const RISKC = { VERY_HIGH: '#b71c1c', HIGH: '#e65100', MODERATE: '#f9a825', LOW: '#2e7d32' };
  const highRisk = open.filter(s => ['HIGH', 'VERY_HIGH'].includes(s.a.risk));
  const incomplete = sc.rows.filter(r => isOpen(r.sig) && r.k.incompleteEras.length && r.k.notification).sort((a, b) => (a.k.notification || '').localeCompare(b.k.notification || ''));
  const reviews = open.filter(s => s.a.stage === 'MONITORING' && s.a.nextReview).sort((a, b) => a.a.nextReview.localeCompare(b.a.nextReview));
  const caOver = sc.cas.filter(c => c.v.caStatus !== 'COMPLETED' && c.v.caEnd && daysBetween(c.v.caEnd, dayOf(new Date())) > 0);
  const counts = new Map(); for (const s of open) { const r = ouAncestor(s.orgUnit, 2); counts.set(r, (counts.get(r) || 0) + 1); }
  const map = mapSvg(geo, { level: 2, values: counts, legendTitle: t('kpiOpen'), markers: open.map(s => ({ ou: s.orgUnit, color: RISKC[s.a.risk] || '#546e7a', r: s.a.risk === 'VERY_HIGH' ? 8 : s.a.risk === 'HIGH' ? 7 : 5, label: `${s.a.key} · ${optLabel('hazard', s.a.hazard)} · ${optLabel('risk', s.a.risk) || '—'}` })) });
  return h('div', null,
    h('div', { class: 'kpis' }, ...['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'].map(st => h('div', { class: 'kpi' }, h('div', { class: 'kpi-val' }, String(open.filter(s => (s.a.stage || 'RAW') === st).length)), h('div', { class: 'kpi-label' }, optLabel('stage', st)))),
      h('div', { class: 'kpi bad' }, h('div', { class: 'kpi-val' }, String(open.filter(isOverdue).length)), h('div', { class: 'kpi-label' }, t('kpiOverdue')))),
    h('div', { class: 'grid2' },
      section(t('openSignalsMap'), map, h('div', { class: 'legend' }, Object.entries(RISKC).map(([k, c]) => h('span', null, h('i', { style: { background: c } }), optLabel('risk', k))), h('span', null, h('i', { style: { background: '#546e7a' } }), t('notAssessed')))),
      section(`${t('highRiskOpen')} (${highRisk.length})`, highRisk.length ? h('table', { class: 'table compact' }, h('tbody', null, highRisk.map(s => h('tr', null, h('td', null, incident(s)), h('td', null, riskBadge(s.a.risk)), h('td', null, stageBadge(s.a.stage)), h('td', null, s.a.owner || '—'), h('td', null, slaBadge(s)))))) : h('p', { class: 'muted' }, '—'))),
    section(`${t('incompleteEras')} (${incomplete.length})`, h('p', { class: 'sub' }, t('incompleteErasHelp')), incomplete.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('incident'), t('notified'), t('daysSinceNotif'), t('missingEras'), t('owner')].map(x => h('th', null, x)))),
      h('tbody', null, incomplete.map(r => { const d = daysBetween(r.k.notification, dayOf(new Date())); return h('tr', { class: d > 7 ? 'row-overdue' : '' }, h('td', null, incident(r.sig)), h('td', null, fmtDate(r.k.notification)), h('td', null, String(d), d > 7 ? ' ⚠' : ''), h('td', null, r.k.incompleteEras.map(n => h('span', { class: 'era-chip c-notdone', title: eraLabel(n) }, 'ERA' + n))), h('td', null, r.sig.a.owner || '—')); }))) : h('p', { class: 'muted' }, '—')),
    h('div', { class: 'grid2' },
      section(`${t('upcomingReviews')} (${reviews.length})`, reviews.length ? h('table', { class: 'table compact' }, h('tbody', null, reviews.slice(0, 20).map(s => h('tr', null, h('td', null, incident(s)), h('td', null, fmtDate(s.a.nextReview)), h('td', null, riskBadge(s.a.risk)), h('td', null, slaBadge(s)))))) : h('p', { class: 'muted' }, '—')),
      section(`${t('overdueCorrective')} (${caOver.length})`, caOver.length ? h('table', { class: 'table compact' }, h('tbody', null, caOver.map(c => h('tr', null, h('td', null, incident(sigById(c.trackedEntity))), h('td', null, c.v.caDescription), h('td', null, c.v.caPerson), h('td', null, fmtDate(c.v.caEnd)), h('td', null, caStatusBadge(c.v.caStatus)))))) : h('p', { class: 'muted' }, '—'))));
}

// ---------------- Performance by hazard ----------------
export function groupPerf(rows, sigs, keyFn) {
  const groups = new Map();
  for (const s of sigs) { const k = keyFn(s) || '—'; if (!groups.has(k)) groups.set(k, { key: k, sigs: [], rows: [] }); groups.get(k).sigs.push(s); }
  for (const r of rows) { const k = keyFn(r.sig) || '—'; if (groups.has(k)) groups.get(k).rows.push(r); }
  return [...groups.values()].map(g => {
    const K = kpis(g.rows);
    const cases = g.sigs.reduce((a, s) => a + (+s.a.cases || 0), 0), deaths = g.sigs.reduce((a, s) => a + (+s.a.deaths || 0), 0);
    return { ...g, K, n: g.sigs.length, events: g.rows.length, verified: g.sigs.filter(s => s.a.verifiedAt).length, open: g.sigs.filter(isOpen).length, high: g.sigs.filter(s => ['HIGH', 'VERY_HIGH'].includes(s.a.risk)).length, cases, deaths, cfr: cases ? Math.round((deaths / cases) * 1000) / 10 : null };
  }).sort((a, b) => b.n - a.n);
}
export function perfTable(groups, labelFn, title) {
  const pc = (x) => x.n ? h('span', { class: 'pct ' + (x.pct >= 80 ? 'good' : x.pct >= 50 ? 'mid' : 'bad') }, x.pct + '%', h('span', { class: 'sub' }, ` ${x.met}/${x.n}`)) : '—';
  return h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [title, t('kpiReceived'), t('eventsN'), t('kpiOpen'), t('highRisk'), t('cases'), t('deaths'), 'CFR %', t('medDetDays'), t('detection7'), t('notification1'), t('response7'), t('allTargets')].map(x => h('th', null, x)))),
    h('tbody', null, groups.map(g => h('tr', null, h('td', null, labelFn(g.key)), h('td', { class: 'num' }, String(g.n)), h('td', { class: 'num' }, String(g.events)), h('td', { class: 'num' }, String(g.open)), h('td', { class: 'num' }, String(g.high)), h('td', { class: 'num' }, String(g.cases)), h('td', { class: 'num' }, String(g.deaths)), h('td', { class: 'num' }, g.cfr ?? '—'),
      h('td', { class: 'num' }, g.K.median.detection ?? '—'), h('td', null, pc(g.K.detection)), h('td', null, pc(g.K.notification)), h('td', null, pc(g.K.response)), h('td', null, pc(g.K.full))))));
}
function perfCsv(name, groups, labelFn) { csv(name, [['Group', 'Signals', 'Events', 'Open', 'High/very high', 'Cases', 'Deaths', 'CFR %', 'Median detection days', 'Detection met %', 'Notification met %', 'Response met %', 'All targets met %'], ...groups.map(g => [labelFn(g.key), g.n, g.events, g.open, g.high, g.cases, g.deaths, g.cfr ?? '', g.K.median.detection ?? '', g.K.detection.pct ?? '', g.K.notification.pct ?? '', g.K.response.pct ?? '', g.K.full.pct ?? ''])]); }
function hazard(sc) {
  const byHaz = groupPerf(sc.rows, sc.sigs, s => s.a.hazard), byGroup = groupPerf(sc.rows, sc.sigs, s => s.a.hazardGroup);
  return h('div', null,
    h('div', { class: 'grid2' }, section(t('signalsByHazard'), hbars(byHaz.slice(0, 12).map(g => ({ label: optLabel('hazard', g.key), value: g.n })), { labelW: 280 })),
      section(t('fullByHazardGroup'), vbars(byGroup.filter(g => g.K.full.n).map((g, i) => ({ label: optLabel('hazardGroup', g.key), value: g.K.full.pct, color: PALETTE[i % PALETTE.length], sub: `${g.K.full.met}/${g.K.full.n}` })), { pct: true }))),
    section(t('perfByHazardGroup'), h('div', { class: 'table-wrap' }, perfTable(byGroup, k => optLabel('hazardGroup', k), t('hazardGroup')))),
    section(t('perfByHazard'), h('div', { class: 'table-wrap' }, perfTable(byHaz, k => optLabel('hazard', k), t('hazard'))), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => perfCsv('performance-by-hazard', byHaz, k => optLabel('hazard', k)) }, '⬇ CSV'))));
}

// ---------------- Performance by location ----------------
export function metricValues(groups, metric) {
  const m = new Map();
  for (const g of groups) {
    const v = metric === 'signals' ? g.n : metric === 'events' ? g.events : metric === 'cases' ? g.cases : metric === 'medDet' ? g.K.median.detection : metric === 'full' ? g.K.full.pct : metric === 'detection' ? g.K.detection.pct : metric === 'notification' ? g.K.notification.pct : metric === 'response' ? g.K.response.pct : g.n;
    if (v !== null && v !== undefined) m.set(g.key, v);
  }
  return m;
}
async function locationView(sc) {
  const lvl = +F.level || 2; const geo = await loadGeo().catch(() => new Map());
  const groups = groupPerf(sc.rows, sc.sigs, s => ouAncestor(s.orgUnit, lvl));
  const isPct = ['full', 'detection', 'notification', 'response'].includes(F.metric);
  const vals = metricValues(groups, F.metric);
  const map = mapSvg(geo, { level: lvl, values: vals, max: isPct ? 100 : undefined, hue: isPct ? 'rag' : F.metric === 'medDet' ? 'red' : 'blue', fmt: (v) => isPct ? Math.round(v) + '%' : String(Math.round(v * 10) / 10), legendTitle: ({ signals: t('kpiReceived'), events: t('eventsN'), full: t('pctFull'), detection: t('pctDetection'), notification: t('pctNotification'), response: t('pctResponse'), medDet: t('medianDetection'), cases: t('cases') })[F.metric], width: 720, height: 480 });
  return h('div', null,
    section(t('perfMap'), map),
    section(t('perfByLocation'), h('div', { class: 'table-wrap' }, perfTable(groups, k => ouName(k), lvl === 2 ? t('region') : t('district'))), h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => perfCsv('performance-by-location', groups, k => ouName(k)) }, '⬇ CSV'))));
}

// ---------------- Performance by people ----------------
export function peopleStats(sc) {
  const ids = sc.ids; const logs = D.logs.filter(l => ids.has(l.trackedEntity)).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const bySig = new Map(); for (const l of logs) { if (!bySig.has(l.trackedEntity)) bySig.set(l.trackedEntity, []); bySig.get(l.trackedEntity).push(l); }
  const P = new Map(); const get = (u) => { if (!P.has(u)) P.set(u, { user: u, created: 0, triage: [], verify: [], risk: [], actions: 0, notes: 0, closed: 0, owned: 0, ownedOpen: 0, ownedOverdue: 0 }); return P.get(u); };
  for (const [sid, list] of bySig) {
    let prev = null;
    for (const l of list) {
      const u = l.v.logUser || (l.createdBy || {}).username || '—'; const p = get(u); const a = l.v.logAction || '';
      const dt = prev ? hoursBetween(prev.createdAt, l.createdAt) : null;
      if (a === 'CREATED') p.created++;
      else if (a.startsWith('TRIAGE')) p.triage.push(dt);
      else if (a.startsWith('VERIF')) p.verify.push(dt);
      else if (a.startsWith('RISK_') || a === 'QIRA_PRE_VERIFICATION') p.risk.push(dt);
      else if (a.startsWith('ACTION_') || a.startsWith('ERA_')) p.actions++;
      else if (a === 'CLOSE' || a === 'ADMIN_CLOSE') p.closed++;
      if (l.v.logTo && l.v.logFrom !== l.v.logTo) prev = l; else if (!prev) prev = l;
    }
  }
  for (const s of sc.sigs) if (s.a.owner) { const p = get(s.a.owner); p.owned++; if (isOpen(s)) p.ownedOpen++; if (isOverdue(s)) p.ownedOverdue++; }
  return [...P.values()].filter(p => p.user !== '—').map(p => ({ ...p, triageN: p.triage.length, verifyN: p.verify.length, riskN: p.risk.length, mTriage: median(p.triage.filter(x => x !== null && x >= 0)), mVerify: median(p.verify.filter(x => x !== null && x >= 0)), mRisk: median(p.risk.filter(x => x !== null && x >= 0)) }))
    .sort((a, b) => (b.triageN + b.verifyN + b.riskN + b.created) - (a.triageN + a.verifyN + a.riskN + a.created));
}
function people(sc) {
  const ppl = peopleStats(sc);
  const dur = (x) => x === null || x === undefined ? '—' : fmtDuration(x);
  const bySource = groupPerf(sc.rows, sc.sigs, s => s.a.source);
  return h('div', null,
    h('p', { class: 'sub' }, t('peopleHelp')),
    section(t('perfByUser'), ppl.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('user'), t('reported'), t('triaged'), t('medianTime'), t('verified'), t('medianTime'), t('assessed'), t('medianTime'), t('actionsN'), t('closedN'), t('ownedOpen'), t('ownedOverdue')].map(x => h('th', null, x)))),
      h('tbody', null, ppl.map(p => h('tr', null, h('td', null, p.user), h('td', { class: 'num' }, String(p.created)), h('td', { class: 'num' }, String(p.triageN)), h('td', null, dur(p.mTriage)), h('td', { class: 'num' }, String(p.verifyN)), h('td', null, dur(p.mVerify)), h('td', { class: 'num' }, String(p.riskN)), h('td', null, dur(p.mRisk)), h('td', { class: 'num' }, String(p.actions)), h('td', { class: 'num' }, String(p.closed)), h('td', { class: 'num' }, String(p.ownedOpen)), h('td', { class: 'num' + (p.ownedOverdue ? ' danger' : '') }, String(p.ownedOverdue))))))) : h('p', { class: 'muted' }, '—'),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-ok', onclick: () => csv('performance-by-user', [['User', 'Reported', 'Triaged', 'Median triage h', 'Verified', 'Median verification h', 'Assessed', 'Median assessment h', 'Actions', 'Closed', 'Owned open', 'Owned overdue'], ...ppl.map(p => [p.user, p.created, p.triageN, p.mTriage === null ? '' : Math.round(p.mTriage * 10) / 10, p.verifyN, p.mVerify === null ? '' : Math.round(p.mVerify * 10) / 10, p.riskN, p.mRisk === null ? '' : Math.round(p.mRisk * 10) / 10, p.actions, p.closed, p.ownedOpen, p.ownedOverdue])]) }, '⬇ CSV'))),
    h('div', { class: 'grid2' }, section(t('workload'), ppl.length ? hbars(ppl.slice(0, 12).map(p => ({ label: p.user, value: p.triageN + p.verifyN + p.riskN + p.actions }))) : h('p', { class: 'muted' }, '—')),
      section(t('perfBySource'), h('div', { class: 'table-wrap' }, perfTable(bySource, k => optLabel('source', k), t('source'))))));
}

// ---------------- Risk register (B10) ----------------
function risk(sc) {
  const list = D.risks.filter(r => sc.ids.has(r.trackedEntity)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const versions = new Map(); for (const r of [...list].reverse()) { const n = (versions.get(r.trackedEntity) || 0) + 1; versions.set(r.trackedEntity, n); r._ver = n; }
  const lvl = (r) => r.v.raDecided || r.v.raComputed;
  const byLevel = ['VERY_HIGH', 'HIGH', 'MODERATE', 'LOW'].map(l => ({ label: optLabel('risk', l), value: list.filter(r => lvl(r) === l).length, color: { VERY_HIGH: '#b71c1c', HIGH: '#e65100', MODERATE: '#f9a825', LOW: '#2e7d32' }[l] }));
  return h('div', null,
    h('div', { class: 'grid2' }, section(t('assessmentsByLevel'), vbars(byLevel, { height: 220 })), section(t('register'), h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'kpi-val' }, String(list.length)), h('div', { class: 'kpi-label' }, t('records'))), h('div', { class: 'kpi' }, h('div', { class: 'kpi-val' }, String(new Set(list.map(r => r.trackedEntity)).size)), h('div', { class: 'kpi-label' }, t('signalsAssessed'))), h('div', { class: 'kpi' }, h('div', { class: 'kpi-val' }, String(list.filter(r => { const s = sigById(r.trackedEntity); return s && isOpen(s); }).length)), h('div', { class: 'kpi-label' }, t('openOnly')))))),
    section(t('riskRegister'), list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('assessment'), t('raTool'), t('risk'), t('confidence'), t('decision'), t('assessor'), t('dateDone'), t('eventStatus'), ''].map(x => h('th', null, x)))),
      h('tbody', null, list.map(r => { const s = sigById(r.trackedEntity); const latest = r._ver === versions.get(r.trackedEntity);
        return h('tr', { class: 'rk-' + (lvl(r) || '').toLowerCase() }, h('td', null, incident(s), h('div', null, badge(`V${r._ver}${latest ? ' of ' + versions.get(r.trackedEntity) + ' · ' + t('latest') : ''}`, latest ? 'b-ok' : 'b-muted'))), h('td', null, optLabel('raTool', r.v.raTool) + (r.v.raPreVerification === 'true' ? ' · ' + t('preVerification') : '')), h('td', null, riskBadge(lvl(r))), h('td', null, optLabel('confidence', r.v.raConfidence)), h('td', null, optLabel('decision', r.v.raDecision)), h('td', null, (r.createdBy || {}).username || ''), h('td', null, fmtDateTime(r.createdAt)), h('td', null, s ? (isOpen(s) ? badge(t('open'), 'b-ok') : badge(t('closed'), 'b-muted')) : ''),
          h('td', null, s ? h('a', { class: 'link', href: `#/reports?tpl=qira&sig=${s.id}&ev=${r.event}` }, '📄 ' + t('report')) : null)); })))) : h('p', { class: 'muted' }, '—')));
}

const VIEWS = { overview, k717, bottlenecks, corrective, operational, hazard, location: locationView, people, risk };
