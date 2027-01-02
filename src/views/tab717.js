// 7-1-7 tab on a signal (RTSL BRD: milestones + narratives + audit, seven early response actions, early action review,
// bottlenecks / enablers with Annex A taxonomy and JEE areas, corrective actions immediate / long-term).
import { h, field, select, input, textarea, checkbox, formValues, missingRequired, toast, modal, fmtDate, fmtDateTime, emptyState, badge, localDateInput, utcStamp } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { can, isOpen } from '../store.js';
import { rec717, k717, responseAttrs, saveEra, eraEvidence, canRecordEra } from '../era-record.js';
import { tasksOf, tasksForEra, unlinkedTasks, isTaskOpen, byUrgency, eraNumber, isLead, noticeProblem } from '../tasks.js';
import { personName, loadPeople } from '../task-notices.js';
import { taskTable, taskForm, eraOptions } from './tasks.js';
export { rec717, k717 };
import { OPTION_CODES } from '../ids.js';
import { kv, section } from '../components.js';
import { saveSingleton, saveEvent, deleteEvent } from '../workflow.js';
import { eraLabel, compute717, validateMilestones, taxonomy, categoryLabel, themeOf, JEE_AREAS, daysBetween, dayOf } from '../s717.js';

const opts = (set, codes) => (codes || OPTION_CODES[set]).map(x => ({ value: x, label: optLabel(set, x) }));
const STATUS_TXT = { met: () => '✓ ' + t('met'), missed: () => '✕ ' + t('missed'), pending: () => '… ' + t('inProgressS'), overdue: () => '✕ ' + t('s_overdue'), missing: () => '⚠ ' + t('s_missing'), notApplicable: () => t('s_notApplicable'), na: () => '—', historical: () => t('historical'), invalid: () => '⚠ ' + t('invalidData') };
export const text717 = (st) => (STATUS_TXT[st] || STATUS_TXT.na)();
export function mark717(st) { return h('span', { class: 'badge m-' + st }, text717(st)); }

// The response card's second line: progress, what is left to review, and the deadline.
export function responseProgress(k) {
  const r = k.response_;
  if (k.historical || k.allNotApplicable) return '';
  return [t('eraProgress', { a: r.achieved, n: r.applicable }), r.pendingReview ? t('eraToReview', { n: r.pendingReview }) : '', r.deadline ? t('dueOn', { d: fmtDate(r.deadline) }) : ''].filter(Boolean).join(' · ');
}
const parts = (list) => list.map(x => t('part_' + x)).join(', ');

