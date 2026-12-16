import { restrictedView, displayTitle, MASKED_REPORT } from '../restricted.js';
import { h, mount, field, select, input, textarea, yesNo, checkbox, formValues, missingRequired, toast, modal, fmtDate, fmtDateTime, fmtDuration, emptyState, badge, utcStamp, localDateInput } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { S, can, loadSignal, ouLabel, ouName, findDuplicates, findRelated, stageClock, isOpen } from '../store.js';
import { cfg, RISK_ORDER } from '../config.js';
import { OPTION_CODES, IDS } from '../ids.js';
import { get, CONTEXT } from '../api.js';
import { stageBadge, riskBadge, slaBadge, kv, section, lineChart, originBadge, originOf } from '../components.js';
import { transition, addEvents, updateEvent, setAttrs, relationship, responseMilestones, reviewDate, allowed } from '../workflow.js';
import { computeQira, computeBasic, BASIC, qiraSkipped } from '../risk.js';
import { notify, placeholders, render } from '../notify.js';
import { tab717, k717, autoEra, mark717 } from './tab717.js';
import { ACTION_TO_ERA, eraLabel } from '../s717.js';
import { enrichTab } from './enrich.js';
import { timelineView } from './timeline.js';
import { richEditor, isHtml } from './richtext.js';

let current = null; let tab = 'overview';
const opts = (set, codes) => (codes || OPTION_CODES[set]).map(x => ({ value: x, label: optLabel(set, x) }));
const lastOf = (sig, stage) => (sig.events || []).filter(e => e.stage === stage).slice(-1)[0];

export async function renderSignal(root, id) {
  mount(root, h('div', { class: 'loading' }, t('loading')));
  try { current = await loadSignal(id); } catch (e) { return mount(root, emptyState(e.message)); }
  if (current.loadedId !== id) tab = tab || 'overview';
  current.loadedId = id;
  draw(root);
}
function refresh(root) { return renderSignal(root, current.id); }

function draw(root) {
  const sig = current, a = sig.a;
  const tabs = [['overview', t('overview')], ['triage', t('triage')], ['verification', t('verification')], ['risk', t('riskAssessment')], ['actions', t('actions')], ['s717', '7-1-7'], ['enrich', t('enrichment')], ['timeline', t('timeline')], ['related', t('related')], ['notifications', t('notifications')]];
  mount(root,
    h('div', { class: 'crumbs' }, h('a', { href: '#/queues' }, '‹ ' + t('navQueues'))),
    h('div', { class: 'sig-head card' },
      h('div', { class: 'sig-title' }, h('div', null, h('span', { class: 'key big' }, a.key), ' ', stageBadge(a.stage), ' ', originBadge(sig), a.historical === 'true' ? badge(t('historical'), 'b-muted') : null, a.confidentiality && a.confidentiality !== 'OPEN' ? badge('🔒 ' + optLabel('confidentiality', a.confidentiality), 'b-warn') : null),
        h('h1', null, displayTitle(sig) || optLabel('hazard', a.hazard))),
      h('div', { class: 'sig-meta' },
        kv(t('hazard'), optLabel('hazard', a.hazard)), kv(t('location'), ouLabel(sig.orgUnit)), kv(t('risk'), riskBadge(a.risk)), kv(t('owner'), a.owner),
        kv(t('sla'), slaBadge(sig)), kv(t('leadSector'), optLabel('sector', a.leadSector)), kv(t('received'), fmtDateTime(sig.enrolledAt)), kv(t('priority'), optLabel('priority', a.priority))),
      actionBar(root)),
    h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, l]) => h('button', { role: 'tab', 'aria-selected': tab === k, class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(root); } }, l))),
    h('div', { class: 'tab-body' }, TAB[tab](sig, root)));
}

