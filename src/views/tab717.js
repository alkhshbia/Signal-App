// 7-1-7 tab on a signal (RTSL BRD: milestones + narratives + audit, seven early response actions, early action review,
// bottlenecks / enablers with Annex A taxonomy and JEE areas, corrective actions immediate / long-term).
import { h, field, select, input, textarea, checkbox, formValues, missingRequired, toast, modal, fmtDate, fmtDateTime, emptyState, badge, localDateInput, utcStamp } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { can, isOpen } from '../store.js';
import { OPTION_CODES } from '../ids.js';
import { kv, section } from '../components.js';
import { saveSingleton, saveEvent, deleteEvent } from '../workflow.js';
import { ERAS, eraLabel, ACTION_TO_ERA, compute717, validateMilestones, taxonomy, categoryLabel, themeOf, JEE_AREAS, daysBetween, dayOf } from '../s717.js';

const opts = (set, codes) => (codes || OPTION_CODES[set]).map(x => ({ value: x, label: optLabel(set, x) }));
export const rec717 = (sig) => ((sig.events || []).filter(e => e.stage === 's717').slice(-1)[0] || { v: {} }).v;
export const k717 = (sig) => compute717(sig, rec717(sig));

// Derived attributes from the ERAs: response start = earliest completed ERA, response done = completion milestone.
export function responseAttrs(sig, recValues) {
  const k = compute717(sig, recValues);
  const at = (d) => d ? d + 'T12:00:00.000' : '';
  return { responseStartAt: at(k.initiation), responseDoneAt: at(k.completion) };
}
// Set an ERA automatically (risk assessment -> ERA2, completed action -> mapped ERA) when it is still "not yet done".
export async function autoEra(sig, n, date, why) {
  const rec = rec717(sig);
  if (rec['era' + n + 'Status'] === 'DONE' || rec['era' + n + 'Status'] === 'NA') return sig;
  const values = { ['era' + n + 'Status']: 'DONE', ['era' + n + 'Date']: date || localDateInput() };
  const merged = { ...rec, ...values };
  return saveSingleton(sig, 's717', values, { attrs: responseAttrs(sig, merged), logAction: 'ERA_AUTO', logReason: `ERA${n} ${eraLabel(n, true)} = ${values['era' + n + 'Date']} (${why})` });
}

const STATUS_TXT = { met: () => '✓ ' + t('met'), missed: () => '✕ ' + t('missed'), pending: () => '… ' + t('notReached'), na: () => '—', historical: () => t('historical'), invalid: () => '⚠ ' + t('invalidData') };
export function mark717(st) { return h('span', { class: 'badge m-' + st }, (STATUS_TXT[st] || STATUS_TXT.na)()); }

