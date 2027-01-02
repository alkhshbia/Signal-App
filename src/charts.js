// SVG charts and maps with inline styling (no CSS variables), so the same element renders on screen, in print/PDF
// and can be rasterised to PNG for Word reports.
import { get } from './api.js';
import { S } from './store.js';

const NS = 'http://www.w3.org/2000/svg';
export const COLORS = { detection: '#c0392b', notification: '#e67e22', response: '#7b3fa0', full: '#1f3a60', ok: '#2e7d32', warn: '#f9a825', bad: '#c62828', na: '#b0bec5', ink: '#263238', muted: '#78909c', grid: '#e0e6eb', primary: '#1565c0', enabler: '#2e7d32', bottleneck: '#1565c0' };
export const PALETTE = ['#1565c0', '#2e7d32', '#e67e22', '#7b3fa0', '#c0392b', '#00838f', '#6d4c41', '#ad1457', '#558b2f', '#283593'];
const FONT = 'font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif';

function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
function svgRoot(w, h, title) { const s = el('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, xmlns: NS, role: 'img', style: 'max-width:100%;height:auto;' + FONT }); if (title) el('title', {}, s).textContent = title; s.dataset.w = w; s.dataset.h = h; return s; }
function text(parent, x, y, str, attrs = {}) { const t = el('text', { x, y, 'font-size': 11, fill: COLORS.ink, ...attrs }, parent); t.textContent = str; return t; }
const trunc = (s, n) => (s = String(s ?? '')).length > n ? s.slice(0, n - 1) + '…' : s;

// Vertical bars. items: [{label, value, color, sub}] ; opts: {pct, height, width, max}
export function vbars(items, { pct = false, height = 230, width = 640, max, title, valueFmt } = {}) {
  const s = svgRoot(width, height, title); const pad = { l: 40, r: 10, t: 22, b: 46 };
  const m = max || (pct ? 100 : Math.max(1, ...items.map(i => i.value || 0)));
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b; const bw = Math.min(90, iw / Math.max(1, items.length) * 0.6);
  for (let g = 0; g <= 4; g++) { const y = pad.t + ih - (g / 4) * ih; el('line', { x1: pad.l, x2: width - pad.r, y1: y, y2: y, stroke: COLORS.grid }, s); text(s, pad.l - 6, y + 4, String(Math.round((m * g) / 4)), { 'text-anchor': 'end', fill: COLORS.muted, 'font-size': 10 }); }
  items.forEach((it, i) => {
    const cx = pad.l + (iw / items.length) * (i + 0.5); const v = it.value; const bh = v === null || v === undefined ? 0 : (v / m) * ih;
    el('rect', { x: cx - bw / 2, y: pad.t + ih - bh, width: bw, height: Math.max(0, bh), fill: it.color || COLORS.primary, rx: 2 }, s);
    text(s, cx, pad.t + ih - bh - 6, v === null || v === undefined ? '—' : (valueFmt ? valueFmt(v, it) : pct ? v + '%' : String(v)), { 'text-anchor': 'middle', 'font-weight': 600, 'font-size': 12 });
    text(s, cx, height - pad.b + 16, trunc(it.label, 22), { 'text-anchor': 'middle' });
    if (it.sub) text(s, cx, height - pad.b + 30, it.sub, { 'text-anchor': 'middle', fill: COLORS.muted, 'font-size': 10 });
  });
  return s;
}

// Horizontal bars. items: [{label, value, color}]
export function hbars(items, { width = 640, rowH = 22, labelW = 260, title, max, valueFmt } = {}) {
  const height = Math.max(40, items.length * rowH + 16); const s = svgRoot(width, height, title);
  const m = max || Math.max(1, ...items.map(i => i.value || 0)); const iw = width - labelW - 50;
  items.forEach((it, i) => {
    const y = 8 + i * rowH;
    text(s, labelW - 8, y + rowH / 2 + 4, trunc(it.label, 52), { 'text-anchor': 'end' });
    const w = it.value ? Math.max(2, (it.value / m) * iw) : 0;
    el('rect', { x: labelW, y: y + 3, width: w, height: rowH - 8, fill: it.color || COLORS.primary, rx: 2 }, s);
    text(s, labelW + w + 6, y + rowH / 2 + 4, valueFmt ? valueFmt(it.value, it) : String(it.value ?? 0), { 'font-weight': 600 });
  });
  return s;
}

// Multi-series line chart. series: [{name, color, points:[{label, value}]}] (labels aligned across series)
export function lines(series, { pct = false, height = 240, width = 640, title, labels } = {}) {
  const s = svgRoot(width, height, title); const pad = { l: 44, r: 16, t: 18, b: 52 };
  const labs = labels || [...new Set(series.flatMap(x => x.points.map(p => p.label)))];
  const m = pct ? 100 : Math.max(1, ...series.flatMap(x => x.points.map(p => p.value || 0)));
  const iw = width - pad.l - pad.r, ih = height - pad.t - pad.b;
  const X = (i) => pad.l + (labs.length === 1 ? iw / 2 : (i * iw) / (labs.length - 1)); const Y = (v) => pad.t + ih - (v / m) * ih;
  for (let g = 0; g <= 4; g++) { const y = pad.t + ih - (g / 4) * ih; el('line', { x1: pad.l, x2: width - pad.r, y1: y, y2: y, stroke: COLORS.grid }, s); text(s, pad.l - 6, y + 4, Math.round((m * g) / 4) + (pct ? '%' : ''), { 'text-anchor': 'end', fill: COLORS.muted, 'font-size': 10 }); }
  const step = Math.ceil(labs.length / 10);
  labs.forEach((l, i) => { if (i % step === 0) text(s, X(i), pad.t + ih + 16, trunc(l, 12), { 'text-anchor': 'middle', fill: COLORS.muted, 'font-size': 10 }); });
  for (const ser of series) {
    const pts = labs.map((l, i) => { const p = ser.points.find(q => q.label === l); return p && p.value !== null && p.value !== undefined ? [X(i), Y(p.value), p.value] : null; });
    const d = pts.filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    if (d) el('path', { d, fill: 'none', stroke: ser.color, 'stroke-width': 2.2 }, s);
    for (const p of pts.filter(Boolean)) { el('circle', { cx: p[0], cy: p[1], r: 3.5, fill: ser.color }, s); if (labs.length <= 8) text(s, p[0], p[1] - 8, p[2] + (pct ? '%' : ''), { 'text-anchor': 'middle', fill: ser.color, 'font-size': 10, 'font-weight': 600 }); }
  }
  let lx = pad.l; const ly = height - 12;
  for (const ser of series) { el('circle', { cx: lx + 5, cy: ly - 4, r: 5, fill: ser.color }, s); const tt = text(s, lx + 14, ly, ser.name, { 'font-size': 11 }); lx += 24 + ser.name.length * 6.5; }
  return s;
}

export function sparkline(values, { color = COLORS.primary, width = 90, height = 24 } = {}) {
  const s = svgRoot(width, height); const v = values.map(x => x === null || x === undefined ? null : +x); const ok = v.filter(x => x !== null);
  if (ok.length < 2) return s; const mn = Math.min(...ok), mx = Math.max(...ok); const X = i => 3 + (i * (width - 6)) / (v.length - 1); const Y = x => height - 3 - ((x - mn) / ((mx - mn) || 1)) * (height - 6);
  el('path', { d: v.map((x, i) => x === null ? '' : `${i && v[i - 1] !== null ? 'L' : 'M'}${X(i)} ${Y(x)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': 1.8 }, s);
  v.forEach((x, i) => { if (x !== null) el('circle', { cx: X(i), cy: Y(x), r: 2, fill: color }, s); });
  return s;
}

// Donut for small part-of-whole
export function donut(items, { size = 160, title } = {}) {
  const s = svgRoot(size + 170, size, title); const r = size / 2 - 6, cx = size / 2, cy = size / 2; const tot = items.reduce((a, b) => a + (b.value || 0), 0) || 1; let a0 = -Math.PI / 2;
  items.forEach((it, i) => {
    const a1 = a0 + (2 * Math.PI * (it.value || 0)) / tot; if (it.value) {
      const large = a1 - a0 > Math.PI ? 1 : 0; const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1 - 0.0001);
      el('path', { d: `M${cx} ${cy} L${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`, fill: it.color || PALETTE[i % PALETTE.length], stroke: '#fff', 'stroke-width': 1.5 }, s);
    } a0 = a1;
    el('rect', { x: size + 10, y: 10 + i * 20, width: 12, height: 12, fill: it.color || PALETTE[i % PALETTE.length], rx: 2 }, s);
    text(s, size + 28, 20 + i * 20, `${trunc(it.label, 20)} (${it.value || 0})`);
  });
  el('circle', { cx, cy, r: r * 0.55, fill: '#fff' }, s); text(s, cx, cy + 6, String(items.reduce((a, b) => a + (b.value || 0), 0)), { 'text-anchor': 'middle', 'font-size': 18, 'font-weight': 700 });
  return s;
}

// ---- Geography ----
let geoCache = null;
export async function loadGeo() {
  if (geoCache) return geoCache;
  const r = await get('/organisationUnits?fields=id,level,geometry&filter=level:in:[1,2,3,4]&paging=false');
  geoCache = new Map(r.organisationUnits.filter(o => o.geometry).map(o => [o.id, o]));
  return geoCache;
}
export function centroid(geom) {
  if (!geom) return null;
  if (geom.type === 'Point') return [geom.coordinates[1], geom.coordinates[0]];
  const pts = []; const walk = (c) => { if (typeof c[0] === 'number') pts.push(c); else c.forEach(walk); }; walk(geom.coordinates);
  if (!pts.length) return null; return [pts.reduce((s, p) => s + p[1], 0) / pts.length, pts.reduce((s, p) => s + p[0], 0) / pts.length];
}
// Sequential colour scale (light -> dark)
export function scaleColor(v, max, hue = 'blue') {
  if (v === null || v === undefined || isNaN(v)) return '#eceff1';
  const ramps = { blue: ['#e3f2fd', '#90caf9', '#42a5f5', '#1e88e5', '#0d47a1'], red: ['#ffebee', '#ef9a9a', '#e57373', '#e53935', '#b71c1c'], green: ['#e8f5e9', '#a5d6a7', '#66bb6a', '#43a047', '#1b5e20'], rag: ['#c62828', '#ef6c00', '#f9a825', '#7cb342', '#2e7d32'] };
  const r = ramps[hue] || ramps.blue; const i = max ? Math.min(r.length - 1, Math.floor((v / max) * (r.length - 0.0001))) : 0; return r[Math.max(0, i)];
}
// Choropleth + markers. values: Map(ouId -> number) at `level`; markers: [{ou, color, r, label}]
export function mapSvg(geo, { level = 2, values = new Map(), max, hue = 'blue', fmt = (v) => String(v), markers = [], width = 640, height = 440, title, legendTitle, labels = true } = {}) {
  const s = svgRoot(width, height, title);
  const polys = [...geo.values()].filter(o => o.level === level && o.geometry && o.geometry.type !== 'Point');
  const all = []; const walk = (c) => { if (typeof c[0] === 'number') all.push(c); else c.forEach(walk); };
  for (const o of polys) walk(o.geometry.coordinates);
  if (!all.length) { text(s, 20, 30, 'No boundaries available'); return s; }
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of all) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const k = Math.cos(((minY + maxY) / 2) * Math.PI / 180); const pad = 16, lw = 150;
  const sc = Math.min((width - lw - pad * 2) / ((maxX - minX) * k || 1), (height - pad * 2) / ((maxY - minY) || 1));
  const P = ([x, y]) => [pad + (x - minX) * k * sc, pad + (maxY - y) * sc];
  const ring = (r) => r.map((p, i) => (i ? 'L' : 'M') + P(p).map(n => n.toFixed(1)).join(' ')).join(' ') + 'Z';
  const pathOf = (g) => g.type === 'Polygon' ? g.coordinates.map(ring).join(' ') : g.type === 'MultiPolygon' ? g.coordinates.map(pg => pg.map(ring).join(' ')).join(' ') : '';
  const m = max || Math.max(1, ...[...values.values()].filter(v => v !== null && !isNaN(v)));
  for (const o of polys) {
    const v = values.has(o.id) ? values.get(o.id) : null;
    const p = el('path', { d: pathOf(o.geometry), fill: scaleColor(v, m, hue), stroke: '#ffffff', 'stroke-width': 1.2 }, s);
    el('title', {}, p).textContent = `${(S.ous.get(o.id) || {}).displayName || o.id}: ${v === null ? '—' : fmt(v)}`;
  }
  // Labels; small areas (e.g. a capital city) get a callout with a leader line so their value stays readable.
  const bboxPx = (g) => { const pts = []; const w = (c) => { if (typeof c[0] === 'number') pts.push(P(c)); else c.forEach(w); }; w(g.coordinates); const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), maxX: Math.max(...xs) }; };
  let callouts = 0;
  if (labels) for (const o of polys) { const c = centroid(o.geometry); if (!c) continue; let [x, y] = P([c[1], c[0]]); const v = values.has(o.id) ? values.get(o.id) : null;
    const bb = bboxPx(o.geometry); const nm = trunc((S.ous.get(o.id) || {}).displayName || '', 18);
    if (bb.w < 40 && bb.h < 40) { const lx2 = Math.min(width - lw - 10, bb.maxX + 40), ly2 = 24 + callouts++ * 30; el('line', { x1: x, y1: y, x2: lx2 - 3, y2: ly2 - 4, stroke: '#546e7a', 'stroke-width': 1 }, s); text(s, lx2, ly2, nm + (v !== null ? ': ' + fmt(v) : ''), { 'font-size': 10, 'font-weight': 700, fill: '#102027' }); continue; }
    text(s, x, y, nm, { 'text-anchor': 'middle', 'font-size': 10, fill: '#102027', stroke: '#ffffff', 'stroke-width': 3, 'paint-order': 'stroke' });
    if (v !== null) text(s, x, y + 12, fmt(v), { 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#102027', stroke: '#ffffff', 'stroke-width': 3, 'paint-order': 'stroke' }); }
  for (const mk of markers) {
    let ou = mk.ou, g = geo.get(ou); while (!g && S.ous.get(ou) && S.ous.get(ou).parent) { ou = S.ous.get(ou).parent.id; g = geo.get(ou); }
    const c = g && centroid(g.geometry); if (!c) continue; const [x, y] = P([c[1], c[0]]);
    const ci = el('circle', { cx: x, cy: y, r: mk.r || 5, fill: mk.color || COLORS.bad, 'fill-opacity': 0.85, stroke: '#fff', 'stroke-width': 1.2 }, s);
    if (mk.label) el('title', {}, ci).textContent = mk.label;
  }
  // legend
  const lx = width - lw + 8; if (legendTitle) text(s, lx, 24, legendTitle, { 'font-weight': 600 });
  const ints = [...values.values()].every(v => Number.isInteger(v)) && m <= 5 && m >= 1;
  if (ints) { for (let i = 1; i <= m; i++) { el('rect', { x: lx, y: 34 + (i - 1) * 20, width: 16, height: 14, fill: scaleColor(i - 0.5, m, hue) }, s); text(s, lx + 22, 45 + (i - 1) * 20, fmt(i), { 'font-size': 10 }); } }
  else for (let i = 0; i < 5; i++) { const lo = (m * i) / 5, hi = (m * (i + 1)) / 5; el('rect', { x: lx, y: 34 + i * 20, width: 16, height: 14, fill: scaleColor((m * (i + 0.5)) / 5, m, hue) }, s); text(s, lx + 22, 45 + i * 20, `${fmt(Math.round(lo * 10) / 10)} – ${fmt(Math.round(hi * 10) / 10)}`, { 'font-size': 10 }); }
  const ny = 34 + (ints ? m : 5) * 20; el('rect', { x: lx, y: ny, width: 16, height: 14, fill: '#eceff1' }, s); text(s, lx + 22, ny + 11, '0 / —', { 'font-size': 10 });
  return s;
}

// Rasterise any SVG produced above (inline styles) to a PNG data URL; used by Word export.
export function svgToPng(svg, scale = 2) {
  return new Promise((resolve, reject) => {
    const w = +svg.dataset.w || svg.viewBox.baseVal.width || 640, hgt = +svg.dataset.h || svg.viewBox.baseVal.height || 300;
    const clone = svg.cloneNode(true); clone.setAttribute('width', w); clone.setAttribute('height', hgt); clone.removeAttribute('style'); clone.setAttribute('style', FONT);
    const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    const img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = w * scale; c.height = hgt * scale; const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); resolve({ dataUrl: c.toDataURL('image/png'), w, h: hgt }); };
    img.onerror = reject; img.src = src;
  });
}