// ---- Action bar: next step primary, other allowed actions secondary, disabled ones explain why (SD-02) ----
function actionBar(root) {
  const sig = current, st = sig.a.stage || 'RAW';
  const btn = (label, fn, { primary, perm, disabledWhy, danger } = {}) => {
    const no = perm && !can(perm) ? t('needRole') : disabledWhy;
    return h('button', { class: 'btn ' + (primary ? 'btn-primary' : danger ? 'btn-danger-outline' : ''), disabled: !!no, title: no ? t('disabledWhy', { why: no }) : '', onclick: () => fn(root) }, label, no ? h('span', { class: 'why' }, ' · ' + no) : null);
  };
  const m = responseMilestones(sig);
  const closeWhy = (sig.a.decision === 'CLOSE' || m.allDone || k717(sig).allDone) ? null : t('closeDisabled');
  const items = [];
  if (st === 'RAW' || st === 'TRIAGE') items.push(btn(t('doTriage'), triageForm, { primary: true, perm: 'triage' }));
  if (st === 'VERIFICATION') items.push(btn(t('doVerify'), verifyForm, { primary: true, perm: 'verify' }));
  if (st === 'RISK_ASSESSMENT') items.push(btn(t('doAssess'), riskForm, { primary: true, perm: 'assess' }));
  if (st === 'EARLY_ACTION') { items.push(btn(t('doAddAction'), (r) => actionForm(r), { primary: !m.allDone, perm: 'action' })); items.push(btn(t('doReassess'), riskForm, { primary: m.allDone, perm: 'assess' })); items.push(btn(t('doClose'), closeForm, { perm: 'close', disabledWhy: closeWhy })); }
  if (st === 'MONITORING') { items.push(btn(t('doReassess'), riskForm, { primary: true, perm: 'assess' })); items.push(btn(t('doAddAction'), (r) => actionForm(r), { perm: 'action' })); items.push(btn(t('doClose'), closeForm, { perm: 'close', disabledWhy: closeWhy })); }
  if (['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(st)) items.push(btn(t('doReopen'), reopenForm, { primary: true, perm: 'reopen' }));
  const hi = (cfg().risk.highThreat || []).includes(sig.a.hazard);
  if (['RAW', 'TRIAGE', 'VERIFICATION'].includes(st) && hi) items.push(btn(t('doQuickQira'), (r) => riskForm(r, { pre: true }), { perm: 'assess' }));
  if (isOpen(sig)) items.push(btn(t('doAssign'), assignForm, { perm: 'assign' }));
  items.push(btn(t('doNotify'), (r) => notifyForm(r), { perm: 'notify' }));
  items.push(btn(t('doLink'), linkForm, { perm: 'triage' }));
  if (isOpen(sig) && st !== 'EARLY_ACTION' && st !== 'MONITORING' && can('adminClose')) items.push(btn(t('doClose') + ' (admin)', (r) => closeForm(r, { admin: true }), { danger: true }));
  return h('div', { class: 'action-bar' }, h('span', { class: 'muted' }, t('nextStep') + ':'), items);
}

// ---- Tabs ----
const TAB = {
  overview(sig) {
    const intake = lastOf(sig, 'intake') || { v: {} }; const ibs = lastOf(sig, 'ibs'); const v = intake.v;
    const srcs = (sig.events || []).filter(e => e.stage === 'sourceReport');
    const rv = restrictedView(sig);
    const clock = stageClock(sig);
    const mark = (st) => h('span', { class: 'badge m-' + st }, st === 'met' ? '✓ ' + t('met') : st === 'missed' ? '✕ ' + t('missed') : st === 'pending' ? '… ' + t('notReached') : st === 'historical' ? t('historical') : '—');
    return h('div', { class: 'grid2' },
      h('div', null,
        rv.hidden ? h('div', { class: 'alert warn' }, '🔒 ', t('restrictedHidden')) : null,
        section(t('originalReport') + (rv.restrictedSig && !rv.hidden ? ' 🔒' : ''), h('pre', { class: 'report' }, (rv.restrictedSig && rv.report) || v.report || '—')),
        ibs ? section(t('ibsTrigger'), h('div', { class: 'kv-grid' }, kv(t('rule'), (cfg().ibsRules.find(r => r.id === ibs.v.ibsRule) || {}).name || ibs.v.ibsRule), kv(t('period'), ibs.v.ibsPeriod), kv(t('observed'), ibs.v.ibsObserved), kv(t('threshold'), `${ibs.v.ibsThreshold} (${ibs.v.ibsType})`)),
          (() => { try { const tr = JSON.parse(ibs.v.ibsTrend || '[]'); return tr.length ? h('div', null, h('h4', null, t('trend')), lineChart(tr.map(([p, val]) => ({ label: p, value: Number(val) || 0 })), { height: 140 })) : null; } catch { return null; } })(),
          h('a', { class: 'link', target: '_blank', rel: 'noopener', href: `${CONTEXT}/dhis-web-aggregate-data-entry/index.html#/?dataSetId=${cfg().ibsDataSet}&orgUnitId=${sig.orgUnit}&periodId=${ibs.v.ibsPeriod}` }, t('viewData') + ' ↗')) : null,
        section(t('overview'), h('div', { class: 'kv-grid' },
          kv(t('method'), optLabel('method', sig.a.method)), kv(t('source'), optLabel('source', sig.a.source)), kv(t('originSystem'), optLabel('origin', originOf(sig))),
          sig.a.extId ? kv(t('externalId'), sig.a.extId) : null, sig.a.extUrl && /^https?:\/\//i.test(sig.a.extUrl) ? kv(t('sourceArticle'), h('a', { href: sig.a.extUrl, target: '_blank', rel: 'noopener noreferrer' }, (() => { try { return new URL(sig.a.extUrl).hostname; } catch (e) { return sig.a.extUrl; } })() + ' ↗')) : null,
          sig.a.extBoards ? kv(t('eiosBoardsPinned'), sig.a.extBoards) : null, sig.a.extPinnedAt ? kv(t('eiosPinnedAt'), fmtDateTime(sig.a.extPinnedAt)) : null, kv(t('reliability'), optLabel('reliability', v.reliability)),
          kv(t('hazardGroup'), optLabel('hazardGroup', sig.a.hazardGroup)), kv(t('signalDefinition'), defLabel(v.signalDefinition)), kv(t('placeDetail'), v.place),
          kv(t('onset'), fmtDate(sig.a.onset)), kv(t('detection'), fmtDate(v.sourceDetection)), kv(t('cases'), sig.a.cases), kv(t('deaths'), sig.a.deaths),
          kv(t('peopleAffected'), v.peopleAffected), kv(t('animalsAffected'), v.animals), kv(t('animalDeaths'), v.animalDeaths),
          kv(t('sectors'), (sig.a.sectors || '').split(',').filter(Boolean).map(s => optLabel('sector', s)).join(', ')), kv(t('source') + ' #', sig.a.sourceCount || 1),
          rv.reporterName || rv.reporterPhone ? kv(t('reporterName'), rv.reporterName) : null, rv.reporterPhone ? kv(t('reporterPhone'), rv.reporterPhone) : null, kv(t('reporterOrg'), v.reporterOrg))),
        srcs.length ? section(`${t('source')} (${srcs.length})`, srcs.map(e => h('div', { class: 'src' }, h('div', { class: 'sub' }, `${fmtDateTime(e.createdAt)} · ${optLabel('source', e.v.srcChannel)} ${e.v.srcFromSignal ? '· ⧉ ' + e.v.srcFromSignal : ''}`), h('pre', { class: 'report small' }, e.v.srcText || ''), null))) : null),
        rv.sources.length ? section(t('restrictedSources') + ' 🔒', rv.sources.map(e => h('div', { class: 'src' }, h('div', { class: 'sub' }, fmtDateTime(e.createdAt) + (e.v.srcReporter ? ' · ' + e.v.srcReporter : '')), e.v.rdTitle ? h('pre', { class: 'report small' }, `${e.v.rdTitle}\n\n${e.v.rdReport || ''}`) : null))) : null,
      h('div', null,
        section(t('stageClock'), clock.status === 'none' ? h('p', { class: 'muted' }, t('noClock')) : h('div', { class: 'kv-grid' }, kv(t('target'), clock.targetH ? fmtDuration(clock.targetH) : fmtDate(sig.a.nextReview)), kv(t('elapsed'), clock.elapsedH !== null && clock.elapsedH !== undefined ? fmtDuration(clock.elapsedH) : '—'), kv(t('remaining'), slaBadge(sig)))),
        (() => { const k = k717(sig); const cell = (lab, x) => h('tr', null, h('td', null, lab), h('td', null, x.days !== null && x.days !== undefined ? `${x.days} ${t('days')}` : '—'), h('td', null, `≤ ${x.target}`), h('td', null, mark717(x.status)));
          return section(t('milestones'), h('table', { class: 'table compact' }, h('thead', null, h('tr', null, h('th', null, t('interval')), h('th', null, t('actual')), h('th', null, t('target')), h('th', null, ''))),
            h('tbody', null, cell(`${t('emergence')} → ${t('detected')}`, k.detection_), cell(`${t('detected')} → ${t('notified')}`, k.notification_), cell(`${t('notified')} → ${t('responseDone')}`, k.response_),
              h('tr', null, h('td', null, h('strong', null, t('full717'))), h('td'), h('td'), h('td', null, mark717(k.full))))),
            h('div', { class: 'era-strip' }, k.eras.map(e => h('span', { class: 'era-chip ' + ({ met: 'c-met', missed: 'c-missed', notdone: 'c-notdone', na: 'c-na' })[e.cell], title: eraLabel(e.n) }, 'ERA' + e.n))),
            h('div', { class: 'kv-grid' }, kv(t('emergence'), fmtDate(sig.a.onset)), kv(t('detected'), fmtDateTime(sig.a.detectedAt)), kv(t('notified'), fmtDateTime(sig.a.notifiedAt)), kv(t('triage'), fmtDateTime(sig.a.triagedAt)), kv(t('verifiedAt'), fmtDateTime(sig.a.verifiedAt)), kv(t('riskAssessment'), fmtDateTime(sig.a.assessedAt)), kv(t('responseStart'), fmtDate(sig.a.responseStartAt)), kv(t('responseDone'), fmtDate(sig.a.responseDoneAt)), kv(t('closed'), fmtDateTime(sig.a.closedAt))),
            h('button', { class: 'link', onclick: () => { tab = 's717'; draw(document.getElementById('main')); } }, t('open717') + ' →')); })()));
  },
  triage(sig) { return eventsSection(sig, 'triage', e => [kv(t('triageOutcome'), optLabel('triageOutcome', e.v.triageOutcome)), kv(t('signalDefinition'), defLabel(e.v.triageDefinition)), kv(t('duplicateOf'), e.v.triageDuplicateOf), kv(t('discardReason'), optLabel('discardReason', e.v.triageDiscard)), kv(t('dueDate'), fmtDate(e.v.triageDue)), kv(t('notes'), e.v.triageNotes)]); },
  verification(sig) { return eventsSection(sig, 'verification', e => [kv(t('q1'), yn(e.v.q1)), kv(t('q2'), yn(e.v.q2)), kv(t('q3'), yn(e.v.q3)), kv(t('verifOutcome'), optLabel('verifOutcome', e.v.verifOutcome)), kv(t('verifMethod'), optLabel('verifMethod', e.v.verifMethod)), kv(t('signalDefinition'), defLabel(e.v.verifDefinition)), kv(t('cases'), e.v.verifCases), kv(t('deaths'), e.v.verifDeaths), kv(t('discardReason'), optLabel('discardReason', e.v.verifDiscard)), kv(t('notes'), e.v.verifNotes)]); },
  risk(sig) {
    return eventsSection(sig, 'risk', e => {
      let ans = {}; try { ans = JSON.parse(e.v.raAnswers || '{}'); } catch {}
      return [kv(t('raTool'), optLabel('raTool', e.v.raTool) + (e.v.raPreVerification === 'true' ? ' · ' + t('preVerification') : '')), kv(t('computedRisk'), riskBadge(e.v.raComputed)), kv(t('decidedRisk'), riskBadge(e.v.raDecided)), kv(t('override'), e.v.raOverride), kv(t('confidence'), optLabel('confidence', e.v.raConfidence)),
        kv(t('decision'), optLabel('decision', e.v.raDecision)), kv(t('justification'), e.v.raJustification), kv(t('nextReview'), fmtDate(e.v.raNextReview)), kv(t('ihr'), yn(e.v.raIhr)),
        kv(t('participatingSectors'), (e.v.raSectors || '').split(',').filter(Boolean).map(s => optLabel('sector', s)).join(', ')), ans.drivers ? kv(t('drivenBy', { d: '' }), ans.drivers.join(', ')) : null];
    });
  },
  actions(sig, root) {
    const m = responseMilestones(sig);
    return h('div', null, m.allDone && ['EARLY_ACTION', 'MONITORING'].includes(sig.a.stage) ? h('div', { class: 'notice ok' }, t('allActionsDone')) : null,
      can('action') && isOpen(sig) ? h('button', { class: 'btn btn-primary', onclick: () => actionForm(root) }, '+ ' + t('doAddAction')) : null,
      m.acts.length ? h('div', { class: 'card table-wrap' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, [t('actionType'), t('description'), t('responsible'), t('sector'), t('due'), t('status'), t('completed'), ''].map(x => h('th', null, x)))),
        h('tbody', null, m.acts.map(e => h('tr', null, h('td', null, optLabel('actionType', e.v.actType), e.v.actMandatory === 'true' ? h('span', { class: 'sub' }, ' *') : null), h('td', null, e.v.actDescription), h('td', null, e.v.actResponsible), h('td', null, optLabel('sector', e.v.actSector)),
          h('td', null, fmtDate(e.v.actDue)), h('td', null, badge(optLabel('actionStatus', e.v.actStatus), 'a-' + (e.v.actStatus || '').toLowerCase())), h('td', null, fmtDate(e.v.actCompleted)),
          h('td', null, can('action') ? h('button', { class: 'link', onclick: () => actionForm(root, e) }, t('edit')) : null)))))) : emptyState(t('noActions')));
  },
  s717(sig, root) { return tab717(sig, root, () => refresh(root)); },
  enrich(sig, root) { return enrichTab(sig, root, () => refresh(root)); },
  timeline(sig) { return timelineView(sig); },
  related(sig, root) {
    const rels = sig.relationships || [];
    const linkedIds = new Set();
    const rows = rels.map(r => {
      const other = r.from.trackedEntity.trackedEntity === sig.id ? r.to.trackedEntity.trackedEntity : r.from.trackedEntity.trackedEntity;
      linkedIds.add(other);
      const os = S.signals.find(s => s.id === other);
      const type = r.relationshipType === IDS.relationshipTypes.duplicateOf ? (r.from.trackedEntity.trackedEntity === sig.id ? t('relDuplicate') : '⧉ ' + t('possibleDuplicate')) : t('relRelated');
      return h('tr', null, h('td', null, type), h('td', null, h('a', { href: '#/signal/' + other }, os ? os.a.key : other)), h('td', null, os ? stageBadge(os.a.stage) : ''), h('td', null, os ? optLabel('hazard', os.a.hazard) : ''), h('td', null, os ? ouName(os.orgUnit) : ''), h('td', null, os ? fmtDate(os.a.detectedAt || os.enrolledAt) : ''));
    });
    // Quick link by key (REQ-EV-03)
    const keyIn = input('linkKey', '', 'text', { placeholder: 'SIG-…', list: 'sigkeys' });
    const keyList = h('datalist', { id: 'sigkeys' }, S.signals.filter(s => s.id !== sig.id).slice(0, 500).map(s => h('option', { value: s.a.key }, s.a.title || '')));
    const typeSel = select('linkType', [{ value: 'relatedTo', label: t('relRelated') }, { value: 'duplicateOf', label: t('relDuplicate') }], 'relatedTo', { empty: false });
    const doLink = async (otherKey, type) => {
      const other = S.signals.find(s => s.a.key === String(otherKey).trim());
      if (!other || other.id === sig.id) { toast(t('linkKey') + ': ?', 'error'); return; }
      if (linkedIds.has(other.id)) { toast(t('alreadyLinked'), 'warn'); return; }
      const { trackerImport } = await import('../api.js');
      await trackerImport({ relationships: [relationship(type || 'relatedTo', sig.id, other.id)] });
      await addEvents(sig, [], null, 'LINKED', `${type || 'relatedTo'} ${other.a.key}`).catch(() => {});
      toast(t('saved')); refresh(root);
    };
    // Automatic suggestions: same hazard and same area within the configured window (default 7 days)
    const days = (cfg().related || {}).days || 7;
    const sugg = findRelated(sig, days).filter(x => !linkedIds.has(x.s.id));
    return h('div', null,
      section(t('related') + ` (${rows.length})`, rows.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('linkType'), t('key'), t('stage'), t('hazard'), t('location'), t('detected')].map(x => h('th', null, x)))), h('tbody', null, rows)) : h('p', { class: 'muted' }, t('relatedNone')),
        can('triage') ? h('div', { class: 'filter-row' }, keyList, h('label', { class: 'inline' }, t('linkKey'), keyIn), typeSel, h('button', { class: 'btn btn-primary', onclick: () => doLink(keyIn.value, typeSel.value) }, '🔗 ' + t('doLink'))) : null),
      section(t('relatedSuggest', { d: days }), h('p', { class: 'sub' }, t('relatedSuggestHelp', { d: days })),
        sugg.length ? h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('key'), t('stage'), t('hazard'), t('location'), t('detected'), t('match'), ''].map(x => h('th', null, x)))),
          h('tbody', null, sugg.map(({ s, why, gap }) => h('tr', null, h('td', null, h('a', { href: '#/signal/' + s.id }, s.a.key), h('div', { class: 'sub' }, s.a.title || '')), h('td', null, stageBadge(s.a.stage)), h('td', null, optLabel('hazard', s.a.hazard)), h('td', null, ouName(s.orgUnit)),
            h('td', null, fmtDate(s.a.detectedAt || s.enrolledAt), h('div', { class: 'sub' }, gap === 0 ? t('sameDay') : t('daysApart', { n: gap }))), h('td', { class: 'small' }, why.map(w => t(w)).join(' · ')),
            h('td', null, can('triage') ? [h('button', { class: 'btn', onclick: () => doLink(s.a.key, 'relatedTo') }, t('relRelated')), ' ', isOpen(sig) ? h('button', { class: 'btn', onclick: () => doLink(s.a.key, 'duplicateOf') }, t('relDuplicate')) : null] : null))))) : h('p', { class: 'muted' }, t('noSuggestions'))));
  },
  notifications(sig, root) {
    return h('div', null, can('notify') ? h('button', { class: 'btn btn-primary', onclick: () => notifyForm(root) }, '✉ ' + t('doNotify')) : null,
      eventsSection(sig, 'notification', e => [kv(t('template'), e.v.notTemplate), kv(t('subject'), e.v.notSubject), kv(t('recipients'), e.v.notRecipients), kv(t('status'), e.v.notStatus)]));
  }
};
function yn(v) { return v === 'true' ? t('yes') : v === 'false' ? t('no') : ''; }
function defLabel(code) { const d = (cfg().definitions || []).find(x => x.code === code); return d ? (d[getLang()] || d.en) : (code || ''); }
function eventsSection(sig, stage, rowsFn) {
  const evs = (sig.events || []).filter(e => e.stage === stage).reverse();
  if (!evs.length) return emptyState('—');
  return h('div', null, evs.map(e => section(`${fmtDateTime(e.createdAt || e.occurredAt)} · ${e.createdBy ? (e.createdBy.firstName || '') + ' ' + (e.createdBy.surname || '') : ''}`, h('div', { class: 'kv-grid' }, rowsFn(e)))));
}

