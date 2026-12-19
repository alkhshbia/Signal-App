// Email notifications: templates with {{placeholders}}, recipients from user groups, registered users,
// manual contacts and typed addresses; sent through DHIS2 (/api/email/notification), optional DHIS2 inbox copy.
import i18n from '@dhis2/d2-i18n';
import {
  renderTemplate,
  sendEmail,
  sendInbox,
  smtpConfigured,
  emailRe,
  usersOfGroup as usersOfGroupById,
  usersByName,
  isHtml,
  sanitizeHtml,
  htmlToText,
  emailHtml,
} from 'dhis2-notify';
import { dsGet, dsSet, CONTEXT, withDataStoreLock } from './api.js';
import { cfg, hazardGroupOf } from './config.js';
import { IDS } from './ids.js';
import { currentLanguage } from './language.js'
import { optLabel as optLabelL } from './options.js';
import { S, ouLabel, riskAtLeast, isOverdue, stageClock } from './store.js';
import { fmtDate, fmtDateTime } from './time.js';
import { addEvents, onWorkflowEvent } from './workflow.js';

export { sendEmail, sendInbox, smtpConfigured };

// NO-03: links are built from the DHIS2 server base URL, not from the page the sender happens to use.
export function serverBase(context = CONTEXT, here = globalThis.location ? globalThis.location.href : 'http://localhost/') {
  try { return new URL(context || '/', here).href.replace(/\/+$/, ''); } catch { return String(context || '').replace(/\/+$/, ''); }
}
export function signalLink(sig, base = serverBase()) { return `${base}/api/apps/signal-management/index.html#/signal/${sig.id}`; }

// R-16: confidential signals only reach cleared roles, and the message carries the key and a link only.
export const CLEARED_GROUPS = ['triage', 'assessors', 'managers'];
export const isConfidential = (sig) => !!sig && (sig.a || {}).confidentiality === 'CONFIDENTIAL';
const isClearedGroup = (g) => CLEARED_GROUPS.includes(g) || CLEARED_GROUPS.some(k => IDS.userGroups[k] === g);
/** Named DHIS2 users (assignees, owner) stay: the link only opens for users with access. External contacts and typed addresses are removed. */
export function confidentialSpec(spec) {
  const groups = (spec.userGroups || []).filter(isClearedGroup);
  return { userGroups: groups, users: [...(spec.users || [])], contacts: [], emails: '', includeOwner: !!spec.includeOwner };
}
/** What confidentialSpec removes, so the sender can be told (never silent). */
export function confidentialRemovals(spec = {}) {
  const emails = String(spec.emails || '').split(/[,;\s]+/).filter(Boolean);
  return {
    groups: (spec.userGroups || []).filter(g => !isClearedGroup(g)).length,
    contacts: (spec.contacts || []).length,
    emails: emails.length,
  };
}
export function confidentialMessage(sig) {
  const key = (sig.a || {}).key || '';
  return {
    subject: i18n.t('[Signal {{key}}] Confidential signal update', { key, interpolation: { escapeValue: false } }),
    body: i18n.t('A confidential signal ({{key}}) needs your attention. Open it in DHIS2 to see the details:', { key, interpolation: { escapeValue: false } }) + '\n' + signalLink(sig),
  };
}
/** What the notification log stores: counts and group names, never addresses (R-16). */
export function recipientSummary(rec, inbox) {
  const parts = [`${rec.emails.length} email`];
  if (rec.groups.length) {parts.push('groups: ' + rec.groups.map(g => Object.keys(IDS.userGroups).find(k => IDS.userGroups[k] === g) || g).join(', '));}
  if (inbox && rec.users.length) {parts.push(`inbox: ${rec.users.length}`);}
  return parts.join(' | ');
}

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
export function render(text, vars, opts) { return renderTemplate(text, vars, opts); }

async function usersOfGroup(groupKeyOrId) {
  const id = IDS.userGroups[groupKeyOrId] || groupKeyOrId;
  return usersOfGroupById(id);
}

// Returns { emails:[...], users:[{id,...}], groups:[ids], missing:[names without email] }
export async function resolveRecipients(spec, sig) {
  const users = [];
  for (const g of spec.userGroups || []) {users.push(...await usersOfGroup(g));}
  const names = [...(spec.users || [])];
  if (spec.includeOwner && sig && sig.a.owner) {names.push(sig.a.owner);}
  users.push(...await usersByName([...new Set(names)]));
  const byId = new Map(users.map(u => [u.id, u]));
  const emails = new Set(); const missing = [];
  for (const u of byId.values()) { if (u.email && emailRe.test(u.email)) {emails.add(u.email.toLowerCase());} else {missing.push(u.displayName || u.username);} }
  for (const cid of spec.contacts || []) { const c = (cfg().contacts || []).find(x => x.id === cid); if (c && emailRe.test(c.email || '')) {emails.add(c.email.toLowerCase());} }
  for (const e of String(spec.emails || '').split(/[,;\s]+/)) {if (emailRe.test(e)) {emails.add(e.toLowerCase());}}
  return { emails: [...emails], users: [...byId.values()], groups: (spec.userGroups || []).map(g => IDS.userGroups[g] || g), missing };
}