export function tab717(sig, root, refresh, { task: openTask } = {}) {
  const rec = rec717(sig); const k = compute717(sig, rec);
  const edit = canRecordEra();
  const bes = (sig.events || []).filter(e => e.stage === 'bottleneck');
  const cas = (sig.events || []).filter(e => e.stage === 'corrective');
  const hist = (sig.events || []).filter(e => e.stage === 'log' && (['MILESTONE', 'ERA_UPDATE', 'ERA_AUTO', 'REVIEW_UPDATE', 'ACTION_ADDED', 'ACTION_UPDATED', 'ACTION_ASSIGNED', 'ACTION_REOPENED', 'COPIED'].includes(e.v.logAction))).reverse();
  const nDays = (n) => `${n} ${n === 1 ? t('day') : t('days')}`;
  const card = (title, x, unit, extra, big) => h('div', { class: 'k717 k-' + x.status }, h('div', { class: 'k717-t' }, title), h('div', { class: 'k717-v' }, big || (x.days === null || x.days === undefined ? '—' : nDays(x.days))), h('div', { class: 'k717-s' }, `${t('target')} ≤ ${x.target} ${unit}`, ' ', mark717(x.status)), extra ? h('div', { class: 'k717-s' }, extra) : null);
  const issues = k.issues.map(i => t('issue_' + i.split(':')[0], { n: i.split(':')[1] || '' }));
  const r = k.response_;
  return h('div', null,
    h('div', { class: 'k717-row' },
      card(t('s717Detection'), k.detection_, t('days')),
      card(t('s717Notification'), k.notification_, t('day')),
      card(t('s717Response'), r, t('days'), [responseProgress(k), r.byNotification ? h('div', null, t('byNotification')) : null], r.days === null && r.running !== null && ['pending', 'overdue'].includes(r.status) ? t('dayRunning', { n: Math.max(0, r.running) }) : null),
      h('div', { class: 'k717 k-' + k.full }, h('div', { class: 'k717-t' }, t('full717')), h('div', { class: 'k717-v' }, mark717(k.full)),
        k.misses.length ? h('div', { class: 'k717-s' }, '✕ ' + t('knownMisses', { list: parts(k.misses) })) : null,
        h('div', { class: 'k717-s' }, k.complete ? '✓ ' + t('dataComplete') : '⚠ ' + t('stillMissing', { list: parts(k.missing) })))),
    eraChecklist(sig, k, edit, refresh, openTask),
    issues.length ? h('div', { class: 'notice warn' }, '⚠ ' + issues.join(' · ')) : null,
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
        section(t('reviewAndStatus'), h('div', { class: 'kv-grid' },
          kv(t('reviewHeld'), rec.reviewHeld === 'true' ? t('yes') : rec.reviewHeld === 'false' ? t('no') : '—'), kv(t('reviewDate'), fmtDate(rec.reviewDate)),
          kv(t('eventEnd'), fmtDate(rec.eventEndDate)), kv(t('lastOnset'), fmtDate(rec.lastOnset)), kv(t('casesConfirmed'), rec.casesConfirmed),
          kv(t('eventDuration'), rec.eventEndDate && k.emergence ? `${daysBetween(k.emergence, rec.eventEndDate)} ${t('days')}` : '')),
          edit ? h('button', { class: 'btn', onclick: () => reviewForm(sig, rec, refresh) }, '✎ ' + t('edit')) : null)),
      h('div', null,
        beSection(sig, bes, 'BOTTLENECK', edit, refresh),
        beSection(sig, bes, 'ENABLER', edit, refresh),
        caSection(sig, cas, bes, edit, refresh),
        section(t('milestoneHistory'), hist.length ? h('ul', { class: 'plain small' }, hist.slice(0, 30).map(e => h('li', null, h('span', { class: 'muted' }, fmtDateTime(e.createdAt) + ' · ' + (e.v.logUser || '') + ' · '), /^ACTION_/.test(e.v.logAction) ? t('src_TASK') + ' · ' : '', e.v.logReason))) : h('p', { class: 'muted' }, '—')))));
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

// ---- Early response checklist: seven actions (ERA), their tasks, and the tasks linked to none ----
const expanded = new Map(); // signal id -> the rows left open, kept while the app is open
const showUnassigned = new Set();
const STATE_CLASS = { ACHIEVED: 'era-done', OPEN: 'era-not_done', PENDING: 'era-pending', NA: 'era-na' };