// ---- Users for owner selection ----
let userCache = null;
async function signalUsers() {
  if (userCache) return userCache;
  try { const r = await get(`/users?fields=username,displayName&filter=userGroups.id:in:[${Object.values(IDS.userGroups).join(',')}]&paging=false`); userCache = r.users || []; }
  catch { userCache = []; }
  if (!userCache.find(u => u.username === S.me.username)) userCache.push({ username: S.me.username, displayName: S.me.displayName });
  return userCache;
}

// ---- Forms ----
async function triageForm(root) {
  const sig = current; const isIbs = sig.a.method === 'IBS';
  const users = await signalUsers();
  const outcomes = OPTION_CODES.triageOutcome.filter(o => o !== 'DATA_ERROR' || isIbs);
  const outSel = select('outcome', opts('triageOutcome', outcomes), '');
  const cands = findDuplicates({ id: sig.id, hazard: sig.a.hazard, orgUnit: sig.orgUnit, onset: sig.a.onset, detectedAt: sig.a.detectedAt, title: sig.a.title, method: sig.a.method, ibsKey: sig.a.ibsKey });
  const dupSel = select('dupOf', cands.map(({ s }) => ({ value: s.a.key, label: `${s.a.key} – ${s.a.title || optLabel('hazard', s.a.hazard)}` })), '');
  const dupInput = input('dupKey', '', 'text', { placeholder: 'SIG-…' });
  const ownerSel = select('owner', users.map(u => ({ value: u.username, label: `${u.displayName} (${u.username})` })), sig.a.owner || S.me.username);
  const parts = {
    ADVANCE: h('div', null, field(t('owner'), ownerSel, { required: true }), field(t('priority'), select('priority', opts('priority'), sig.a.priority || 'MEDIUM'), { required: true }), field(t('signalDefinition'), select('definition', (cfg().definitions || []).map(d => ({ value: d.code, label: d[getLang()] || d.en })), ''))),
    DUPLICATE: h('div', null, cands.length ? field(t('duplicateOf'), dupSel) : null, field(t('duplicateOf') + (cands.length ? ' (other)' : ''), dupInput)),
    NOT_RELEVANT: field(t('discardReason'), select('discard', opts('discardReason'), ''), { required: true }),
    MORE_INFO: field(t('dueDate'), input('due', localDateInput(new Date(Date.now() + 864e5)), 'date'), { required: true }),
    DATA_ERROR: h('p', { class: 'muted' }, t('triageHelpIbs'))
  };
  const dyn = h('div');
  outSel.addEventListener('change', () => { dyn.innerHTML = ''; if (parts[outSel.value]) dyn.appendChild(parts[outSel.value]); });
  modal({ title: t('doTriage') + ' · ' + sig.a.key, body: h('div', null, isIbs ? h('div', { class: 'notice' }, t('triageHelpIbs')) : null, field(t('triageOutcome'), outSel, { required: true }), dyn, field(t('notes'), textarea('notes', '', 3), { required: false })),
    onSubmit: async (form, err) => {
      const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
      const v = formValues(form); const now = utcStamp(); const out = v.outcome;
      const values = { triageOutcome: out, triageNotes: v.notes, triageDefinition: v.definition, triageDiscard: v.discard, triageDue: v.due };
      let to = 'TRIAGE', attrs = {}, rels;
      if (out === 'ADVANCE') { to = 'VERIFICATION'; attrs = { owner: v.owner, priority: v.priority, triagedAt: now }; if (!sig.a.notifiedAt) attrs.notifiedAt = now; }
      if (out === 'NOT_RELEVANT' || out === 'DATA_ERROR') { to = 'DISCARDED'; attrs = { triagedAt: now, closedAt: now }; if (out === 'DATA_ERROR') values.triageDiscard = 'DATA_ERROR'; }
      if (out === 'MORE_INFO') { to = 'TRIAGE'; }
      if (out === 'DUPLICATE') {
        const key = (v.dupKey || v.dupOf || '').trim(); const orig = S.signals.find(s => s.a.key === key);
        if (!orig) { err(t('duplicateOf') + ': ' + (key || '?')); return false; }
        if (orig.id === sig.id) { err('≠ ' + sig.a.key); return false; }
        values.triageDuplicateOf = key; values.triageDiscard = 'DUPLICATE'; to = 'DUPLICATE'; attrs = { duplicateOf: key, triagedAt: now, closedAt: now };
        rels = [relationship('duplicateOf', sig.id, orig.id)];
        await transition(sig, { to, stageEvent: { stage: 'triage', values }, attrs, action: 'TRIAGE_' + out, reason: v.notes, relationships: rels });
        const intake = lastOf(sig, 'intake') || { v: {} };
        const full = await loadSignal(orig.id);
        const rv = restrictedView(sig); const who = [rv.reporterName, rv.reporterPhone, intake.v.reporterOrg].filter(Boolean).join(' / ');
        await addEvents(full, [{ stage: 'sourceReport', values: { srcChannel: sig.a.source, srcText: rv.restrictedSig ? MASKED_REPORT : `${sig.a.title}\n\n${intake.v.report || ''}`, srcFromSignal: sig.a.key } },
          ...(who || rv.title ? [{ stage: 'restricted', values: { rdKind: 'SOURCE', srcReporter: who, ...(rv.title ? { rdTitle: rv.title, rdReport: rv.report } : {}) } }] : [])], { sourceCount: (Number(full.a.sourceCount) || 1) + (Number(sig.a.sourceCount) || 1) }, 'DUPLICATE_MERGED', sig.a.key);
        toast(t('transitionDone', { stage: optLabel('stage', to) })); refresh(root); return true;
      }
      const fullT = await transition(sig, { to, stageEvent: { stage: 'triage', values }, attrs, action: 'TRIAGE_' + out, reason: v.notes || optLabel('discardReason', values.triageDiscard) });
      if (out === 'ADVANCE' && (cfg().ai || {}).autoAtTriage) import('../enrich.js').then(m => m.runEnrichment(fullT, { useAi: true })).then(() => toast(t('enrichDone'))).catch(e => console.warn('auto enrichment', e));
      toast(t('transitionDone', { stage: optLabel('stage', to) })); refresh(root); return true;
    } });
}

