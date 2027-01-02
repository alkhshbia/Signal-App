// Minimal DOM helpers (no framework, nothing loaded from the internet).
import { t, getLang } from './i18n.js';

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  appendAll(el, children);
  return el;
}
function appendAll(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function mount(el, ...children) { clear(el); appendAll(el, children); return el; }

// ---- Time: stored in UTC, shown in the configured zone ----
let TZ = 'UTC';
export function setTimeZone(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); TZ = tz; } catch { TZ = 'UTC'; } }
export function getTimeZone() { return TZ; }
export function parseUtc(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  let s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00';
  if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const d = new Date(s);
  return isNaN(d) ? null : d;
}
export function utcStamp(d = new Date()) { return d.toISOString().slice(0, 23); }
export function fmtDate(v) {
  const d = parseUtc(v); if (!d) return '';
  return new Intl.DateTimeFormat(getLang(), { timeZone: TZ, year: 'numeric', month: 'short', day: '2-digit' }).format(d);
}
export function fmtDateTime(v) {
  const d = parseUtc(v); if (!d) return '';
  return new Intl.DateTimeFormat(getLang(), { timeZone: TZ, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d);
}
export function localDateInput(v) { // yyyy-mm-dd in display zone
  const d = parseUtc(v) || new Date();
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return p;
}
export function fmtDuration(hours) {
  if (hours === null || hours === undefined || isNaN(hours)) return '';
  const neg = hours < 0; const a = Math.abs(hours);
  const s = a >= 48 ? `${Math.round(a / 24)} ${t('days')}` : a >= 1 ? `${Math.round(a)} ${t('hours')}` : `${Math.round(a * 60)} ${t('minutes')}`;
  return neg ? '-' + s : s;
}

// ---- Feedback ----
let toastHost;
export function toast(msg, kind = 'ok', ms = 4000) {
  if (!toastHost) { toastHost = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastHost); }
  const close = h('button', { class: 'toast-x', 'aria-label': t('close'), onclick: () => el.remove() }, '×');
  const el = h('div', { class: 'toast toast-' + kind }, h('span', null, msg), close);
  toastHost.appendChild(el);
  if (kind !== 'error') setTimeout(() => el.remove(), ms);
}

// Modal with unsaved-change protection. onSubmit returns false to keep open.
export function modal({ title, body, submitLabel, onSubmit, danger = false, wide = false, cancelLabel }) {
  let dirty = false;
  const form = h('form', { class: 'modal-body', novalidate: true });
  form.addEventListener('input', () => { dirty = true; });
  if (body) appendAll(form, [body]);
  const err = h('div', { class: 'form-error', role: 'alert' });
  const submit = h('button', { type: 'submit', class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary') }, submitLabel || t('save'));
  const tryClose = () => { if (dirty && !confirm(t('discardChanges'))) return; overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); tryClose(); } };
  const overlay = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === overlay) tryClose(); } },
    h('div', { class: 'modal' + (wide ? ' modal-wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('close'), onclick: tryClose }, '×')),
      form,
      h('div', { class: 'modal-foot' }, err, h('button', { type: 'button', class: 'btn', onclick: tryClose }, cancelLabel || t('cancel')), onSubmit ? submit : null)));
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    submit.disabled = true; submit.classList.add('busy');
    try { const r = await onSubmit(form, (m) => { err.textContent = m; }); if (r !== false) { overlay.remove(); document.removeEventListener('keydown', onKey); } }
    catch (ex) { err.textContent = ex.message || String(ex); }
    finally { submit.disabled = false; submit.classList.remove('busy'); }
  });
  submit.addEventListener('click', () => form.requestSubmit());
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  const first = form.querySelector('input,select,textarea'); if (first) setTimeout(() => { if (!form.contains(document.activeElement)) first.focus(); }, 30); // not while the user is already typing
  return overlay;
}

// ---- Form fields ----
export function field(label, input, { required = false, hint, name } = {}) {
  const id = 'f_' + Math.random().toString(36).slice(2, 9);
  // Composite controls (e.g. the location picker) expose their focusable input as .input
  const ctl = input.input || input;
  ctl.id = ctl.id || id; if (name) ctl.name = name;
  if (required) ctl.setAttribute('data-required', '1');
  return h('div', { class: 'field' }, h('label', { for: ctl.id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null), input, hint ? h('div', { class: 'hint' }, hint) : null);
}
export function select(name, options, value, { empty = true, multiple = false } = {}) {
  const s = h('select', { name, multiple });
  if (empty && !multiple) s.appendChild(h('option', { value: '' }, '—'));
  for (const o of options) {
    const opt = h('option', { value: o.value }, o.label);
    if (multiple ? (value || []).includes(o.value) : String(value ?? '') === String(o.value)) opt.selected = true;
    s.appendChild(opt);
  }
  return s;
}
export function input(name, value = '', type = 'text', extra = {}) { return h('input', { name, type, value: value ?? '', ...extra }); }
export function textarea(name, value = '', rows = 3) { const el = h('textarea', { name, rows }); el.value = value || ''; return el; }
export function checkbox(name, checked) { const el = h('input', { type: 'checkbox', name }); el.checked = !!checked; return el; }
export function yesNo(name, value) { return select(name, [{ value: 'true', label: t('yes') }, { value: 'false', label: t('no') }], value === undefined || value === null ? '' : String(value)); }

export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.multiple) out[el.name] = [...el.selectedOptions].map(o => o.value);
    else out[el.name] = el.value.trim();
  }
  return out;
}
export function missingRequired(form) {
  const miss = [];
  for (const el of form.querySelectorAll('[data-required]')) {
    const empty = el.multiple ? el.selectedOptions.length === 0 : !String(el.value || '').trim();
    el.classList.toggle('invalid', empty);
    if (empty) { const lab = form.querySelector(`label[for="${el.id}"]`); miss.push(lab ? lab.firstChild.textContent : el.name); }
  }
  return miss;
}

export function badge(text, kind = '') { return h('span', { class: 'badge ' + kind }, text); }
export function emptyState(text) { return h('div', { class: 'empty' }, text); }
export function download(filename, content, type = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + content], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.appendChild(a); a.click(); a.remove();
}
export function csvEscape(v) { const s = String(v ?? ''); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