function eraChecklist(sig, k, edit, refresh, openTask) {
  const all = tasksOf(sig); const lead = isLead(sig); const canAdd = can('action') && isOpen(sig);
  if (!expanded.has(sig.id)) expanded.set(sig.id, new Set());
  const open = expanded.get(sig.id); const target = openTask && all.find(x => x.event === openTask);
  if (target && eraNumber(target)) open.add(eraNumber(target));
  const box = h('div'); const tableOpts = { refresh, highlight: openTask };
  const draw = () => {
    const loose = unlinkedTasks(sig).sort(byUrgency()), unassigned = all.filter(x => isTaskOpen(x) && !x.v.actAssignee).sort(byUrgency()), notices = lead ? all.filter(noticeProblem) : [];
    const toggle = (n) => { if (!open.delete(n)) open.add(n); draw(); const b = box.querySelector(`[data-era="${n}"]`); if (b) b.focus(); };
    box.replaceChildren(section(t('eraChecklist'),
      h('p', { class: 'sub' }, t('eraChecklistHelp')),
      k.allDone && isOpen(sig) ? h('div', { class: 'notice ok' }, t('allActionsDone')) : null,
      notices.length ? h('div', { class: 'notice warn' }, t('noticesAttention', { n: notices.length })) : null,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table era-table' },
        h('thead', null, h('tr', null, ['#', t('action'), t('status'), t('achievedOn'), t('assignedTo'), t('openTasksN'), ''].map(x => h('th', null, x)))),
        h('tbody', null, k.eras.flatMap(e => {
          const tasks = tasksForEra(sig, e.n).sort(byUrgency()), todo = tasks.filter(isTaskOpen);
          const names = [...new Set((todo.length ? todo : tasks).map(x => x.v.actAssignee).filter(Boolean))].map(personName);
          const isOpenRow = open.has(e.n), review = e.state === 'PENDING' || e.state === 'OPEN';
          return [h('tr', { class: 'era-row' }, h('td', null, h('strong', null, 'ERA' + e.n)), h('td', null, eraLabel(e.n)), h('td', null, badge(t('era_' + e.state), STATE_CLASS[e.state])),
            h('td', null, e.state === 'ACHIEVED' ? fmtDate(e.date) : '—', e.days !== null ? h('div', { class: 'sub' + (e.cell === 'missed' ? ' danger' : '') }, e.days < 0 ? t('beforeNotif') : t('dayN', { n: e.days })) : null),
            h('td', null, names.join(', ') || '—'), h('td', null, String(todo.length)),
            h('td', { class: 'era-btns' }, edit && review ? h('button', { class: 'btn', onclick: () => achieveForm(sig, e, tasks, refresh) }, t('recordAchievement')) : null,
              h('button', { class: 'btn', 'data-era': e.n, 'aria-expanded': String(isOpenRow), 'aria-label': `${t('details')} ERA${e.n}`, onclick: () => toggle(e.n) }, (isOpenRow ? '▾ ' : '▸ ') + t('details')))),
          isOpenRow ? h('tr', { class: 'era-detail' }, h('td', { colspan: 7 }, eraDetail(sig, e, tasks, edit, canAdd, refresh, tableOpts))) : null];
        })))),
      canAdd ? h('button', { class: 'btn btn-primary', onclick: () => taskForm(sig, null, refresh) }, '+ ' + t('doAddAction')) : null,
      h('h4', null, `${t('unlinkedActions')} (${loose.length})`), h('p', { class: 'sub' }, t('unlinkedHelp')), loose.length ? taskTable(sig, loose, { ...tableOpts, showEra: true }) : null,
      lead && unassigned.length ? [h('button', { class: 'btn', 'aria-expanded': String(showUnassigned.has(sig.id)), onclick: () => { if (!showUnassigned.delete(sig.id)) showUnassigned.add(sig.id); draw(); } }, t('unassignedTasks', { n: unassigned.length })), showUnassigned.has(sig.id) ? taskTable(sig, unassigned, { ...tableOpts, showEra: true }) : null] : null));
  };
  draw();
  loadPeople().then(() => { if (box.isConnected) draw(); if (target) { const row = document.getElementById('task-' + openTask); if (row) row.scrollIntoView({ block: 'center' }); } });
  return box;
}