export function tab717(sig, root, refresh) {
  const rec = rec717(sig); const k = compute717(sig, rec);
  const edit = can('assess') || can('action') || can('triage');
  const bes = (sig.events || []).filter(e => e.stage === 'bottleneck');
  const cas = (sig.events || []).filter(e => e.stage === 'corrective');
  const hist = (sig.events || []).filter(e => e.stage === 'log' && ['MILESTONE', 'ERA_UPDATE', 'ERA_AUTO', 'REVIEW_UPDATE'].includes(e.v.logAction)).reverse();
  const card = (title, st, days, target, unit) => h('div', { class: 'k717 k-' + st }, h('div', { class: 'k717-t' }, title), h('div', { class: 'k717-v' }, days === null || days === undefined ? '—' : `${days} ${days === 1 ? t('day') : t('days')}`), h('div', { class: 'k717-s' }, `${t('target')} ≤ ${target} ${unit}`, ' ', mark717(st)));
  const issues = k.issues.map(i => t('issue_' + i.split(':')[0], { n: i.split(':')[1] || '' }));
  return h('div', null,
    h('div', { class: 'k717-row' },
      card(t('s717Detection'), k.detection_.status, k.detection_.days, k.detection_.target, t('days')),
      card(t('s717Notification'), k.notification_.status, k.notification_.days, k.notification_.target, t('day')),
      card(t('s717Response'), k.response_.status, k.response_.days, k.response_.target, t('days')),
      h('div', { class: 'k717 k-' + k.full }, h('div', { class: 'k717-t' }, t('full717')), h('div', { class: 'k717-v' }, mark717(k.full)), h('div', { class: 'k717-s' }, k.complete ? '✓ ' + t('dataComplete') : '⚠ ' + t('dataIncomplete')))),
    issues.length ? h('div', { class: 'notice warn' }, '⚠ ' + issues.join(' · ')) : null,
    k.incompleteEras.length && isOpen(sig) ? h('div', { class: 'notice warn' }, t('erasIncomplete', { list: k.incompleteEras.map(n => 'ERA' + n).join(', ') })) : null,
    h('div', { class: 'grid2' },
      h('div', null,
        section(t('milestones'), h('table', { class: 'table compact' },
          h('thead', null, h('tr', null, h('th', null, t('milestone')), h('th', null, t('date')), h('th', null, t('narrative')))),
          h('tbody', null,
            h('tr', null, h('td', null, t('emergence')), h('td', null, fmtDate(k.emergence) || '—'), h('td', { class: 'small' }, rec.msEmergenceNarr || '', rec.msEmergenceSource ? h('div', { class: 'sub' }, t('dateSource') + ': ' + rec.msEmergenceSource) : null)),
            h('tr', null, h('td', null, t('detected')), h('td', null, fmtDate(k.detection) || '—'), h('td', { class: 'small' }, rec.msDetectionNarr || '', rec.msDetectionSource ? h('div', { class: 'sub' }, t('dateSource') + ': ' + rec.msDetectionSource) : null)),
            h('tr', null, h('td', null, t('notified')), h('td', null, fmtDate(k.notification) || '—', h('div', { class: 'sub' }, [rec.notifDistrict ? `${t('district')}: ${fmtDate(rec.notifDistrict)}` : '', rec.notifRegion ? `${t('region')}: ${fmtDate(rec.notifRegion)}` : '', rec.notifNational ? `${t('national')}: ${fmtDate(rec.notifNational)}` : ''].filter(Boolean).join(' · '))), h('td', { class: 'small' }, rec.msNotificationNarr || '')),
            h('tr', null, h('td', null, t('responseDone')), h('td', null, fmtDate(k.completion) || '—'), h('td', { class: 'small' }, rec.msResponseNarr || '')))),
          edit ? h('button', { class: 'btn', onclick: () => milestoneForm(sig, rec, refresh) }, '✎ ' + t('editMilestones')) : null),
        section(t('eraTitle'), h('table', { class: 'table compact era-table' },
          h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, t('action')), h('th', null, t('status')), h('th', null, t('date')), h('th', null, t('daysFromNotif')))),
          h('tbody', null, k.eras.map(e => h('tr', null, h('td', null, 'ERA' + e.n), h('td', null, eraLabel(e.n), e.status === 'NA' && e.reason ? h('div', { class: 'sub' }, t('naRationale') + ': ' + e.reason) : null),
            h('td', null, badge(optLabel('eraStatus', e.status), 'era-' + e.status.toLowerCase())), h('td', null, fmtDate(e.date)), h('td', { class: 'cell ' + ({ met: 'c-met', missed: 'c-missed', notdone: 'c-notdone', na: 'c-na' })[e.cell] }, e.status === 'NA' ? 'N/A' : e.days !== null ? String(e.days) : t('notDone')))))),
          h('p', { class: 'sub' }, t('eraHelp')),
          edit ? h('button', { class: 'btn btn-primary', onclick: () => eraForm(sig, rec, refresh) }, '✎ ' + t('editEras')) : null),
        section(t('reviewAndStatus'), h('div', { class: 'kv-grid' },
          kv(t('reviewHeld'), rec.reviewHeld === 'true' ? t('yes') : rec.reviewHeld === 'false' ? t('no') : '—'), kv(t('reviewDate'), fmtDate(rec.reviewDate)),
          kv(t('eventEnd'), fmtDate(rec.eventEndDate)), kv(t('lastOnset'), fmtDate(rec.lastOnset)), kv(t('casesConfirmed'), rec.casesConfirmed),
          kv(t('eventDuration'), rec.eventEndDate && k.emergence ? `${daysBetween(k.emergence, rec.eventEndDate)} ${t('days')}` : '')),
          edit ? h('button', { class: 'btn', onclick: () => reviewForm(sig, rec, refresh) }, '✎ ' + t('edit')) : null)),
      h('div', null,
        beSection(sig, bes, 'BOTTLENECK', edit, refresh),
        beSection(sig, bes, 'ENABLER', edit, refresh),
        caSection(sig, cas, bes, edit, refresh),
        section(t('milestoneHistory'), hist.length ? h('ul', { class: 'plain small' }, hist.slice(0, 30).map(e => h('li', null, h('span', { class: 'muted' }, fmtDateTime(e.createdAt) + ' · ' + (e.v.logUser || '') + ' · '), e.v.logReason))) : h('p', { class: 'muted' }, '—')))));
}