async function verifyForm(root) {
  const sig = current; const isIbs = sig.a.method === 'IBS';
  const q1 = yesNo('q1'), q2 = yesNo('q2'), q3 = yesNo('q3');
  const outSel = select('outcome', [], '');
  const defSel = select('definition', (cfg().definitions || []).map(d => ({ value: d.code, label: d[getLang()] || d.en })), (lastOf(sig, 'triage') || { v: {} }).v.triageDefinition || (lastOf(sig, 'intake') || { v: {} }).v.signalDefinition || '');
  const discard = select('discard', opts('discardReason'), ''); const due = input('due', localDateInput(new Date(Date.now() + 864e5)), 'date');
  const dyn = h('div');
  const refreshOutcomes = () => {
    const all = q1.value === 'true' && q2.value === 'true' && (q3.value === 'true' || isIbs);
    const list = all ? ['TRUE', 'INSUFFICIENT'] : (q1.value === 'false' ? ['FALSE', 'INSUFFICIENT'] : ['INSUFFICIENT', 'FALSE']);
    const keep = outSel.value; outSel.innerHTML = ''; outSel.appendChild(h('option', { value: '' }, '—'));
    for (const o of list) outSel.appendChild(h('option', { value: o, selected: o === keep }, optLabel('verifOutcome', o)));
    showDyn();
  };
  const showDyn = () => {
    dyn.innerHTML = '';
    if (outSel.value === 'TRUE') { defSel.toggleAttribute('data-required', q3.value === 'true'); dyn.appendChild(field(t('signalDefinition'), defSel, { required: q3.value === 'true' })); }
    if (outSel.value === 'FALSE') dyn.appendChild(field(t('discardReason'), discard, { required: true }));
    if (outSel.value === 'INSUFFICIENT') dyn.appendChild(field(t('dueDate'), due, { required: true }));
  };
  [q1, q2, q3].forEach(s => s.addEventListener('change', refreshOutcomes)); outSel.addEventListener('change', showDyn); refreshOutcomes();
  const sectorReq = select('reqSector', opts('sector'), '');
  modal({ title: t('doVerify') + ' · ' + sig.a.key, wide: true, body: h('div', null, h('p', { class: 'notice' }, t('whoCriteria')),
    h('div', { class: 'form-grid' }, field(t('q1'), q1, { required: true }), field(t('q2'), q2, { required: true }), isIbs ? null : field(t('q3'), q3, { required: true }),
      field(t('verifOutcome'), outSel, { required: true }), field(t('verifMethod'), select('method', opts('verifMethod'), isIbs ? 'DATA_CHECK' : ''), { required: true }),
      field(t('cases'), input('cases', sig.a.cases || '', 'number', { min: 0 })), field(t('deaths'), input('deaths', sig.a.deaths || '', 'number', { min: 0 }))),
    dyn, field(t('notes'), textarea('notes', '', 3), { required: true }), field(t('requestSector'), sectorReq)),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form); const now = utcStamp();
    const values = { q1: v.q1, q2: v.q2, q3: isIbs ? '' : v.q3, verifOutcome: v.outcome, verifMethod: v.method, verifDefinition: v.definition, verifNotes: v.notes, verifDiscard: v.discard, verifDue: v.due, verifCases: v.cases, verifDeaths: v.deaths };
    let to = 'VERIFICATION', attrs = { cases: v.cases, deaths: v.deaths };
    if (v.outcome === 'TRUE') { to = 'RISK_ASSESSMENT'; attrs.verifiedAt = now; }
    if (v.outcome === 'FALSE') { to = 'DISCARDED'; attrs.closedAt = now; }
    await transition(sig, { to, stageEvent: { stage: 'verification', values }, attrs, action: 'VERIFY_' + v.outcome, reason: v.notes });
    toast(t('transitionDone', { stage: optLabel('stage', to) }));
    await refresh(root);
    if (v.reqSector) notifyForm(root, { templateId: 'tpl_sector', sector: v.reqSector });
    return true;
  } });
}