// What stands behind a row: how it was recorded, and what other records suggest but nobody has confirmed.
function eraDetail(sig, e, tasks, edit, canAdd, refresh, tableOpts) {
  const review = e.state === 'PENDING' || e.state === 'OPEN', m = e.meta || {};
  const evidence = review ? eraEvidence(sig, e.n, tasks, x => optLabel('actionType', x.v.actType)) : [];
  const bes = (sig.events || []).filter(x => x.stage === 'bottleneck' && x.v.beEra === 'ERA' + e.n);
  return h('div', null,
    e.problem ? h('div', { class: 'notice warn' }, t('eraProb_' + e.problem), e.date ? ' ' + t('savedDate', { d: fmtDate(e.date) }) : '') : null,
    e.state === 'NA' ? h('p', null, `${t('naRationale')}: ${e.reason}`) : null,
    m.at ? h('p', { class: 'sub' }, [t('recordedBy', { at: fmtDateTime(m.at), user: personName(m.by) || '—' }), m.src ? t('src_' + m.src) : '', m.note].filter(Boolean).join(' · ')) : null,
    e.n === 3 && review ? h('p', { class: 'sub' }, t('era3Hint')) : null,
    evidence.length ? h('div', { class: 'notice' }, h('strong', null, t('evidenceFound')), h('ul', null, evidence.map(x => h('li', null, [x.label, fmtDate(x.date), x.note].filter(Boolean).join(' · '))))) : null,
    tasks.length ? taskTable(sig, tasks, tableOpts) : h('p', { class: 'sub' }, t('noTasksEra')),
    bes.length ? h('ul', { class: 'plain small' }, bes.map(x => h('li', null, badge(optLabel('beKind', x.v.beKind), 'b-muted'), ' ', x.v.beDescription))) : null,
    h('div', { class: 'btn-row' },
      edit && e.state === 'ACHIEVED' ? h('button', { class: 'btn', onclick: () => achieveForm(sig, e, tasks, refresh) }, t('changeAchievement')) : null,
      edit && e.state === 'PENDING' ? h('button', { class: 'btn', onclick: () => stateForm(sig, e, 'OPEN', refresh) }, t('markOpen')) : null,
      edit && review ? h('button', { class: 'btn', onclick: () => stateForm(sig, e, 'NA', refresh) }, t('markNA')) : null,
      edit && !review ? h('button', { class: 'btn', onclick: () => stateForm(sig, e, 'OPEN', refresh) }, t('reopenEra')) : null,
      canAdd ? h('button', { class: 'btn', onclick: () => taskForm(sig, null, refresh, { era: 'ERA' + e.n }) }, '+ ' + t('addTask')) : null));
}