// Full send: resolve, render, send, log on the signal.
export async function notify(sig, { templateId, subject, body, spec, ctx = {}, inbox = false }) {
  const confidential = isConfidential(sig);
  const removed = confidential ? confidentialRemovals(spec || {}) : null;
  if (confidential) {
    const m = confidentialMessage(sig);
    subject = m.subject; body = m.body; spec = confidentialSpec(spec || {}); templateId = undefined;
  }
  const tpl = (cfg().templates || []).find(x => x.id === templateId);
  const vars = sig ? placeholders(sig, ctx, (tpl && tpl.lang) || currentLanguage()) : {};
  const subj = render(subject ?? (tpl ? tpl.subject : ''), vars);
  const rawBody = body ?? (tpl ? tpl.body : '');
  const html = isHtml(rawBody);
  const rendered = body !== undefined && body !== null ? rawBody : render(rawBody, vars, { html }); // manual bodies are already rendered
  // DHIS2 turns line breaks into <br>, so HTML is sent on one line; the inbox gets a plain-text copy.
  const msg = html ? emailHtml(sanitizeHtml(rendered), { footer: (cfg().emailFooter || 'Signal management · ' + location.host) }).replace(/\r?\n/g, ' ') : rendered;
  const inboxText = html ? htmlToText(rendered) : rendered;
  const rec = await resolveRecipients(spec, sig);
  let status = rec.emails.length ? 'SENT' : 'INBOX_ONLY', error = '';
  if (!rec.emails.length && !(inbox && rec.users.length)) {throw new Error(i18n.t('Choose at least one recipient.'));}
  // Provider errors may include recipient addresses. Persist only the channel outcome.
  const failures = [];
  if (rec.emails.length) {
    try { await sendEmail(rec.emails, subj, msg); } catch { failures.push('EMAIL'); }
  }
  if (inbox && rec.users.length) {
    try { await sendInbox(rec.users, subj, inboxText); } catch { failures.push('INBOX'); }
  }
  if (failures.length) {
    const channels = Number(rec.emails.length > 0) + Number(Boolean(inbox && rec.users.length));
    status = failures.length === channels ? 'FAILED' : 'PARTIAL';
    error = failures.join(', ');
  }
  if (rec.missing.length) {error = (error ? error + ' · ' : '') + `${rec.missing.length} recipient(s) without an email address`;}
  const removedN = removed ? removed.groups + removed.contacts + removed.emails : 0;
  if (removedN) {error = (error ? error + ' · ' : '') + `confidential: ${removedN} recipient(s) outside cleared roles not sent`;}
  if (sig && sig.enrollment) {
    try { await addEvents(sig, [{ stage: 'notification', values: { notTemplate: tpl ? tpl.name : 'custom', notRecipients: recipientSummary(rec, inbox), notSubject: subj.slice(0, 230), notStatus: status + (error ? ': ' + error : '') } }]); } catch (e) { console.warn('log failed', e); }
  }
  return { status, error, failures, count: rec.emails.length || (inbox ? rec.users.length : 0), missing: rec.missing, confidential, removed };
}

// Automatic rules (CF / NO-01)
function ruleMatches(rule, trigger, sig, ctx) {
  if (!rule.enabled) {return false;}
  if (rule.hazardGroups && rule.hazardGroups.length && !rule.hazardGroups.includes(hazardGroupOf(sig.a.hazard))) {return false;}
  if (rule.minRisk && rule.trigger !== 'HIGH_RISK' && !riskAtLeast(sig.a.risk, rule.minRisk)) {return false;}
  if (rule.trigger === trigger) {return trigger !== 'STAGE' || rule.stage === ctx.to;}
  if (rule.trigger === 'HIGH_RISK' && trigger === 'DECISION') {return riskAtLeast(sig.a.risk, rule.minRisk || 'HIGH');}
  return false;
}
async function auto(trigger, sig, ctx) {
  const c = cfg(); if (!c.autoNotify) {return;}
  for (const rule of c.rules || []) {
    if (!ruleMatches(rule, trigger, sig, ctx)) {continue;}
    try { await notify(sig, { templateId: rule.templateId, spec: rule, ctx, inbox: rule.inbox }); }
    catch (e) { console.warn('rule', rule.id, e.message); }
  }
}
onWorkflowEvent(auto);

// Overdue reminders: sent once per stage entry, checked when a coordinator opens the app (no server cron in DHIS2 apps).
// A dataStore lock (L-02, MASTER-SPEC DATA-04) makes sure two coordinators opening the app at once send each reminder once.
export const OVERDUE_CAP = 20;
export function overdueStamp(s) { return s.a.stage + '@' + (s.a.stageEnteredAt || s.enrolledAt); }
/** Signals that need a reminder now: overdue, not historical, and not yet reminded for this stage entry. */
export function overdueDue(signals, state, overdue = isOverdue) {
  return signals.filter(s => s.a.historical !== 'true' && overdue(s) && state[s.id] !== overdueStamp(s)).slice(0, OVERDUE_CAP);
}
export async function checkOverdue(signals) {
  const rules = (cfg().rules || []).filter(r => r.enabled && r.trigger === 'OVERDUE');
  if (!rules.length || !cfg().autoNotify) {return 0;}
  const { value } = await withDataStoreLock('notify-state', async () => {
    const state = (await dsGet('notify-state', {})) || {};
    const due = overdueDue(signals, state);
    for (const s of due) {
      for (const r of rules) {if (ruleMatches(r, 'OVERDUE', s, {})) { try { await notify(s, { templateId: r.templateId, spec: r, ctx: { reason: stageClock(s).remainingH ? `${Math.round(-stageClock(s).remainingH)} h` : '' }, inbox: r.inbox }); } catch (e) { console.warn(e); } }}
      state[s.id] = overdueStamp(s);
    }
    if (due.length) {await dsSet('notify-state', state);}
    return due.length;
  }, { owner: S.me ? S.me.username : '' });
  return value || 0;
}
