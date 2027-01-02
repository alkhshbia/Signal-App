// Email notifications: templates with {{placeholders}}, recipients from user groups, registered users,
// manual contacts and typed addresses; sent through DHIS2 (/api/email/notification), optional DHIS2 inbox copy.
import { get, post, dsGet, dsSet, withLock, APP_URL, API } from './api.js';
const API_BASE = () => API;
import { IDS } from './ids.js';
import { cfg, hazardGroupOf } from './config.js';
import { S, ouLabel, riskAtLeast, isOverdue, stageClock } from './store.js';
import { optLabel as optLabelL, t, getLang } from './i18n.js';
import { fmtDate, fmtDateTime } from './ui.js';
import { addEvents, onWorkflowEvent } from './workflow.js';
import { isHtml, sanitizeHtml, htmlToText, emailHtml } from './views/richtext.js';

export function signalLink(sig) { return APP_URL + '#/signal/' + sig.id; }

// Option labels are rendered in the template's language, not the sender's UI language.
export function placeholders(sig, ctx = {}, l) {
  const a = sig.a || {};
  const optLabel = (set, code) => optLabelL(set, code, l);
  return {
    key: a.key, title: a.title, hazard: optLabel('hazard', a.hazard), hazardGroup: optLabel('hazardGroup', a.hazardGroup), location: ouLabel(sig.orgUnit),
    stage: optLabel('stage', a.stage), risk: optLabel('risk', a.risk) || '—', decision: optLabel('decision', ctx.decision || a.decision) || '—', owner: a.owner || '—',
    onset: fmtDate(a.onset) || '—', detected: fmtDateTime(a.detectedAt) || '—', cases: a.cases || '0', deaths: a.deaths || '0', reason: ctx.reason || '—',
    user: S.me ? S.me.displayName : '', date: fmtDateTime(new Date()), link: signalLink(sig),
    sectors: (a.sectors || '').split(',').filter(Boolean).map(s => optLabel('sector', s)).join(', ') || optLabel('sector', a.leadSector)
  };
}
const escH = (v) => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function render(text, vars, { html = false } = {}) { return String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => vars[k] !== undefined ? (html ? (k === 'link' ? `<a href="${escH(vars[k])}">${escH(vars[k])}</a>` : escH(vars[k])) : vars[k]) : m); }

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
async function usersOfGroup(groupKeyOrId) {
  const id = IDS.userGroups[groupKeyOrId] || groupKeyOrId;
  try { const g = await get(`/userGroups/${id}?fields=users[id,username,displayName,email]`); return g.users || []; } catch { return []; }
}
async function usersByName(names) {
  if (!names.length) return [];
  try { const r = await get(`/users?fields=id,username,displayName,email&filter=username:in:[${names.map(encodeURIComponent).join(',')}]&paging=false`); return r.users || []; } catch { return []; }
}

// Returns { emails:[...], users:[{id,...}], groups:[ids], missing:[names without email] }
export async function resolveRecipients(spec, sig) {
  const users = [];
  for (const g of spec.userGroups || []) users.push(...await usersOfGroup(g));
  const names = [...(spec.users || [])];
  if (spec.includeOwner && sig && sig.a.owner) names.push(sig.a.owner);
  users.push(...await usersByName([...new Set(names)]));
  const byId = new Map(users.map(u => [u.id, u]));
  const emails = new Set(); const missing = [];
  for (const u of byId.values()) { if (u.email && emailRe.test(u.email)) emails.add(u.email.toLowerCase()); else missing.push(u.displayName || u.username); }
  for (const cid of spec.contacts || []) { const c = (cfg().contacts || []).find(x => x.id === cid); if (c && emailRe.test(c.email || '')) emails.add(c.email.toLowerCase()); }
  for (const e of String(spec.emails || '').split(/[,;\s]+/)) if (emailRe.test(e)) emails.add(e.toLowerCase());
  return { emails: [...emails], users: [...byId.values()], groups: (spec.userGroups || []).map(g => IDS.userGroups[g] || g), missing };
}

// Form body (not the URL) so long HTML messages with embedded images are accepted.
export async function sendEmail(emails, subject, message) {
  if (!emails.length) return { sent: 0 };
  const body = new URLSearchParams(); emails.forEach(e => body.append('recipients', e)); body.set('subject', subject); body.set('message', message);
  const r = await fetch(`${API_BASE()}/email/notification`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body });
  if (!r.ok) { let m = 'HTTP ' + r.status; try { const j = await r.json(); m = j.message || m; } catch {} throw new Error(m); }
  return { sent: emails.length };
}
export async function sendInbox(users, subject, text) {
  if (!users.length) return;
  await post('/messageConversations', { subject: subject.slice(0, 255), text, users: users.map(u => ({ id: u.id })) });
}