function riskForm(root, { pre = false } = {}) {
  const sig = current; const c = cfg(); const L = getLang();
  const prev = lastOf(sig, 'risk');
  const toolSel = select('tool', opts('raTool'), c.risk.defaultTool || 'QIRA', { empty: false });
  const toolBody = h('div'); const result = h('div', { class: 'risk-result' });
  const decidedSel = select('decided', opts('risk'), ''); const decisionSel = select('decision', opts('decision'), '');
  const actionsBox = h('div', { class: 'checks' });
  const decisionDyn = h('div');
  let computed = null, answers = {}, rationale = {};
  const guidanceBox = h('div', { class: 'qira-guidance' });
  const recompute = () => {
    const tool = toolSel.value; answers = {}; rationale = {};
    for (const el of toolBody.querySelectorAll('select,input,textarea')) if (el.name) { if (el.name.startsWith('rat_')) { if (el.value.trim()) rationale[el.name.slice(4)] = el.value.trim(); } else answers[el.name] = el.type === 'checkbox' ? el.checked : el.value; }
    let r = null;
    if (tool === 'QIRA') {
      for (const d of c.risk.qira.domains) { const skip = qiraSkipped(d, answers); const fs = toolBody.querySelector(`fieldset[data-domain="${d.code}"]`); if (fs) { fs.classList.toggle('skipped', skip); fs.querySelectorAll('select,textarea').forEach(x => { x.disabled = skip; }); } if (skip) for (const q of d.questions) answers[q.code] = 'SKIPPED'; }
      const answered = Object.values(answers).some(v => v && v !== 'SKIPPED'); r = answered ? computeQira(answers) : null;
      guidanceBox.innerHTML = ''; if (r) guidanceBox.append(h('h4', null, t('proposedActions') + ' · ' + optLabel('risk', r.risk)), h('ul', null, r.guidance.map(g => h('li', null, typeof g === 'string' ? g : (g[L] || g.en)))));
    }
    else if (tool === 'BASIC') { r = answers.severity && answers.spread && answers.countermeasures ? computeBasic(answers) : null; }
    else { const l = Number(answers.likelihood), cq = Number(answers.consequence); if (l && cq) { const s = l * cq; r = { risk: s >= 15 ? 'VERY_HIGH' : s >= 9 ? 'HIGH' : s >= 4 ? 'MODERATE' : 'LOW', drivers: [`L${l} × C${cq} = ${s}`] }; } }
    computed = r;
    result.innerHTML = '';
    if (r) {
      result.append(h('span', null, t('computedRisk') + ': '), h('span', { class: 'badge risk r-' + r.risk.toLowerCase() }, optLabel('risk', r.risk)), ' ', h('span', { class: 'sub' }, t('drivenBy', { d: (r.drivers || []).join(', ') || '—' })));
      if (!decidedSel.dataset.touched) decidedSel.value = r.risk;
      actionsBox.innerHTML = '';
      for (const code of (r.actions || [])) actionsBox.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'act_' + code, checked: true }), optLabel('actionType', code)));
    }
    overrideField.hidden = !(computed && decidedSel.value && decidedSel.value !== computed.risk);
  };
  const drawTool = () => {
    toolBody.innerHTML = ''; const tool = toolSel.value;
    if (tool === 'QIRA') {
      if (c.risk.qira.draft) toolBody.appendChild(h('div', { class: 'notice warn' }, t('qiraNote')));
      const yn = (name, v) => select(name, [{ value: 'YES', label: t('yes') }, { value: 'NO', label: t('no') }, { value: 'UNKNOWN', label: t('unknown') }], v === 'true' ? 'YES' : v === 'false' ? 'NO' : v === 'SKIPPED' ? '' : v);
      c.risk.qira.domains.forEach((d, di) => toolBody.appendChild(h('fieldset', { class: 'domain qira-step', 'data-domain': d.code }, h('legend', null, `${di + 1}. ${d[L] || d.en}`), d.skipIf ? h('div', { class: 'skip-note sub' }, t('qiraSkipNote')) : null,
        d.questions.map(q => h('div', { class: 'qira-q' }, h('div', null, field(q[L] || q.en, yn(q.code, prevAns(q.code))), field(t('rationale'), textarea('rat_' + q.code, prevRat(q.code), 2))),
          q.guide || q.path ? h('div', { class: 'qira-help' }, q.guide ? [h('strong', null, 'ⓘ ' + t('guidingQuestions')), h('ul', null, (q.guide[L] || q.guide.en).map(g => h('li', null, g)))] : null, q.path ? [h('strong', null, 'ⓘ ' + t('algorithmPath')), h('p', null, q.path[L] || q.path.en)] : null) : null)))));
      toolBody.appendChild(guidanceBox);
    } else if (tool === 'BASIC') {
      for (const q of BASIC) toolBody.appendChild(field(q[L] || q.en, select(q.code, q.options.map(o => ({ value: o, label: o === 'YES' ? t('yes') : o === 'NO' ? t('no') : optLabel('risk', o) })), prevAns(q.code))));
    } else {
      const scale = [1, 2, 3, 4, 5].map(n => ({ value: String(n), label: String(n) }));
      toolBody.appendChild(h('div', { class: 'form-grid' }, field('Likelihood / Probabilité (1–5)', select('likelihood', scale, prevAns('likelihood'))), field('Consequence / Conséquence (1–5)', select('consequence', scale, prevAns('consequence'))),
        field('Hazard / Danger', textarea('hazardNote', prevAns('hazardNote'), 2)), field('Exposure / Exposition', textarea('exposureNote', prevAns('exposureNote'), 2)), field('Context / Contexte', textarea('contextNote', prevAns('contextNote'), 2))));
    }
    recompute();
  };
  let prevAnswers = {}, prevRationale = {}; try { const pj = prev ? JSON.parse(prev.v.raAnswers || '{}') : {}; prevAnswers = pj.answers || {}; prevRationale = pj.rationale || {}; } catch {}
  const prevRat = (k) => (prev && prev.v.raTool === toolSel.value) ? prevRationale[k] : '';
  const prevAns = (k) => (prev && prev.v.raTool === toolSel.value) ? prevAnswers[k] : undefined;
  const overrideTa = textarea('override', '', 2); const overrideField = field(t('override'), overrideTa); overrideField.hidden = true;
  decidedSel.addEventListener('change', () => { decidedSel.dataset.touched = '1'; recompute(); });
  toolSel.addEventListener('change', drawTool); toolBody.addEventListener('change', recompute);
  const showDecision = () => {
    decisionDyn.innerHTML = '';
    if (decisionSel.value === 'MONITOR') decisionDyn.appendChild(field(t('nextReview'), input('nextReview', reviewDate(decidedSel.value || 'LOW'), 'date'), { required: true }));
    if (decisionSel.value === 'EARLY_ACTION') decisionDyn.appendChild(h('div', { class: 'field' }, h('label', null, t('suggestedActions')), actionsBox));
    if (decisionSel.value === 'CLOSE') decisionDyn.appendChild(field(t('closeReason'), select('closeReason', opts('closeReason'), 'NO_RISK'), { required: true }));
  };
  decisionSel.addEventListener('change', showDecision);
  const sectorsSel = select('sectors', opts('sector'), (sig.a.sectors || sig.a.leadSector || '').split(','), { multiple: true });
  modal({ title: (pre ? t('doQuickQira') : t('doAssess')) + ' · ' + sig.a.key, wide: true,
    body: h('div', null, field(t('raTool'), toolSel), toolBody, result,
      h('div', { class: 'form-grid' }, field(t('decidedRisk'), decidedSel, { required: true }), field(t('confidence'), select('confidence', opts('confidence'), ''), { required: true })), overrideField,
      pre ? null : field(t('decision'), decisionSel, { required: true }), decisionDyn,
      field(t('justification'), textarea('justification', '', 3), { required: true }),
      h('div', { class: 'form-grid' }, field(t('participatingSectors'), sectorsSel), h('label', { class: 'check' }, checkbox('ihr', false), t('ihr')))),
    onSubmit: async (form, err) => {
      const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
      const v = formValues(form);
      if (computed && v.decided !== computed.risk && !v.override) { err(t('override')); return false; }
      const now = utcStamp();
      const values = { raTool: v.tool, raAnswers: JSON.stringify({ answers, rationale, drivers: computed ? computed.drivers : [] }), raComputed: computed ? computed.risk : '', raDecided: v.decided, raOverride: v.override, raConfidence: v.confidence,
        raDecision: pre ? '' : v.decision, raJustification: v.justification, raNextReview: v.nextReview, raIhr: v.ihr ? 'true' : '', raSectors: (v.sectors || []).join(','), raPreVerification: pre ? 'true' : '' };
      if (pre) { const f1 = await addEvents(sig, [{ stage: 'risk', values }], { risk: v.decided }, 'QIRA_PRE_VERIFICATION', v.justification); await autoEra(f1, 2, localDateInput(), t('riskAssessment')).catch(e => console.warn(e)); toast(t('saved')); refresh(root); return true; }
      const map = { EARLY_ACTION: 'EARLY_ACTION', MONITOR: 'MONITORING', CLOSE: 'CLOSED' };
      const to = map[v.decision];
      const attrs = { risk: v.decided, decision: v.decision, assessedAt: now, nextReview: v.decision === 'MONITOR' ? v.nextReview : '' };
      const extra = [];
      if (v.decision === 'EARLY_ACTION') for (const k of Object.keys(v).filter(k => k.startsWith('act_') && v[k])) extra.push({ stage: 'action', values: { actType: k.slice(4), actStatus: 'PLANNED', actMandatory: 'true', actSector: sig.a.leadSector, actDescription: optLabel('actionType', k.slice(4)) } });
      if (v.decision === 'CLOSE') { attrs.closedAt = now; extra.push({ stage: 'closure', values: { closeReason: v.closeReason, closeNotes: v.justification } }); }
      if (!allowed(sig.a.stage, to) && sig.a.stage !== to) { err(`${optLabel('stage', sig.a.stage)} → ${optLabel('stage', to)}`); return false; }
      const f2 = await transition(sig, { to, stageEvent: { stage: 'risk', values }, extraEvents: extra, attrs, action: 'RISK_' + v.decision, reason: `${optLabel('risk', v.decided)} · ${v.justification}`, decision: v.decision });
      await autoEra(f2, 2, localDateInput(), t('riskAssessment')).catch(e => console.warn(e)); // REQ-RK-07
      toast(t('transitionDone', { stage: optLabel('stage', to) })); refresh(root); return true;
    } });
  drawTool();
}

