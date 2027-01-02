// Visual timeline: (1) 7-1-7 axis with milestones, early response actions and target windows; (2) activity feed grouped by day.
import { h, fmtDate, fmtDateTime, localDateInput } from '../ui.js';
import { t, optLabel } from '../i18n.js';
import { section } from '../components.js';
import { compute717, eraLabel, daysBetween, dayOf } from '../s717.js';
import { rec717 } from '../era-record.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, a = {}, p) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (p) p.appendChild(e); return e; };

export function axis717(sig) {
  const k = compute717(sig, rec717(sig));
  const pts = [['emergence', k.emergence, '#455a64'], ['detection', k.detection, '#c0392b'], ['notification', k.notification, '#e67e22'], ...k.eras.filter(e => e.state === 'ACHIEVED').map(e => ['era' + e.n, e.date, '#7b3fa0']), ['completion', k.completion, '#1f3a60']].filter(p => p[1]);
  if (!pts.length) return h('p', { class: 'muted' }, t('noMilestones'));
  const start = pts.map(p => p[1]).sort()[0]; const today = localDateInput();
  const endCand = [today, ...pts.map(p => p[1])].sort().slice(-1)[0];
  const span = Math.max(8, daysBetween(start, endCand) + 1); const W = 900, H = 210, L = 70, R = 30, Y = 92;
  const X = (d) => L + (daysBetween(start, d) / span) * (W - L - R);
  const s = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, width: '100%', role: 'img', style: 'font-family:system-ui,sans-serif;max-width:100%' });
  const win = (from, days, color, label, row) => { if (!from) return; const x0 = X(from), x1 = X(new Date(Date.UTC(...from.split('-').map((n, i) => i === 1 ? n - 1 : +n)) + days * 864e5).toISOString().slice(0, 10)); svgEl('rect', { x: x0, y: Y - 34 + row * 12, width: Math.max(2, x1 - x0), height: 8, fill: color, opacity: 0.25, rx: 3 }, s); const tx = svgEl('text', { x: x0 + 3, y: Y - 37 + row * 12, 'font-size': 9, fill: color }, s); tx.textContent = label; };
  win(k.emergence, 7, '#c0392b', t('detection7'), 0); win(k.detection, 1, '#e67e22', t('notification1'), 1); win(k.notification, 7, '#7b3fa0', t('response7'), 2);
  svgEl('line', { x1: L, x2: W - R, y1: Y, y2: Y, stroke: '#90a4ae', 'stroke-width': 2 }, s);
  const step = span > 60 ? 14 : span > 21 ? 7 : span > 10 ? 2 : 1;
  for (let d = 0; d <= span; d += step) { const x = L + (d / span) * (W - L - R); svgEl('line', { x1: x, x2: x, y1: Y - 4, y2: Y + 4, stroke: '#90a4ae' }, s); const tx = svgEl('text', { x, y: Y + 18, 'font-size': 9, fill: '#78909c', 'text-anchor': 'middle' }, s); tx.textContent = 'D' + d; }
  if (today >= start) { const xt = X(today); svgEl('line', { x1: xt, x2: xt, y1: Y - 44, y2: Y + 26, stroke: '#1565c0', 'stroke-dasharray': '3 3' }, s); const tt = svgEl('text', { x: xt + 3, y: Y + 34, 'font-size': 9, fill: '#1565c0' }, s); tt.textContent = t('today'); }
  // Group same-day early response actions into one marker ("ERA 1, 2, 4–7")
  const groups = []; for (const p of pts) { const isEra = p[0].startsWith('era'); const g = isEra && groups.find(x => x.era && x.d === p[1]); if (g) g.ns.push(+p[0].slice(3)); else groups.push({ key: p[0], d: p[1], color: p[2], era: isEra, ns: isEra ? [+p[0].slice(3)] : [] }); }
  const rng = (ns) => { ns.sort((a, b) => a - b); const out = []; for (let i = 0; i < ns.length; i++) { let j = i; while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++; out.push(j > i + 1 ? `${ns[i]}–${ns[j]}` : j === i + 1 ? `${ns[i]}, ${ns[j]}` : `${ns[i]}`); i = j; } return out.join(', '); };
  const used = {};
  const name = (k) => t(k === 'completion' ? 'responseDone' : k === 'detection' ? 'detected' : k === 'notification' ? 'notified' : k);
  groups.forEach((g) => {
    const x = X(g.d); const slot = (used[g.d] = (used[g.d] || 0) + 1) - 1;
    const c = svgEl('circle', { cx: x, cy: Y, r: g.era ? 5 : 7, fill: g.color, stroke: '#fff', 'stroke-width': 2 }, s);
    const label = g.era ? 'ERA ' + rng(g.ns) : name(g.key);
    svgEl('title', {}, c).textContent = g.era ? `${g.ns.map(n => 'ERA' + n + ' ' + eraLabel(n)).join('\n')}: ${fmtDate(g.d)}` : `${label}: ${fmtDate(g.d)}`;
    const ty = Y + 44 + slot * 14;
    svgEl('line', { x1: x, x2: x, y1: Y + 7, y2: ty - 10, stroke: g.color, opacity: 0.4 }, s);
    const anchor = x < L + 40 ? 'start' : x > W - R - 40 ? 'end' : 'middle';
    const tx = svgEl('text', { x, y: ty, 'font-size': 10, fill: g.color, 'text-anchor': anchor, 'font-weight': 600 }, s); tx.textContent = label;
  });
  return s;
}