// ---- Milestones (REQ-MS-01..03) ----
function milestoneForm(sig, rec, refresh) {
  const a = sig.a;
  const em = input('emergence', a.onset || '', 'date', { max: localDateInput() });
  const de = input('detection', dayOf(a.detectedAt) || '', 'date', { max: localDateInput() });
  const nd = input('notifDistrict', rec.notifDistrict || '', 'date'), nr = input('notifRegion', rec.notifRegion || '', 'date'), nn = input('notifNational', rec.notifNational || '', 'date');
  const warn = h('div', { class: 'notice warn', hidden: true });
  const check = () => {
    const notif = [nd.value, nr.value, nn.value].filter(Boolean).sort()[0] || dayOf(a.notifiedAt);
    const iss = validateMilestones({ emergence: em.value, detection: de.value, notification: notif });
    warn.hidden = !iss.length; warn.textContent = '⚠ ' + iss.map(i => t('issue_' + i.split(':')[0], { n: i.split(':')[1] || '' })).join(' · ');
  };
  [em, de, nd, nr, nn].forEach(x => x.addEventListener('change', check));
  modal({ title: t('editMilestones') + ' · ' + a.key, wide: true, body: h('div', null,
    h('div', { class: 'form-grid' },
      field(t('emergence') + ' (' + t('onsetFirstCase') + ')', em, { hint: t('emergenceHint') }), field(t('emergenceNarr'), textarea('msEmergenceNarr', rec.msEmergenceNarr, 3)),
      field(t('dateSource'), input('msEmergenceSource', rec.msEmergenceSource || '', 'text', { placeholder: t('dateSourceHint') })), h('div'),
      field(t('detected'), de, { hint: t('detectionHint') }), field(t('detectionNarr'), textarea('msDetectionNarr', rec.msDetectionNarr, 3)),
      field(t('dateSource'), input('msDetectionSource', rec.msDetectionSource || '', 'text', { placeholder: t('dateSourceHint') })), h('div'),
      h('div', null, field(t('notifDistrict'), nd), field(t('notifRegion'), nr), field(t('notifNational'), nn), h('p', { class: 'sub' }, t('notifHint', { d: fmtDateTime(a.notifiedAt) || '—' }))),
      field(t('notificationNarr'), textarea('msNotificationNarr', rec.msNotificationNarr, 6)),
      h('div', { class: 'span2' }, field(t('responseNarr'), textarea('msResponseNarr', rec.msResponseNarr, 3)))), warn),
  onSubmit: async (form, err) => {
    const v = formValues(form);
    const notifDates = [v.notifDistrict, v.notifRegion, v.notifNational].filter(Boolean).sort();
    // Notification = earliest of the level dates; keep the system timestamp when it is on the same or an earlier day (REQ-CC-05).
    let notifiedAt = a.notifiedAt || '';
    if (notifDates.length && (!notifiedAt || daysBetween(notifDates[0], dayOf(notifiedAt)) > 0)) notifiedAt = notifDates[0] + 'T12:00:00.000';
    const iss = validateMilestones({ emergence: v.emergence, detection: v.detection, notification: dayOf(notifiedAt) });
    if (iss.some(i => i.startsWith('futureDate'))) { err(iss.map(i => t('issue_' + i.split(':')[0], { n: '' })).join(' · ')); return false; }
    const attrs = { onset: v.emergence };
    if (v.detection && v.detection !== dayOf(a.detectedAt)) attrs.detectedAt = v.detection + 'T12:00:00.000';
    if (notifiedAt !== (a.notifiedAt || '')) attrs.notifiedAt = notifiedAt;
    const changes = [];
    if ((a.onset || '') !== v.emergence) changes.push(`${t('emergence')}: ${a.onset || '∅'} → ${v.emergence || '∅'}`);
    if (attrs.detectedAt) changes.push(`${t('detected')}: ${dayOf(a.detectedAt) || '∅'} → ${v.detection}`);
    if (attrs.notifiedAt) changes.push(`${t('notified')}: ${dayOf(a.notifiedAt) || '∅'} → ${dayOf(notifiedAt)}`);
    for (const f of ['notifDistrict', 'notifRegion', 'notifNational']) if ((rec[f] || '') !== v[f]) changes.push(`${t(f)}: ${rec[f] || '∅'} → ${v[f] || '∅'}`);
    const values = { msEmergenceNarr: v.msEmergenceNarr, msDetectionNarr: v.msDetectionNarr, msNotificationNarr: v.msNotificationNarr, msResponseNarr: v.msResponseNarr, msEmergenceSource: v.msEmergenceSource, msDetectionSource: v.msDetectionSource, notifDistrict: v.notifDistrict, notifRegion: v.notifRegion, notifNational: v.notifNational };
    const sig2 = { ...sig, a: { ...sig.a, ...attrs } };
    Object.assign(attrs, responseAttrs(sig2, { ...rec, ...values }));
    await saveSingleton(sig, 's717', values, { attrs, logAction: changes.length ? 'MILESTONE' : 'MILESTONE_NARRATIVE', logReason: changes.join('; ') || t('narrativesUpdated') });
    toast(t('saved') + (iss.length ? ' · ⚠ ' + iss.map(i => t('issue_' + i.split(':')[0], { n: '' })).join(' · ') : ''), iss.length ? 'warn' : 'ok'); refresh(); return true;
  } });
  check();
}