function actionForm(root, ev) {
  const sig = current; const v0 = ev ? ev.v : { actStatus: 'PLANNED', actMandatory: 'true', actSector: sig.a.leadSector };
  const status = select('actStatus', opts('actionStatus'), v0.actStatus, { empty: false });
  const completed = input('actCompleted', v0.actCompleted || '', 'date');
  status.addEventListener('change', () => { if (status.value === 'COMPLETED' && !completed.value) completed.value = localDateInput(); });
  modal({ title: (ev ? t('edit') : t('doAddAction')) + ' · ' + sig.a.key, body: h('div', { class: 'form-grid' },
    field(t('actionType'), select('actType', opts('actionType'), v0.actType), { required: true }), field(t('status'), status, { required: true }),
    h('div', { class: 'span2' }, field(t('description'), textarea('actDescription', v0.actDescription, 2), { required: true })),
    field(t('responsible'), input('actResponsible', v0.actResponsible)), field(t('sector'), select('actSector', opts('sector'), v0.actSector)),
    field(t('due'), input('actDue', v0.actDue || '', 'date')), field(t('completed'), completed),
    h('label', { class: 'check span2' }, checkbox('actMandatory', v0.actMandatory === 'true'), t('mandatory'))),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form); v.actMandatory = v.actMandatory ? 'true' : 'false';
    if (v.actStatus === 'COMPLETED' && !v.actCompleted) v.actCompleted = localDateInput();
    let full = ev ? await updateEvent(sig, ev, v) : await addEvents(sig, [{ stage: 'action', values: v }], null, 'ACTION_' + (ev ? 'UPDATED' : 'ADDED'), `${optLabel('actionType', v.actType)}: ${optLabel('actionStatus', v.actStatus)}`);
    const m = responseMilestones(full);
    const era = ACTION_TO_ERA[v.actType];
    if (v.actStatus === 'COMPLETED' && era) full = await autoEra(full, era, v.actCompleted, optLabel('actionType', v.actType)).catch(e => { console.warn(e); return full; });
    toast(m.allDone ? t('allActionsDone') : t('saved') + (v.actStatus === 'COMPLETED' && era ? ` · ERA${era} ${eraLabel(era, true)}` : '')); refresh(root); return true;
  } });
}

