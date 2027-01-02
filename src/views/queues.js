import { cfg } from '../config.js';
import { h, mount, select, input, fmtDateTime, emptyState, download, csvEscape, badge } from '../ui.js';
import { t, optLabel } from '../i18n.js';
import { S, isOpen, isOverdue, ouName, ouAncestor, ouLabel, loadSignals, stageClock } from '../store.js';
import { stageBadge, riskBadge, slaBadge, originBadge, originOf } from '../components.js';
import { OPTION_CODES } from '../ids.js';
import { get } from '../api.js';
import { parseUtc } from '../ui.js';

const QUEUES = [
  ['qAll', s => isOpen(s)], ['qTriage', s => ['RAW', 'TRIAGE'].includes(s.a.stage || 'RAW')], ['qVerification', s => s.a.stage === 'VERIFICATION'],
  ['qRisk', s => s.a.stage === 'RISK_ASSESSMENT'], ['qAction', s => s.a.stage === 'EARLY_ACTION'], ['qMonitoring', s => s.a.stage === 'MONITORING'],
  ['qOverdue', s => isOverdue(s)], ['qMine', s => isOpen(s) && s.a.owner === S.me.username], ['qUnassigned', s => isOpen(s) && !s.a.owner],
  ['qDuplicates', s => s.possibleDup], ['qClosed', s => ['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(s.a.stage) && parseUtc(s.a.stageEnteredAt) > Date.now() - 30 * 864e5], ['qEverything', () => true]
];
const state = { queue: 'qAll', view: 'list', f: {}, more: false, sort: 'received', dir: -1, page: 1 };
const PAGE = 50;

export function filtered() {
  const qf = QUEUES.find(q => q[0] === state.queue)[1];
  const f = state.f; const q = (f.q || '').toLowerCase();
  return S.signals.filter(s => qf(s)
    && (!q || [s.a.key, s.a.title, ouLabel(s.orgUnit), s.a.owner].join(' ').toLowerCase().includes(q))
    && (!f.stage || (s.a.stage || 'RAW') === f.stage) && (!f.hazardGroup || s.a.hazardGroup === f.hazardGroup) && (!f.hazard || s.a.hazard === f.hazard)
    && (!f.region || ouAncestor(s.orgUnit, 2) === f.region) && (!f.sector || s.a.leadSector === f.sector || (s.a.sectors || '').split(',').includes(f.sector))
    && (!f.origin || originOf(s) === f.origin) && (!f.risk || s.a.risk === f.risk) && (!f.method || s.a.method === f.method) && (!f.source || s.a.source === f.source)
    && (!f.from || (s.enrolledAt || '') >= f.from) && (!f.to || (s.enrolledAt || '').slice(0, 10) <= f.to));
}
const SORTS = {
  received: s => s.enrolledAt || '', key: s => s.a.key || '', hazard: s => optLabel('hazard', s.a.hazard), location: s => ouLabel(s.orgUnit), stage: s => s.a.stage || '',
  risk: s => ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'].indexOf(s.a.risk), owner: s => s.a.owner || '', sla: s => { const c = stageClock(s); return c.status === 'none' ? 1e9 : c.remainingH; }
};

export function renderQueues(root, query) {
  if (query && query.origin && OPTION_CODES.origin.includes(query.origin)) { state.f = { origin: query.origin }; state.queue = 'qEverything'; state.more = true; state.page = 1; history.replaceState(null, '', '#/queues'); }
  const counts = Object.fromEntries(QUEUES.map(([k, f]) => [k, S.signals.filter(f).length]));
  const list = filtered();
  const sorter = SORTS[state.sort] || SORTS.received;
  list.sort((a, b) => { const x = sorter(a), y = sorter(b); return (x > y ? 1 : x < y ? -1 : 0) * state.dir; });
  const regions = [...S.ous.values()].filter(o => o.level === 2).map(o => ({ value: o.id, label: o.displayName }));
  const opts = (set) => OPTION_CODES[set].map(c => ({ value: c, label: optLabel(set, c) }));
  const setF = (k) => (e) => { state.f[k] = e.target.value; state.page = 1; renderQueues(root); };
  const chips = Object.entries(state.f).filter(([, v]) => v).map(([k, v]) => h('button', { class: 'chip', onclick: () => { delete state.f[k]; renderQueues(root); }, 'aria-label': t('remove') + ' ' + k },
    `${t(k === 'q' ? 'search' : k)}: ${k === 'region' ? ouName(v) : ['stage', 'hazardGroup', 'hazard', 'sector', 'risk', 'method', 'source'].includes(k) ? optLabel(k === 'sector' ? 'sector' : k, v) : v}`, ' ×'));
  const searchBox = input('q', state.f.q || '', 'search', { placeholder: t('search') + '…', 'aria-label': t('search') });
  let tmr; searchBox.addEventListener('input', (e) => { clearTimeout(tmr); tmr = setTimeout(() => { state.f.q = e.target.value; state.page = 1; renderQueues(root); setTimeout(() => { const el = root.querySelector('input[name=q]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 0); }, 300); });

  mount(root,
    h('div', { class: 'page-head' }, h('h1', null, t('navQueues')),
      h('div', { class: 'head-actions' },
        h('div', { class: 'seg', role: 'tablist' }, ['list', 'board', 'map'].map(v => h('button', { class: state.view === v ? 'on' : '', role: 'tab', 'aria-selected': state.view === v, onclick: () => { state.view = v; renderQueues(root); } }, t('view' + v[0].toUpperCase() + v.slice(1))))),
        h('button', { class: 'btn', onclick: async () => { await loadSignals(); renderQueues(root); } }, '↻ ' + t('refresh')),
        h('button', { class: 'btn', onclick: () => exportCsv(list) }, t('export')))),
    h('div', { class: 'queues', role: 'tablist' }, QUEUES.map(([k]) => h('button', { class: 'queue' + (state.queue === k ? ' on' : '') + (k === 'qOverdue' && counts[k] ? ' warn' : ''), onclick: () => { state.queue = k; state.page = 1; renderQueues(root); } }, t(k), h('span', { class: 'count' }, counts[k])))),
    h('div', { class: 'filters card' },
      h('div', { class: 'filter-row' }, searchBox,
        select('stage', opts('stage'), state.f.stage), select('hazardGroup', opts('hazardGroup'), state.f.hazardGroup), select('region', regions, state.f.region),
        select('risk', opts('risk'), state.f.risk), h('label', { class: 'inline' }, t('from'), input('from', state.f.from || '', 'date')), h('label', { class: 'inline' }, t('to'), input('to', state.f.to || '', 'date')),
        h('button', { class: 'link', onclick: () => { state.more = !state.more; renderQueues(root); } }, state.more ? '− ' : '+ ', t('moreFilters'))),
      state.more ? h('div', { class: 'filter-row' }, select('hazard', opts('hazard'), state.f.hazard), select('sector', opts('sector'), state.f.sector), select('method', opts('method'), state.f.method), select('source', opts('source'), state.f.source), select('origin', opts('origin'), state.f.origin)) : null,
      h('div', { class: 'chips' }, chips.length ? [h('span', { class: 'muted' }, t('filters') + ':'), chips, h('button', { class: 'link', onclick: () => { state.f = {}; renderQueues(root); } }, t('clearFilters'))] : null,
        h('span', { class: 'muted push' }, t('showing', { n: list.length, total: S.signals.length })))),
    state.view === 'list' ? listView(list, root) : state.view === 'board' ? boardView(list) : mapView(list));
  for (const el of root.querySelectorAll('.filters select, .filters input[type=date]')) el.addEventListener('change', setF(el.name));
}

function th(label, key, root) {
  const on = state.sort === key;
  return h('th', { scope: 'col', 'aria-sort': on ? (state.dir > 0 ? 'ascending' : 'descending') : 'none' }, h('button', { class: 'th-btn', onclick: () => { if (on) state.dir *= -1; else { state.sort = key; state.dir = key === 'received' ? -1 : 1; } renderQueues(root); } }, label, on ? (state.dir > 0 ? ' ▲' : ' ▼') : ''));
}
function listView(list, root) {
  if (!list.length) return emptyState(t('noSignals'));
  const pages = Math.ceil(list.length / PAGE); const rows = list.slice((state.page - 1) * PAGE, state.page * PAGE);
  return h('div', { class: 'card table-wrap' },
    h('table', { class: 'table' },
      h('thead', null, h('tr', null, th(t('key'), 'key', root), th(t('hazard'), 'hazard', root), th(t('location'), 'location', root), th(t('stage'), 'stage', root), th(t('risk'), 'risk', root), th(t('owner'), 'owner', root), th(t('received'), 'received', root), th(t('sla'), 'sla', root))),
      h('tbody', null, rows.map(s => h('tr', { class: 'clickable', tabindex: '0', onclick: () => { location.hash = '#/signal/' + s.id; }, onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/signal/' + s.id; } },
        h('td', null, h('a', { href: '#/signal/' + s.id, class: 'key' }, s.a.key || s.id), h('div', { class: 'sub' }, s.a.title || ''),
          s.possibleDup ? badge('⧉ ' + t('possibleDuplicate'), 'b-warn') : null, originBadge(s)),
        h('td', null, optLabel('hazard', s.a.hazard), h('div', { class: 'sub' }, optLabel('hazardGroup', s.a.hazardGroup))),
        h('td', null, ouName(s.orgUnit), h('div', { class: 'sub' }, ouName(ouAncestor(s.orgUnit, 2)))),
        h('td', null, stageBadge(s.a.stage)), h('td', null, riskBadge(s.a.risk)), h('td', null, s.a.owner || h('span', { class: 'muted' }, '—')),
        h('td', null, fmtDateTime(s.enrolledAt)), h('td', null, slaBadge(s)))))),
    pages > 1 ? h('div', { class: 'pager' }, h('button', { class: 'btn', disabled: state.page <= 1, onclick: () => { state.page--; renderQueues(root); } }, '‹'), ` ${state.page} / ${pages} `, h('button', { class: 'btn', disabled: state.page >= pages, onclick: () => { state.page++; renderQueues(root); } }, '›')) : null);
}

function boardView(list) {
  const cols = ['RAW', 'TRIAGE', 'VERIFICATION', 'RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING'];
  const closedCount = list.filter(s => !cols.includes(s.a.stage || 'RAW')).length;
  return h('div', null, h('div', { class: 'board' }, cols.map(c => {
    const items = list.filter(s => (s.a.stage || 'RAW') === c);
    return h('div', { class: 'col' }, h('div', { class: 'col-head' }, stageBadge(c), h('span', { class: 'count' }, items.length)),
      items.slice(0, 60).map(s => h('a', { class: 'tile', href: '#/signal/' + s.id }, h('div', { class: 'key' }, s.a.key), s.a.title ? h('div', { class: 'tile-title', title: s.a.title }, s.a.title) : null, h('div', { class: 'sub' }, optLabel('hazard', s.a.hazard)), h('div', { class: 'sub' }, ouName(s.orgUnit)), h('div', { class: 'tile-foot' }, originBadge(s), riskBadge(s.a.risk), slaBadge(s)))),
      items.length > 60 ? h('div', { class: 'muted' }, `+${items.length - 60}`) : null);
  })), closedCount ? h('p', { class: 'muted' }, `${closedCount} ${optLabel('stage', 'CLOSED').toLowerCase()} / ${optLabel('stage', 'DISCARDED').toLowerCase()} / ${optLabel('stage', 'DUPLICATE').toLowerCase()}`) : null);
}

let geoCache = null;
async function loadGeo() {
  if (geoCache) return geoCache;
  const r = await get('/organisationUnits?fields=id,level,geometry&filter=level:in:[2,3,4]&paging=false');
  geoCache = new Map(r.organisationUnits.filter(o => o.geometry).map(o => [o.id, o]));
  return geoCache;
}
function centroid(geom) {
  if (!geom) return null;
  if (geom.type === 'Point') return [geom.coordinates[1], geom.coordinates[0]];
  const pts = []; const walk = (c) => { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); }; walk(geom.coordinates);
  if (!pts.length) return null; const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length, lat = pts.reduce((s, p) => s + p[1], 0) / pts.length; return [lat, lon];
}
const STAGE_COLOR = { RAW: '#6b7280', TRIAGE: '#2563eb', VERIFICATION: '#7c3aed', RISK_ASSESSMENT: '#d97706', EARLY_ACTION: '#dc2626', MONITORING: '#0d9488', CLOSED: '#16a34a', DISCARDED: '#9ca3af', DUPLICATE: '#a16207' };
function mapView(list) {
  const el = h('div', { class: 'map card', id: 'map' });
  const legend = h('div', { class: 'legend' }, Object.keys(STAGE_COLOR).map(k => h('span', null, h('i', { style: { background: STAGE_COLOR[k] } }), optLabel('stage', k))));
  setTimeout(async () => {
    if (!window.L) { el.textContent = 'Map library not loaded.'; return; }
    const geo = await loadGeo();
    const map = window.L.map(el, { scrollWheelZoom: false });
    map.on('click', () => map.scrollWheelZoom.enable()); map.on('mouseout', () => map.scrollWheelZoom.disable());
    const tiles = cfg().mapTiles || {}; if (/^https:\/\//.test(tiles.url || '')) window.L.tileLayer(tiles.url, { maxZoom: 18, attribution: tiles.attribution || '' }).addTo(map); // optional; boundaries below work offline
    const bounds = []; const layers = [];
    // Layers are added only after the map has a view (Leaflet cannot project paths before that).
    for (const o of geo.values()) if (o.level === 2 && o.geometry.type !== 'Point') { const layer = window.L.geoJSON(o.geometry, { style: { color: '#475569', weight: 1, fillOpacity: 0.03 } }); layers.push(layer); bounds.push(layer.getBounds()); }
    const groups = new Map();
    for (const s of list) { let ou = s.orgUnit; let g = geo.get(ou); while (!g && S.ous.get(ou) && S.ous.get(ou).parent) { ou = S.ous.get(ou).parent.id; g = geo.get(ou); } const c = g && centroid(g.geometry); if (!c) continue; const k = c.join(','); if (!groups.has(k)) groups.set(k, { c, items: [] }); groups.get(k).items.push(s); }
    for (const { c, items } of groups.values()) {
      const worst = items.map(s => s.a.stage || 'RAW').sort((a, b) => Object.keys(STAGE_COLOR).indexOf(b) - Object.keys(STAGE_COLOR).indexOf(a))[0];
      const m = window.L.circleMarker(c, { radius: 6 + Math.min(14, items.length * 2), color: '#fff', weight: 1.5, fillColor: STAGE_COLOR[worst], fillOpacity: 0.85 }); layers.push(m);
      const popup = h('div', null, items.slice(0, 10).map(s => h('div', null, h('a', { href: '#/signal/' + s.id }, s.a.key), ' – ', optLabel('hazard', s.a.hazard), ' – ', optLabel('stage', s.a.stage))), items.length > 10 ? `+${items.length - 10}` : '');
      m.bindPopup(popup); m.bindTooltip(`${items.length} · ${ouName(items[0].orgUnit)}`);
      bounds.push(window.L.latLngBounds([c, c]));
    }
    if (bounds.length) { const b = window.L.latLngBounds([]); bounds.forEach(x => b.extend(x)); map.fitBounds(b, { padding: [20, 20] }); } else map.setView([11.8, 42.6], 7);
    layers.forEach(l => l.addTo(map));
  }, 0);
  return h('div', null, el, legend);
}

function exportCsv(list) {
  const head = [t('key'), t('title'), t('hazardGroup'), t('hazard'), t('region'), t('location'), t('stage'), t('risk'), t('decision'), t('owner'), t('method'), t('source'), t('received'), t('onset'), t('detected'), t('notified'), t('verifiedAt'), t('responseDone'), t('closed'), t('cases'), t('deaths')];
  const rows = list.map(s => [s.a.key, s.a.title, optLabel('hazardGroup', s.a.hazardGroup), optLabel('hazard', s.a.hazard), ouName(ouAncestor(s.orgUnit, 2)), ouName(s.orgUnit), optLabel('stage', s.a.stage), optLabel('risk', s.a.risk), optLabel('decision', s.a.decision), s.a.owner, optLabel('method', s.a.method), optLabel('source', s.a.source), s.enrolledAt, s.a.onset, s.a.detectedAt, s.a.notifiedAt, s.a.verifiedAt, s.a.responseDoneAt, s.a.closedAt, s.a.cases, s.a.deaths]);
  const filt = Object.entries(state.f).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; ');
  const meta = `# ${t('appTitle')} – ${t(state.queue)} – ${new Date().toISOString()} – ${t('filtersApplied', { f: filt || t('none') })}`;
  download(`signals-${new Date().toISOString().slice(0, 10)}.csv`, [meta, head.map(csvEscape).join(','), ...rows.map(r => r.map(csvEscape).join(','))].join('\n'));
}