// Full send: resolve, render, send, log on the signal.
export async function notify(sig, { templateId, subject, body, spec, ctx = {}, inbox = false }) {
  const tpl = (cfg().templates || []).find(x => x.id === templateId);
  const vars = sig ? placeholders(sig, ctx, (tpl && tpl.lang) || getLang()) : {};
  const subj = render(subject ?? (tpl ? tpl.subject : ''), vars);
  const rawBody = body ?? (tpl ? tpl.body : '');
  const html = isHtml(rawBody);
  const rendered = body !== undefined && body !== null ? rawBody : render(rawBody, vars, { html }); // manual bodies are already rendered
  // DHIS2 turns line breaks into <br>, so HTML is sent on one line; the inbox gets a plain-text copy.
  const msg = html ? emailHtml(sanitizeHtml(rendered), { footer: (cfg().emailFooter || 'Signal management · ' + location.host) }).replace(/\r?\n/g, ' ') : rendered;
  const inboxText = html ? htmlToText(rendered) : rendered;
  const rec = await resolveRecipients(spec, sig);
  let status = rec.emails.length ? 'SENT' : 'INBOX_ONLY', error = '';
  if (!rec.emails.length && !(inbox && rec.users.length)) throw new Error(t('noRecipients'));
  try { await sendEmail(rec.emails, subj, msg); } catch (e) { status = 'FAILED'; error = e.message; }
  if (inbox) { try { await sendInbox(rec.users, subj, inboxText); } catch (e) { if (!rec.emails.length) { status = 'FAILED'; error = e.message; } } }
  if (rec.missing.length) error = (error ? error + ' · ' : '') + 'no email address: ' + rec.missing.join(', ');
  if (sig && sig.enrollment) {
    try { await addEvents(sig, [{ stage: 'notification', values: { notTemplate: tpl ? tpl.name : 'custom', notRecipients: [rec.emails.length ? rec.emails.join(', ') : '', inbox && rec.users.length ? `inbox: ${rec.users.map(u => u.username).join(', ')}` : ''].filter(Boolean).join(' | '), notSubject: subj.slice(0, 230), notStatus: status + (error ? ': ' + error : '') } }]); } catch (e) { console.warn('log failed', e); }
  }
  return { status, error, count: rec.emails.length, missing: rec.missing };
}

// Automatic rules (CF / NO-01)
function ruleMatches(rule, trigger, sig, ctx) {
  if (!rule.enabled) return false;
  if (rule.hazardGroups && rule.hazardGroups.length && !rule.hazardGroups.includes(hazardGroupOf(sig.a.hazard))) return false;
  if (rule.minRisk && rule.trigger !== 'HIGH_RISK' && !riskAtLeast(sig.a.risk, rule.minRisk)) return false;
  if (rule.trigger === trigger) return trigger !== 'STAGE' || rule.stage === ctx.to;
  if (rule.trigger === 'HIGH_RISK' && trigger === 'DECISION') return riskAtLeast(sig.a.risk, rule.minRisk || 'HIGH');
  return false;
}
async function auto(trigger, sig, ctx) {
  const c = cfg(); if (!c.autoNotify) return;
  for (const rule of c.rules || []) {
    if (!ruleMatches(rule, trigger, sig, ctx)) continue;
    try { await notify(sig, { templateId: rule.templateId, spec: rule, ctx, inbox: rule.inbox }); }
    catch (e) { console.warn('rule', rule.id, e.message); }
  }
}
onWorkflowEvent(auto);

// Overdue reminders: sent once per stage entry, checked when a coordinator opens the app (no server cron in DHIS2 apps).
// The lock is shared with the task reminders, which keep their state in the same entry.
export async function checkOverdue(signals) { return (await withLock('notify-state', () => overduePass(signals), { owner: S.me.username })).value || 0; }
async function overduePass(signals) {
  const rules = (cfg().rules || []).filter(r => r.enabled && r.trigger === 'OVERDUE');
  if (!rules.length || !cfg().autoNotify) return 0;
  const state = (await dsGet('notify-state', {})) || {};
  let n = 0;
  for (const s of signals) {
    if (!isOverdue(s)) continue;
    const stamp = s.a.stage + '@' + (s.a.stageEnteredAt || s.enrolledAt);
    if (state[s.id] === stamp) continue;
    for (const r of rules) if (ruleMatches(r, 'OVERDUE', s, {})) { try { await notify(s, { templateId: r.templateId, spec: r, ctx: { reason: stageClock(s).remainingH ? `${Math.round(-stageClock(s).remainingH)} h` : '' }, inbox: r.inbox }); } catch (e) { console.warn(e); } }
    state[s.id] = stamp; n++;
    if (n >= 20) break;
  }
  if (n) await dsSet('notify-state', state).catch(e => console.warn('notify-state not saved', e.status));
  return n;
}

export async function smtpConfigured() {
  try { const s = await get('/systemSettings?key=keyEmailHostName'); return !!(s && s.keyEmailHostName); } catch { return null; }
}