// ---- Seven early response actions (REQ-ER-01, 02) ----
// Suggestions from the work already recorded: first risk assessment -> ERA2; completed operational actions -> mapped ERA.
function eraSuggestions(sig) {
  const sug = {};
  const firstRisk = (sig.events || []).find(e => e.stage === 'risk'); if (firstRisk) sug[2] = { date: dayOf(firstRisk.createdAt), why: t('riskAssessment') };
  for (const e of (sig.events || []).filter(x => x.stage === 'action' && x.v.actStatus === 'COMPLETED' && x.v.actCompleted)) {
    const n = ACTION_TO_ERA[e.v.actType]; if (!n) continue;
    if (!sug[n] || e.v.actCompleted < sug[n].date) sug[n] = { date: e.v.actCompleted, why: optLabel('actionType', e.v.actType) };
  }
  return sug;
}
function eraForm(sig, rec, refresh) {
  const sug = eraSuggestions(sig);
  const rows = ERAS.map(e => {
    const s0 = rec['era' + e.n + 'Status']; const sg = !s0 || s0 === 'NOT_DONE' ? sug[e.n] : null;
    const st = sg ? 'DONE' : (s0 || 'NOT_DONE');
    const radios = h('div', { class: 'radios' }, OPTION_CODES.eraStatus.map(code => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'era' + e.n + 'Status', value: code, checked: st === code }), optLabel('eraStatus', code))));
    const date = input('era' + e.n + 'Date', rec['era' + e.n + 'Date'] || (sg ? sg.date : ''), 'date', { max: localDateInput() });
    const reason = input('era' + e.n + 'Reason', rec['era' + e.n + 'Reason'] || '', 'text', { placeholder: t('naRationaleHint') });
    const sync = () => { const v = radios.querySelector('input:checked').value; date.disabled = v !== 'DONE'; reason.hidden = v !== 'NA'; if (v === 'DONE' && !date.value) date.value = localDateInput(); };
    radios.addEventListener('change', sync); setTimeout(sync);
    return h('tr', null, h('td', null, h('strong', null, `${e.n}. `), eraLabel(e.n), sg ? h('div', { class: 'sub suggest' }, '✨ ' + t('suggestedFrom', { w: sg.why })) : null), h('td', null, radios, reason), h('td', null, date));
  });
  modal({ title: t('editEras') + ' · ' + sig.a.key, wide: true, body: h('div', null, h('p', { class: 'sub' }, t('eraFormHelp')),
    h('table', { class: 'table compact' }, h('thead', null, h('tr', null, h('th', null, t('action')), h('th', null, t('status')), h('th', null, t('whenDone')))), h('tbody', null, rows))),
  onSubmit: async (form, err) => {
    const fd = new FormData(form); const values = {}; const changes = [];
    for (const e of ERAS) {
      const st = fd.get('era' + e.n + 'Status') || 'NOT_DONE'; const d = st === 'DONE' ? (fd.get('era' + e.n + 'Date') || '') : ''; const r = st === 'NA' ? (fd.get('era' + e.n + 'Reason') || '').trim() : '';
      if (st === 'DONE' && !d) { err(`ERA${e.n}: ${t('date')}?`); return false; }
      if (st === 'NA' && !r) { err(`ERA${e.n}: ${t('naRationale')}?`); return false; }
      values['era' + e.n + 'Status'] = st; values['era' + e.n + 'Date'] = d; values['era' + e.n + 'Reason'] = r;
      const before = `${rec['era' + e.n + 'Status'] || 'NOT_DONE'} ${rec['era' + e.n + 'Date'] || ''}`.trim(), after = `${st} ${d}`.trim();
      if (before !== after) changes.push(`ERA${e.n}: ${before} → ${after}`);
    }
    const notif = dayOf(sig.a.notifiedAt);
    const early = ERAS.filter(e => values['era' + e.n + 'Date'] && notif && daysBetween(notif, values['era' + e.n + 'Date']) < 0).map(e => 'ERA' + e.n);
    await saveSingleton(sig, 's717', values, { attrs: responseAttrs(sig, { ...rec, ...values }), logAction: 'ERA_UPDATE', logReason: changes.join('; ') || '—' });
    const k = compute717(sig, { ...rec, ...values });
    toast(k.allDone ? t('erasAllDone') : t('saved') + (early.length ? ` · ⚠ ${early.join(', ')} ${t('beforeNotification')}` : ''), early.length ? 'warn' : 'ok'); refresh(); return true;
  } });
}