const CAT = (e) => {
  if (e.stage === 'log') { const a = e.v.logAction || ''; if (/^(TRIAGE|VERIF|RISK|QIRA|EARLY|ADVANCE)/.test(a) || (e.v.logFrom !== e.v.logTo && e.v.logTo)) return 'stage'; if (/MILESTONE|ERA_|REVIEW/.test(a)) return 's717'; if (/^ACTION_/.test(a)) return 'action'; if (/BE_|CA_/.test(a)) return 'review'; if (/ENRICH/.test(a)) return 'enrich'; if (/LINK|DUPLICATE|SOURCE/.test(a)) return 'link'; return 'other'; }
  return { risk: 'risk', notification: 'notify', enrichment: 'enrich', action: 'action', bottleneck: 'review', corrective: 'review', sourceReport: 'link', triage: 'stage', verification: 'stage', closure: 'stage' }[e.stage] || null;
};
const ICON = { stage: '➜', risk: '△', notify: '✉', enrich: '✨', action: '✔', s717: '⏱', review: '◆', link: '🔗', other: '•' };
let filter = new Set(['stage', 'risk', 'notify', 'enrich', 'action', 's717', 'review', 'link', 'other']);

export function timelineView(sig) {
  const feed = h('div');
  const items = (sig.events || []).filter(e => e.stage === 'log' || ['risk', 'notification', 'enrichment', 'action'].includes(e.stage)).map(e => {
    const cat = CAT(e); if (!cat) return null;
    let title, detail;
    if (e.stage === 'log') { title = h('span', null, h('strong', null, e.v.logAction), e.v.logFrom !== e.v.logTo && e.v.logTo ? [' · ', optLabel('stage', e.v.logFrom) || '∅', ' → ', optLabel('stage', e.v.logTo)] : null); detail = e.v.logReason; }
    else if (e.stage === 'risk') { title = h('span', null, h('strong', null, t('riskAssessment')), ' · ', optLabel('raTool', e.v.raTool), ' · ', optLabel('risk', e.v.raDecided)); detail = e.v.raJustification; }
    else if (e.stage === 'notification') { title = h('span', null, h('strong', null, '✉ ' + (e.v.notSubject || '')), ' · ', e.v.notStatus || ''); detail = e.v.notRecipients; }
    else if (e.stage === 'enrichment') { title = h('span', null, h('strong', null, t('enrichment')), ' · ', e.v.enrModel || t('noAi')); detail = e.v.enrQuery; }
    else if (e.stage === 'action') { title = h('span', null, h('strong', null, optLabel('actionType', e.v.actType)), ' · ', optLabel('actionStatus', e.v.actStatus)); detail = e.v.actDescription; }
    return { cat, at: e.createdAt || e.occurredAt, who: e.v.logUser || (e.createdBy || {}).username || '', title, detail };
  }).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const draw = () => {
    feed.innerHTML = ''; let day = null; let ol = null;
    for (const it of items.filter(i => filter.has(i.cat))) {
      const d = dayOf(it.at); if (d !== day) { day = d; feed.appendChild(h('div', { class: 'tl-day' }, fmtDate(d))); ol = h('ol', { class: 'tl2' }); feed.appendChild(ol); }
      ol.appendChild(h('li', { class: 'tl-' + it.cat }, h('span', { class: 'tl-dot' }, ICON[it.cat]), h('div', { class: 'tl-card' }, h('div', { class: 'tl-head' }, it.title, h('span', { class: 'tl-time' }, fmtDateTime(it.at).split(', ').slice(-1)[0] + (it.who ? ' · ' + it.who : ''))), it.detail ? h('div', { class: 'sub' }, it.detail) : null)));
    }
    if (!feed.children.length) feed.appendChild(h('p', { class: 'muted' }, '—'));
  };
  const chips = h('div', { class: 'chips' }, Object.keys(ICON).map(c => { const b = h('button', { class: 'chip-btn tl-' + c + (filter.has(c) ? ' on' : ''), onclick: () => { filter.has(c) ? filter.delete(c) : filter.add(c); b.classList.toggle('on'); draw(); } }, ICON[c] + ' ' + t('tl_' + c)); return b; }));
  draw();
  return h('div', null, section(t('timeline717'), axis717(sig), h('p', { class: 'sub' }, t('timeline717Help'))), section(t('activity'), chips, feed));
}
