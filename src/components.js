import { h, badge, fmtDuration } from './ui.js';
import { t, optLabel } from './i18n.js';
import { S, stageClock, ouLabel } from './store.js';

const STAGE_CLASS = { RAW: 's-raw', TRIAGE: 's-triage', VERIFICATION: 's-verif', RISK_ASSESSMENT: 's-risk', EARLY_ACTION: 's-action', MONITORING: 's-monitor', CLOSED: 's-closed', DISCARDED: 's-discarded', DUPLICATE: 's-dup' };
const STAGE_ICON = { RAW: '●', TRIAGE: '◐', VERIFICATION: '✓', RISK_ASSESSMENT: '△', EARLY_ACTION: '➤', MONITORING: '◷', CLOSED: '■', DISCARDED: '✕', DUPLICATE: '⧉' };
export function stageBadge(stage) { const st = stage || 'RAW'; return h('span', { class: 'badge stage ' + STAGE_CLASS[st] }, h('span', { 'aria-hidden': 'true' }, STAGE_ICON[st] + ' '), optLabel('stage', st)); }
export function riskBadge(risk) { return risk ? h('span', { class: 'badge risk r-' + risk.toLowerCase() }, optLabel('risk', risk)) : h('span', { class: 'muted' }, '—'); }
export function slaBadge(sig) {
  const c = stageClock(sig);
  if (c.status === 'none') return sig.a.historical === 'true' ? badge(t('historical'), 'b-muted') : h('span', { class: 'muted' }, '—');
  const txt = c.status === 'overdue' ? `${t('overdue')} ${fmtDuration(-c.remainingH)}` : `${fmtDuration(c.remainingH)}`;
  return h('span', { class: 'badge sla sla-' + c.status, title: c.status === 'ok' ? t('onTrack') : c.status === 'warn' ? t('atRisk') : t('overdue') }, (c.status === 'overdue' ? '⚠ ' : c.status === 'warn' ? '◔ ' : '◷ ') + txt);
}

// Searchable org unit picker limited to what the user can see.
export function orgUnitPicker(name, value, { onChange, placeholder, levelMax } = {}) {
  const hidden = h('input', { type: 'hidden', name, value: value || '' });
  const box = h('input', { type: 'text', class: 'ou-search', placeholder: placeholder || t('pickOrgUnit'), value: value ? ouLabel(value) : '', autocomplete: 'off', 'aria-autocomplete': 'list' });
  const list = h('ul', { class: 'ou-list', role: 'listbox', hidden: true });
  const all = [...S.ous.values()].filter(o => !levelMax || o.level <= levelMax).sort((a, b) => a.level - b.level || a.displayName.localeCompare(b.displayName));
  const renderList = () => {
    const q = box.value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    list.innerHTML = '';
    const hits = all.filter(o => !q || ouLabel(o.id).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(q)).slice(0, 40);
    for (const o of hits) list.appendChild(h('li', { role: 'option', tabindex: '-1', onmousedown: (e) => { e.preventDefault(); pick(o.id); } }, h('span', { class: 'lvl' }, 'L' + o.level), ' ', ouLabel(o.id)));
    list.hidden = hits.length === 0;
  };
  const pick = (id) => { hidden.value = id; box.value = ouLabel(id); list.hidden = true; box.dispatchEvent(new Event('input', { bubbles: true })); onChange && onChange(id); };
  box.addEventListener('focus', renderList);
  box.addEventListener('input', (e) => { if (e.isTrusted) { hidden.value = ''; renderList(); } });
  box.addEventListener('blur', () => setTimeout(() => { list.hidden = true; }, 150));
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const f = list.querySelector('li'); if (f) f.dispatchEvent(new MouseEvent('mousedown')); } });
  const wrap = h('div', { class: 'ou-picker' }, box, list, hidden);
  wrap.input = box; wrap.valueInput = hidden;
  return wrap;
}

export const originOf = (s) => (s && s.a && s.a.origin) || (s && s.a && (s.a.ibsKey || s.a.method === 'IBS') ? 'IBS' : 'MANUAL');
const ORIGIN_SHORT = { EIOS: 'EIOS', IBS: 'IBS', MANUAL: '', CONNECTOR: 'API', IMPORT: 'CSV' };
export function originBadge(s, { showManual = false } = {}) {
  const o = originOf(s); const txt = ORIGIN_SHORT[o];
  if (!txt && !showManual) return null;
  return h('span', { class: 'badge origin o-' + o.toLowerCase(), title: optLabel('origin', o) }, txt || optLabel('origin', o));
}
export function kv(label, value) { return h('div', { class: 'kv' }, h('div', { class: 'k' }, label), h('div', { class: 'v' }, value === '' || value === null || value === undefined ? h('span', { class: 'muted' }, '—') : value)); }
export function section(title, ...children) { return h('section', { class: 'card' }, title ? h('h3', null, title) : null, ...children); }

// Small SVG charts (no external library)
export function barChart(items, { max, labelWidth = 150, unit = '' } = {}) {
  const m = max || Math.max(1, ...items.map(i => i.value));
  return h('div', { class: 'bars', role: 'table' }, items.map(i => h('div', { class: 'bar-row', role: 'row' },
    h('div', { class: 'bar-label', role: 'cell', style: { width: labelWidth + 'px' }, title: i.label }, i.label),
    h('div', { class: 'bar-track', role: 'cell' }, h('div', { class: 'bar-fill ' + (i.cls || ''), style: { width: (i.value ? Math.max(2, (i.value / m) * 100) : 0) + '%' } })),
    h('div', { class: 'bar-val', role: 'cell' }, String(i.value) + unit))));
}
export function lineChart(points, { height = 160 } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const w = 640, pad = 28, maxV = Math.max(1, ...points.map(p => p.value));
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${w} ${height}`); svg.setAttribute('class', 'line-chart'); svg.setAttribute('role', 'img');
  const x = (i) => pad + (i * (w - pad * 2)) / Math.max(1, points.length - 1); const y = (v) => height - pad - (v / maxV) * (height - pad * 2);
  const mk = (tag, attrs) => { const el = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); svg.appendChild(el); return el; };
  mk('line', { x1: pad, x2: w - pad, y1: height - pad, y2: height - pad, class: 'axis' });
  if (points.length) mk('polyline', { points: points.map((p, i) => `${x(i)},${y(p.value)}`).join(' '), class: 'line' });
  points.forEach((p, i) => { const c = mk('circle', { cx: x(i), cy: y(p.value), r: 3, class: 'dot' }); const tt = document.createElementNS(ns, 'title'); tt.textContent = `${p.label}: ${p.value}`; c.appendChild(tt); });
  const step = Math.ceil(points.length / 8);
  points.forEach((p, i) => { if (i % step === 0) { const tx = mk('text', { x: x(i), y: height - 8, class: 'tick', 'text-anchor': 'middle' }); tx.textContent = p.label; } });
  const top = mk('text', { x: 4, y: pad, class: 'tick' }); top.textContent = String(maxV);
  return svg;
}