function reviewForm(sig, rec, refresh) {
  const held = h('select', { name: 'reviewHeld' }, h('option', { value: '' }, '—'), h('option', { value: 'true', selected: rec.reviewHeld === 'true' }, t('yes')), h('option', { value: 'false', selected: rec.reviewHeld === 'false' }, t('no')));
  modal({ title: t('reviewAndStatus') + ' · ' + sig.a.key, body: h('div', { class: 'form-grid' },
    field(t('reviewHeld'), held), field(t('reviewDate'), input('reviewDate', rec.reviewDate || '', 'date')),
    field(t('eventEnd'), input('eventEndDate', rec.eventEndDate || '', 'date')), field(t('lastOnset'), input('lastOnset', rec.lastOnset || '', 'date')),
    field(t('casesConfirmed'), input('casesConfirmed', rec.casesConfirmed || '', 'number', { min: 0 }))),
  onSubmit: async (form, err) => {
    const v = formValues(form);
    if (v.reviewHeld === 'true' && !v.reviewDate) { err(t('reviewDate') + '?'); return false; }
    await saveSingleton(sig, 's717', v, { logAction: 'REVIEW_UPDATE', logReason: `${t('reviewHeld')}: ${v.reviewHeld || '—'} ${v.reviewDate || ''}` });
    toast(t('saved')); refresh(); return true;
  } });
}