const doneMsg = (k) => toast(k.allDone ? t('allActionsDone') : t('saved'));
// "Record achievement": the actual date, apart from the entry date, with a task, an assessment or a note behind it.
function achieveForm(sig, e, tasks, refresh) {
  const evidence = eraEvidence(sig, e.n, tasks, x => optLabel('actionType', x.v.actType));
  const linked = [...evidence, ...tasks.filter(x => !evidence.some(y => y.id === x.event)).map(x => ({ type: 'TASK', id: x.event, label: optLabel('actionType', x.v.actType), date: '', note: optLabel('actionStatus', x.v.actStatus) }))];
  const date = input('date', e.date || '', 'date', { max: localDateInput() });
  const src = select('src', linked.map(x => ({ value: x.id, label: [x.label, fmtDate(x.date)].filter(Boolean).join(' · ') })), (e.meta || {}).id || '');
  src.options[0].textContent = t('evidenceNone');
  const hint = h('div', { class: 'hint' }); src.addEventListener('change', () => { const x = linked.find(y => y.id === src.value); hint.textContent = x ? x.note : ''; if (x && x.date && !date.value) date.value = x.date; });
  modal({ title: `${t('recordAchievement')} · ERA${e.n}`, body: h('div', null, h('p', null, eraLabel(e.n)), e.n === 3 ? h('p', { class: 'notice' }, t('era3Hint')) : null,
    field(t('achievementDate'), date, { required: true, hint: t('achievementDateHint') }), linked.length ? [field(t('evidence'), src), hint] : null, field(t('src_NOTE'), textarea('note', '', 2)),
    e.state === 'ACHIEVED' ? field(t('changeReason'), textarea('reason', '', 2), { required: true }) : null),
  onSubmit: async (form) => {
    const v = formValues(form); const x = linked.find(y => y.id === v.src);
    doneMsg(k717(await saveEra(sig, e.n, { state: 'ACHIEVED', date: v.date, reason: v.reason, source: x ? { type: x.type, id: x.id, label: x.label, note: v.note } : { type: v.note ? 'NOTE' : 'MANUAL', note: v.note } })));
    refresh(); return true;
  } });
}
function stateForm(sig, e, state, refresh) {
  const needs = state === 'NA' || e.state === 'ACHIEVED' || e.state === 'NA';
  const save = async (reason) => { doneMsg(k717(await saveEra(sig, e.n, { state, reason }))); refresh(); return true; };
  if (!needs) return save('').catch(x => toast(x.message, 'error'));
  return modal({ title: `${t(state === 'NA' ? 'markNA' : 'reopenEra')} · ERA${e.n}`, body: h('div', null, h('p', null, eraLabel(e.n)), field(state === 'NA' ? t('naRationale') : t('changeReason'), textarea('reason', '', 3), { required: true, hint: state === 'NA' ? t('naRationaleHint') : '' })),
    onSubmit: (form) => save(formValues(form).reason) });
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
      h('tbody', null, list.map(e => h('tr', null, h('td', null, e.v.beDescription), h('td', null, intervalBadge(e.v.beInterval)), h('td', { class: 'small' }, categoryLabel(e.v.beCategory, kind), h('div', { class: 'sub' }, themeOf(e.v.beCategory)), beLink(sig, e) ? h('div', { class: 'sub' }, '↳ ' + beLink(sig, e)) : null),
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
function beLink(sig, e) { const x = tasksOf(sig).find(y => y.event === e.v.beTask); return [/^ERA/.test(e.v.beEra || '') ? e.v.beEra : '', x ? `${optLabel('actionType', x.v.actType)}: ${x.v.actDescription || ''}`.slice(0, 80) : ''].filter(Boolean).join(' · '); }
function beForm(sig, kind, ev, refresh) {
  const v0 = ev ? ev.v : {};
  const iv = select('beInterval', opts('interval717'), v0.beInterval), era = select('beEra', eraOptions().slice(0, 7), v0.beEra);
  const task = h('select', { name: 'beTask' });
  const fill = () => { const keep = task.value || v0.beTask; task.replaceChildren(h('option', { value: '' }, '—'), ...tasksOf(sig).filter(x => !era.value || x.v.actEra === era.value).map(x => h('option', { value: x.event, selected: x.event === keep }, `${optLabel('actionType', x.v.actType)}: ${x.v.actDescription || ''}`.slice(0, 90)))); };
  const links = h('div', { class: 'form-grid' }, field(t('beEraL'), era), field(t('beTaskL'), task));
  const sync = () => { links.hidden = iv.value !== 'RESPONSE'; }; // only the early response interval is made of ERAs
  era.addEventListener('change', fill); iv.addEventListener('change', sync); fill(); sync();
  modal({ title: (ev ? t('edit') : kind === 'ENABLER' ? t('addEnabler') : t('addBottleneck')) + ' · ' + sig.a.key, body: h('div', null,
    field(t('interval717'), iv, { required: true }), links,
    field(kind === 'ENABLER' ? t('enablerDescription') : t('bottleneckDescription'), textarea('beDescription', v0.beDescription, 3), { required: true }),
    h('div', { class: 'form-grid' }, field(t('category'), categorySelect(kind, v0.beCategory)),
      kind === 'BOTTLENECK' ? field(t('jeeArea'), select('beJee', JEE_AREAS.map(j => ({ value: j.code, label: `${j.code} – ${j.label}` })), v0.beJee)) : h('div')),
    h('label', { class: 'check' }, checkbox('beTop', v0.beTop === 'true'), '★ ' + t('topPriority'))),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form);
    const values = { beKind: kind, beInterval: v.beInterval, beDescription: v.beDescription, beCategory: v.beCategory, beJee: kind === 'BOTTLENECK' ? v.beJee : '', beTop: v.beTop ? 'true' : 'false',
      beEra: v.beInterval === 'RESPONSE' ? v.beEra : '', beTask: v.beInterval === 'RESPONSE' ? v.beTask : '' };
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