function closeForm(root, { admin = false } = {}) {
  const sig = current;
  modal({ title: t('doClose') + ' · ' + sig.a.key, danger: true, submitLabel: t('doClose'), body: h('div', null,
    field(t('closeReason'), select('closeReason', opts('closeReason'), admin ? 'ADMIN' : (sig.a.decision === 'CLOSE' ? 'NO_RISK' : 'CONTROLLED')), { required: true }),
    field(t('notes'), textarea('closeNotes', '', 3), { required: true }), field(t('finalClass'), input('finalClass')),
    field(t('earWell'), textarea('earWell', '', 2)), field(t('earBottlenecks'), textarea('earBottlenecks', '', 2))),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form); const now = utcStamp();
    if (!admin && !allowed(sig.a.stage, 'CLOSED')) { err(t('closeDisabled')); return false; }
    await transition(sig, { to: 'CLOSED', stageEvent: { stage: 'closure', values: v }, attrs: { closedAt: now }, action: admin ? 'ADMIN_CLOSE' : 'CLOSE', reason: `${optLabel('closeReason', v.closeReason)} · ${v.closeNotes}` });
    toast(t('transitionDone', { stage: optLabel('stage', 'CLOSED') })); refresh(root); return true;
  } });
}

function reopenForm(root) {
  const sig = current;
  const lastClose = (sig.events || []).filter(e => e.stage === 'log' && ['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(e.v.logTo)).slice(-1)[0];
  const back = (lastClose && lastClose.v.logFrom) || 'TRIAGE';
  modal({ title: t('doReopen') + ' · ' + sig.a.key, body: h('div', null, h('p', null, `${optLabel('stage', sig.a.stage)} → ${optLabel('stage', back)}`), field(t('reopenReason'), textarea('reason', '', 3), { required: true })),
    onSubmit: async (form, err) => {
      const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
      const v = formValues(form);
      await transition(sig, { to: back, stageEvent: { stage: 'closure', values: { reopenReason: v.reason } }, attrs: { closedAt: '', duplicateOf: '' }, action: 'REOPEN', reason: v.reason });
      toast(t('transitionDone', { stage: optLabel('stage', back) })); refresh(root); return true;
    } });
}

async function assignForm(root) {
  const sig = current; const users = await signalUsers();
  modal({ title: t('doAssign') + ' · ' + sig.a.key, body: h('div', null, field(t('owner'), select('owner', users.map(u => ({ value: u.username, label: `${u.displayName} (${u.username})` })), sig.a.owner), { required: true }), field(t('priority'), select('priority', opts('priority'), sig.a.priority)), field(t('reason'), textarea('reason', '', 2), { required: true })),
    onSubmit: async (form, err) => {
      const miss = missingRequired(form); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
      const v = formValues(form);
      await setAttrs(sig, { owner: v.owner, priority: v.priority }, 'REASSIGNED', `${sig.a.owner || '∅'} → ${v.owner} · ${v.reason}`);
      const full = await loadSignal(sig.id);
      notify(full, { templateId: 'tpl_stage', spec: { users: [v.owner] }, ctx: { reason: v.reason }, inbox: true }).catch(() => {});
      toast(t('saved')); refresh(root); return true;
    } });
}

function linkForm(root) {
  const sig = current;
  modal({ title: t('doLink') + ' · ' + sig.a.key, body: h('div', null, field(t('linkKey'), input('key', '', 'text', { placeholder: 'SIG-…' }), { required: true }), field(t('linkType'), select('type', [{ value: 'relatedTo', label: t('relRelated') }, { value: 'duplicateOf', label: t('relDuplicate') }], 'relatedTo', { empty: false }))),
    onSubmit: async (form, err) => {
      const v = formValues(form); const other = S.signals.find(s => s.a.key === v.key.trim());
      if (!other || other.id === sig.id) { err(t('linkKey') + ': ?'); return false; }
      await addEvents(sig, [], null, 'LINKED', `${v.type} ${other.a.key}`).catch(() => {});
      const { trackerImport } = await import('../api.js');
      await trackerImport({ relationships: [relationship(v.type, sig.id, other.id)] });
      toast(t('saved')); tab = 'related'; refresh(root); return true;
    } });
}

export function notifyForm(root, { templateId, sector } = {}) {
  const sig = current; const c = cfg(); const L = getLang();
  const tplSel = select('template', (c.templates || []).map(x => ({ value: x.id, label: `${x.name} (${x.lang})` })), templateId || (c.templates.find(x => x.lang === L) || c.templates[0] || {}).id);
  const subj = input('subject', ''); const body = richEditor('body', '', { minHeight: 200 });
  const fill = () => { const tp = c.templates.find(x => x.id === tplSel.value); const vars = placeholders(sig, {}, tp && tp.lang); subj.value = tp ? render(tp.subject, vars) : ''; body.setHtml(tp ? render(tp.body, vars, { html: isHtml(tp.body) }) : ''); };
  tplSel.addEventListener('change', fill); fill();
  const groups = select('userGroups', Object.entries(IDS.userGroups).map(([k]) => ({ value: k, label: t(k === 'reporters' ? 'reporter' : 'userGroupsL') + ' · ' + k })), [], { multiple: true });
  groups.innerHTML = ''; for (const [k, id] of Object.entries(IDS.userGroups)) groups.appendChild(h('option', { value: k }, ({ reporters: 'SIG - Signal reporters', triage: 'SIG - Triage and verification', assessors: 'SIG - Risk assessors and response', managers: 'SIG - Signal managers', viewers: 'SIG - Signal viewers', admins: 'SIG - Configuration admins' })[k]));
  const focal = sector && c.sectorFocal ? (c.sectorFocal[sector] || []) : [];
  const contacts = select('contacts', (c.contacts || []).map(x => ({ value: x.id, label: `${x.name} <${x.email}>${x.sector ? ' · ' + optLabel('sector', x.sector) : ''}` })), (c.contacts || []).filter(x => sector && x.sector === sector).map(x => x.id).concat(focal), { multiple: true });
  modal({ title: t('doNotify') + ' · ' + sig.a.key, wide: true, submitLabel: '✉ ' + t('send'), body: h('div', null,
    field(t('template'), tplSel),
    h('div', { class: 'form-grid' }, field(t('userGroupsL'), groups), field(t('contactsL'), contacts)),
    field(t('usersL') + ' (' + t('usernamesHint') + ')', input('users', '')), field(t('extraEmails'), input('emails', '', 'text', { placeholder: 'name@example.org, …' })),
    h('div', { class: 'form-grid' }, h('label', { class: 'check' }, checkbox('includeOwner', true), t('includeOwner')), h('label', { class: 'check' }, checkbox('inbox', true), t('alsoInbox'))),
    field(t('subject'), subj, { required: true }), field(t('body'), body)),
  onSubmit: async (form, err) => {
    const miss = missingRequired(form); if (!body.getText().trim() && !/<img/i.test(body.getHtml())) miss.push(t('body')); if (miss.length) { err(t('missingInfo') + ': ' + miss.join(', ')); return false; }
    const v = formValues(form); v.body = body.getHtml();
    const spec = { userGroups: v.userGroups, contacts: v.contacts, users: v.users.split(/[,\s]+/).filter(Boolean), emails: v.emails, includeOwner: v.includeOwner };
    const r = await notify(sig, { templateId: v.template, subject: v.subject, body: v.body, spec, inbox: v.inbox });
    if (r.status === 'FAILED') { toast(t('notifyFailed', { e: r.error }) + (/(smtp|email|configur)/i.test(r.error) ? ' – ' + t('smtpMissing') : ''), 'error'); }
    else toast(t('notifySent', { n: r.count }));
    if (r.missing && r.missing.length) toast('No email address: ' + r.missing.join(', '), 'warn', 8000);
    tab = 'notifications'; refresh(root); return true;
  } });
}