// ---- Bottlenecks and enablers (REQ-BE-01..03) ----
function beSection(sig, bes, kind, edit, refresh) {
  const list = bes.filter(e => (e.v.beKind || 'BOTTLENECK') === kind);
  const title = kind === 'ENABLER' ? t('enablers') : t('bottlenecks');
  return section(`${title} (${list.length})`,
    list.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, h('th', null, t('description')), h('th', null, t('interval')), h('th', null, t('category')), kind === 'BOTTLENECK' ? h('th', null, 'JEE') : null, h('th', null, '★'), h('th', null, ''))),
      h('tbody', null, list.map(e => h('tr', null, h('td', null, e.v.beDescription), h('td', null, intervalBadge(e.v.beInterval)), h('td', { class: 'small' }, categoryLabel(e.v.beCategory, kind), h('div', { class: 'sub' }, themeOf(e.v.beCategory))),
        kind === 'BOTTLENECK' ? h('td', null, e.v.beJee || '') : null, h('td', null, e.v.beTop === 'true' ? h('span', { class: 'star on', title: t('topPriority') }, '★') : '☆'),
        h('td', null, edit ? [h('button', { class: 'link', onclick: () => beForm(sig, kind, e, refresh) }, t('edit')), ' ', h('button', { class: 'link danger', onclick: () => confirmDelete(sig, e, refresh, 'BE_DELETED', e.v.beDescription) }, t('remove'))] : null))))) : h('p', { class: 'muted' }, '—'),
    edit ? h('button', { class: kind === 'ENABLER' ? 'btn btn-ok' : 'btn btn-primary', onclick: () => beForm(sig, kind, null, refresh) }, '+ ' + (kind === 'ENABLER' ? t('addEnabler') : t('addBottleneck'))) : null);
}
export function intervalBadge(iv) { return iv ? h('span', { class: 'badge iv-' + iv.toLowerCase() }, optLabel('interval717', iv)) : ''; }
function categorySelect(kind, value) {
  const s = h('select', { name: 'beCategory' }, h('option', { value: '' }, '—'));
  const byTheme = {};
  for (const x of taxonomy()) (byTheme[x.themeEn] = byTheme[x.themeEn] || { label: getLang() === 'fr' ? x.themeFr || x.themeEn : x.themeEn, items: [] }).items.push(x);
  for (const g of Object.values(byTheme)) s.appendChild(h('optgroup', { label: g.label }, g.items.map(x => h('option', { value: x.code, selected: x.code === value }, kind === 'ENABLER' ? x.enabler : x.bottleneck))));
  return s;
}
function beForm(sig, kind, ev, refresh) {
  const v0 = ev ? ev.v : {};
  modal({ title: (ev ? t('edit') : kind === 'ENABLER' ? t('addEnabler') : t('addBottleneck')) + ' · ' + sig.a.key, body: h('div', null,
    field(t('interval717'), select('beInterval', opts('interval717'), v0.beInterval), { required: true }),
    field(kind === 'ENABLER' ? t('enablerDescription') : t('bottleneckDescription'), textarea('beDescription', v0.beDescription, 3), { required: true }),
    h('div', { class: 'form-grid' }, field(t('category'), categorySelect(kind, v0.beCategory)),
      kind === 'BOTTLENECK' ? field(t('jeeArea'), select('beJee', JEE_AREAS.map(j => ({ value: j.code, label: `${j.code} – ${j.label}` })), v0.beJee)) : h('div')),
    h('label', { class: 'check' }, checkbox('beTop', v0.beTop === 'true'), '★ ' + t('topPriority'))),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form);
    const values = { beKind: kind, beInterval: v.beInterval, beDescription: v.beDescription, beCategory: v.beCategory, beJee: kind === 'BOTTLENECK' ? v.beJee : '', beTop: v.beTop ? 'true' : 'false' };
    await saveEvent(sig, 'bottleneck', ev, values, { logAction: ev ? 'BE_UPDATED' : 'BE_ADDED', logReason: `${optLabel('beKind', kind)} · ${optLabel('interval717', v.beInterval)} · ${categoryLabel(v.beCategory, kind)}` });
    toast(t('saved')); refresh(); return true;
  } });
}

// ---- Corrective actions (REQ-CA-01..03) ----
function caSection(sig, cas, bes, edit, refresh) {
  const bott = bes.filter(e => (e.v.beKind || 'BOTTLENECK') === 'BOTTLENECK');
  const bName = (id) => { const b = bott.find(x => x.event === id); return b ? b.v.beDescription : ''; };
  const bIv = (id) => { const b = bott.find(x => x.event === id); return b ? b.v.beInterval : ''; };
  const imm = cas.filter(c => (c.v.caTerm || 'IMMEDIATE') === 'IMMEDIATE'), lt = cas.filter(c => c.v.caTerm === 'LONG_TERM');
  const rowBtns = (c) => edit ? [h('button', { class: 'link', onclick: () => caForm(sig, bott, c, refresh) }, t('edit')), ' ', h('button', { class: 'link danger', onclick: () => confirmDelete(sig, c, refresh, 'CA_DELETED', c.v.caDescription) }, t('remove'))] : null;
  const overdue = (c) => c.v.caStatus !== 'COMPLETED' && c.v.caEnd && daysBetween(c.v.caEnd, localDateInput()) > 0;
  return section(`${t('correctiveActions')} (${cas.length})`,
    h('h4', null, t('immediateActions')),
    imm.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('interval'), t('bottleneck'), t('correctiveAction'), t('responsible'), t('targetEnd'), t('status'), '★', ''].map(x => h('th', null, x)))),
      h('tbody', null, imm.map(c => h('tr', { class: overdue(c) ? 'row-overdue' : '' }, h('td', null, intervalBadge(bIv(c.v.caBottleneck))), h('td', { class: 'small' }, bName(c.v.caBottleneck)), h('td', null, c.v.caDescription),
        h('td', { class: 'small' }, c.v.caPerson, c.v.caInstitution ? h('div', { class: 'sub' }, c.v.caInstitution) : null), h('td', null, fmtDate(c.v.caEnd), overdue(c) ? h('div', { class: 'sub danger' }, '⚠ ' + t('overdue')) : null),
        h('td', null, caStatusBadge(c.v.caStatus)), h('td', null, c.v.caTop === 'true' ? h('span', { class: 'star on' }, '★') : '☆'), h('td', null, rowBtns(c)))))) : h('p', { class: 'muted' }, '—'),
    h('h4', null, t('longTermActions')),
    lt.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('interval'), t('bottleneck'), t('correctiveAction'), t('responsible'), t('opportunities'), t('timeframe'), '★', ''].map(x => h('th', null, x)))),
      h('tbody', null, lt.map(c => h('tr', null, h('td', null, intervalBadge(bIv(c.v.caBottleneck))), h('td', { class: 'small' }, bName(c.v.caBottleneck)), h('td', null, c.v.caDescription),
        h('td', { class: 'small' }, c.v.caPerson, c.v.caInstitution ? h('div', { class: 'sub' }, c.v.caInstitution) : null), h('td', { class: 'small' }, c.v.caOpportunities), h('td', null, c.v.caTimeframe),
        h('td', null, c.v.caTop === 'true' ? h('span', { class: 'star on' }, '★') : '☆'), h('td', null, rowBtns(c)))))) : h('p', { class: 'muted' }, '—'),
    edit ? h('button', { class: 'btn btn-primary', disabled: !bott.length, title: bott.length ? '' : t('needBottleneck'), onclick: () => caForm(sig, bott, null, refresh) }, '+ ' + t('addCorrective')) : null,
    !bott.length ? h('p', { class: 'sub' }, t('needBottleneck')) : null);
}
export function caStatusBadge(st) { return st ? h('span', { class: 'badge ca-' + st.toLowerCase() }, optLabel('caStatus', st)) : ''; }
function caForm(sig, bott, ev, refresh) {
  const v0 = ev ? ev.v : { caTerm: 'IMMEDIATE', caStatus: 'NOT_STARTED' };
  const bSel = h('select', { name: 'caBottleneck' }, h('option', { value: '' }, '—'));
  for (const iv of OPTION_CODES.interval717) { const items = bott.filter(b => b.v.beInterval === iv); if (items.length) bSel.appendChild(h('optgroup', { label: optLabel('interval717', iv) }, items.map(b => h('option', { value: b.event, selected: b.event === v0.caBottleneck }, (b.v.beDescription || '').slice(0, 90))))); }
  const term = h('div', { class: 'radios' }, OPTION_CODES.caTerm.map(c => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'caTerm', value: c, checked: (v0.caTerm || 'IMMEDIATE') === c }), c === 'IMMEDIATE' ? t('termImmediate') : t('termLong'))));
  const status = select('caStatus', opts('caStatus'), v0.caStatus, { empty: false });
  const completed = input('caCompleted', v0.caCompleted || '', 'date');
  status.addEventListener('change', () => { if (status.value === 'COMPLETED' && !completed.value) completed.value = localDateInput(); });
  const year = new Date().getFullYear();
  const tf = select('caTimeframe', [0, 1, 2, 3].flatMap(y => [1, 2, 3, 4].map(q => `Q${q} ${year + y}`)).map(x => ({ value: x, label: x })), v0.caTimeframe);
  const immBox = h('fieldset', { class: 'domain' }, h('legend', null, t('immediateDetails')), h('div', { class: 'form-grid' }, field(t('targetStart'), input('caStart', v0.caStart || '', 'date')), field(t('targetEnd'), input('caEnd', v0.caEnd || '', 'date')), field(t('status'), status), field(t('completed'), completed)));
  const ltBox = h('fieldset', { class: 'domain lt' }, h('legend', null, t('longTermDetails')), field(t('opportunities'), textarea('caOpportunities', v0.caOpportunities, 3)), h('div', { class: 'form-grid' }, field(t('timeframe'), tf), field(t('status'), select('caStatusLt', opts('caStatus'), v0.caStatus, { empty: false }))));
  const sync = () => { const lt = term.querySelector('input:checked').value === 'LONG_TERM'; immBox.hidden = lt; ltBox.hidden = !lt; };
  term.addEventListener('change', sync);
  modal({ title: (ev ? t('edit') : t('addCorrective')) + ' · ' + sig.a.key, wide: true, body: h('div', null,
    field(t('selectBottleneck'), bSel, { required: true }), field(t('correctiveAction'), textarea('caDescription', v0.caDescription, 3), { required: true }),
    field(t('termQuestion'), term), h('div', { class: 'form-grid' }, field(t('responsiblePerson'), input('caPerson', v0.caPerson || ''), { required: true }), field(t('responsibleInstitution'), input('caInstitution', v0.caInstitution || ''))),
    immBox, ltBox, h('label', { class: 'check' }, checkbox('caTop', v0.caTop === 'true'), '★ ' + t('topPriority'))),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form); const fd = new FormData(form); const termV = fd.get('caTerm') || 'IMMEDIATE';
    const st = termV === 'LONG_TERM' ? v.caStatusLt : v.caStatus;
    const values = { caBottleneck: v.caBottleneck, caDescription: v.caDescription, caTerm: termV, caPerson: v.caPerson, caInstitution: v.caInstitution, caStatus: st, caTop: v.caTop ? 'true' : 'false',
      caStart: termV === 'IMMEDIATE' ? v.caStart : '', caEnd: termV === 'IMMEDIATE' ? v.caEnd : '', caCompleted: st === 'COMPLETED' ? (v.caCompleted || localDateInput()) : '',
      caOpportunities: termV === 'LONG_TERM' ? v.caOpportunities : '', caTimeframe: termV === 'LONG_TERM' ? v.caTimeframe : '' };
    if (values.caStart && values.caEnd && values.caEnd < values.caStart) { err(t('endBeforeStart')); return false; }
    await saveEvent(sig, 'corrective', ev, values, { logAction: ev ? 'CA_UPDATED' : 'CA_ADDED', logReason: `${optLabel('caTerm', termV)} · ${optLabel('caStatus', st)} · ${v.caDescription.slice(0, 80)}` });
    toast(t('saved')); refresh(); return true;
  } });
  sync();
}

function confirmDelete(sig, ev, refresh, logAction, what) {
  modal({ title: t('remove'), danger: true, submitLabel: t('remove'), body: h('p', null, t('confirmRemove', { what: (what || '').slice(0, 120) })),
    onSubmit: async () => { await deleteEvent(sig, ev, logAction, (what || '').slice(0, 200)); toast(t('saved')); refresh(); return true; } });
}
