import { h, mount, field, select, input, textarea, checkbox, toast, modal, formValues, fmtDateTime, emptyState } from '../ui.js';
import { t, optLabel, LANGS, setCustomLabels } from '../i18n.js';
import { S, can, loadSignals } from '../store.js';
import { cfg, saveConfig, hazardGroupOf, GROUP_OF_PREFIX, PLACEHOLDERS } from '../config.js';
import { OPTION_CODES, IDS } from '../ids.js';
import { get, post, del, dsGet, dsSet, newUid } from '../api.js';
import { runScan, seedRules } from '../ibs.js';
import { userGroups as UG_NAMES } from './ugnames.js';
import { richEditor, isHtml, sanitizeHtml } from './richtext.js';
import { PROVIDERS, aiCfg, saveAiRoute, findRoute, aiChat, hostedProvider, clearRouteCache, AI_ROUTE_CODE } from '../ai.js';
import { sources as allSources, DEFAULT_SOURCES, ensureSourceRoutes, setSourceCredential } from '../enrich.js';
import { DEFAULT_TAXONOMY, JEE_AREAS } from '../s717.js';
import { download, csvEscape } from '../ui.js';
import { eiosAdmin } from './eios.js';

let tab = 'general'; let draft = null; let dirty = false;
const TABS = ['general', 'hazards', 'sla', 'definitions', 'ibs', 'risk', 's717', 'contacts', 'templates', 'rules', 'ai', 'sources', 'eios', 'users', 'history'];
const TAB_LABEL = { eios: 'tabEios', s717: 'tab717', ai: 'tabAi', sources: 'tabSources', general: 'tabGeneral', hazards: 'tabHazards', sla: 'tabSla', definitions: 'tabDefinitions', ibs: 'tabIbs', risk: 'tabRisk', contacts: 'tabContacts', templates: 'tabTemplates', rules: 'tabRules', users: 'tabUsers', history: 'tabHistory' };
const opts = (set) => OPTION_CODES[set].map(c => ({ value: c, label: optLabel(set, c) }));

export function renderAdmin(root, sub) {
  if (!can('configure')) return mount(root, emptyState(t('noAccess')));
  if (sub && TABS.includes(sub)) tab = sub;
  if (!draft) draft = JSON.parse(JSON.stringify(cfg()));
  const bar = h('div', { class: 'save-bar' + (dirty ? ' dirty' : '') }, dirty ? h('span', null, '● ' + t('discardChanges').replace('?', '')) : null,
    h('button', { class: 'btn', disabled: !dirty, onclick: () => { draft = null; dirty = false; renderAdmin(root); } }, t('cancel')),
    h('button', { class: 'btn btn-primary', disabled: !dirty, onclick: async (e) => { e.target.disabled = true; try { await saveConfig(draft, S.me.username); } catch (x) { e.target.disabled = false; toast(x.status === 403 || x.status === 401 ? t('noWriteConfig') : x.message, 'error'); return; } setCustomLabels(customLabelMap(draft)); dirty = false; draft = null; toast(t('configSaved')); renderAdmin(root); } }, t('save')));
  mount(root, h('div', { class: 'page-head' }, h('h1', null, t('adminTitle')), bar),
    h('div', { class: 'tabs', role: 'tablist' }, TABS.map(k => h('a', { role: 'tab', 'aria-selected': tab === k, class: tab === k ? 'on' : '', href: '#/admin/' + k }, t(TAB_LABEL[k])))),
    h('div', { class: 'tab-body' }, VIEWS[tab](root)));
}
function mark(root) { dirty = true; const b = root.querySelector('.save-bar'); if (b) { b.classList.add('dirty'); b.querySelectorAll('button').forEach(x => { x.disabled = false; }); } }
function bind(root, el, path, conv = (v) => v) {
  const ev = el.type === 'checkbox' ? 'change' : 'input';
  el.addEventListener(el.tagName === 'SELECT' ? 'change' : ev, () => {
    const val = el.type === 'checkbox' ? el.checked : el.multiple ? [...el.selectedOptions].map(o => o.value) : conv(el.value);
    let o = draft; const parts = path.split('.'); for (const p of parts.slice(0, -1)) o = o[p]; o[parts[parts.length - 1]] = val; mark(root);
  });
  return el;
}
export function customLabelMap(c) { const m = { hazard: {} }; for (const x of c.customHazards || []) m.hazard[x.code] = { en: x.en, fr: x.fr, ar: x.ar }; return m; }

const VIEWS = {
  eios(root) { return eiosAdmin(root, draft, bind); },
  general(root) {
    const tz = input('tz', draft.timeZone, 'text', { list: 'tzlist' });
    return h('div', { class: 'card form-grid' },
      field(t('countryCode'), bind(root, input('cc', draft.countryCode, 'text', { maxlength: 4 }), 'countryCode')),
      field(t('displayTz'), bind(root, tz, 'timeZone'), { hint: t('tzHint') }),
      h('datalist', { id: 'tzlist' }, (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['UTC']).map(z => h('option', { value: z }))),
      field(t('defaultLang'), bind(root, select('lang', LANGS, draft.defaultLang, { empty: false }), 'defaultLang')),
      field(t('officialChannels'), bind(root, select('oc', opts('source'), draft.officialChannels, { multiple: true }), 'officialChannels')),
      field(t('historicalWeeks'), bind(root, input('hw', draft.historicalWeeks, 'number', { min: 1 }), 'historicalWeeks', Number)),
      field(t('dupDays'), bind(root, input('dd', draft.dup.days, 'number', { min: 1 }), 'dup.days', Number)),
      field(t('dupLevel'), bind(root, select('dl', [...new Set([...S.ous.values()].map(o => o.level))].sort().map(l => ({ value: String(l), label: 'L' + l })), String(draft.dup.level), { empty: false }), 'dup.level', Number)),
      field(t('neighboursL'), bind(root, input('nb', (draft.enrichNeighbours || []).join(', ')), 'enrichNeighbours', v => v.split(',').map(x => x.trim()).filter(Boolean)), { hint: t('neighboursHint') }),
      field(t('mapTilesL'), bind(root, input('mt', draft.mapTiles.url, 'text'), 'mapTiles.url', v => v.trim()), { hint: t('mapTilesHint') }),
      h('label', { class: 'check' }, bind(root, checkbox('dt', draft.dup.text), 'dup.text'), t('dupText')),
      h('label', { class: 'check' }, bind(root, checkbox('an', draft.autoNotify), 'autoNotify'), t('autoNotify')),
      h('div', { class: 'span2' }, h('h4', null, t('reportSettings'))),
      field(t('reportOrg'), bind(root, input('ro', draft.reportOrg || '', 'text', { placeholder: 'Ministry of Health' }), 'reportOrg')),
      field(t('emailFooter'), bind(root, input('ef', draft.emailFooter || '', 'text', { placeholder: 'Signal management · Ministry of Health' }), 'emailFooter')));
  },
  hazards(root) {
    const rows = OPTION_CODES.hazard.map(code => h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: (draft.hazards[code] || {}).enabled !== false, onchange: (e) => { draft.hazards[code] = { enabled: e.target.checked }; mark(root); } })), h('td', null, h('code', null, code)), h('td', null, optLabel('hazardGroup', hazardGroupOf(code))), h('td', null, optLabel('hazard', code))));
    const custom = (draft.customHazards || []).map((x, i) => h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: x.enabled !== false, onchange: (e) => { x.enabled = e.target.checked; mark(root); } })), h('td', null, h('code', null, x.code)), h('td', null, optLabel('hazardGroup', hazardGroupOf(x.code))), h('td', null, `${x.en} / ${x.fr || ''} / ${x.ar || ''}`)));
    return h('div', null,
      h('div', { class: 'card' }, h('h3', null, t('defaultLeadSector')), h('div', { class: 'form-grid' }, OPTION_CODES.hazardGroup.map(g => field(optLabel('hazardGroup', g), bind(root, select('ls_' + g, opts('sector'), draft.leadSector[g], { empty: false }), 'leadSector.' + g))))),
      h('div', { class: 'card' }, h('h3', null, t('tabHazards')), h('button', { class: 'btn', onclick: () => addHazard(root) }, '+ ' + t('addHazard')),
        h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('enabled'), t('code'), t('group'), t('label')].map(x => h('th', null, x)))), h('tbody', null, rows, custom))),
      h('div', { class: 'card' }, h('h3', null, 'High-threat hazards (QIRA before verification)'), bind(root, select('ht', opts('hazard'), draft.risk.highThreat, { multiple: true }), 'risk.highThreat')));
  },
  sla(root) {
    const s = draft.sla;
    return h('div', { class: 'card form-grid' },
      field(t('slaDetection'), bind(root, input('d', s.detectionD, 'number', { min: 1 }), 'sla.detectionD', Number)), field(t('slaNotification'), bind(root, input('n', s.notificationH, 'number', { min: 1 }), 'sla.notificationH', Number)),
      field(t('slaResponse'), bind(root, input('r', s.responseD, 'number', { min: 1 }), 'sla.responseD', Number)), field(t('slaTriage'), bind(root, input('t', s.triageH, 'number', { min: 1 }), 'sla.triageH', Number)),
      field(t('slaVerification'), bind(root, input('v', s.verificationH, 'number', { min: 1 }), 'sla.verificationH', Number)), field(t('slaRisk'), bind(root, input('ra', s.riskH, 'number', { min: 1 }), 'sla.riskH', Number)),
      field(t('slaWarn'), bind(root, input('w', s.warnPct, 'number', { min: 10, max: 100 }), 'sla.warnPct', Number)),
      h('div', { class: 'span2' }, h('h4', null, t('reviewDefaults')), h('div', { class: 'form-grid' }, ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'].map(r => field(optLabel('risk', r), bind(root, input('rv' + r, s.review[r], 'number', { min: 1 }), 'sla.review.' + r, Number))))));
  },
  definitions(root) {
    const list = draft.definitions;
    return h('div', { class: 'card' }, h('button', { class: 'btn', onclick: () => { list.push({ code: 'DEF_' + Date.now().toString(36).toUpperCase(), sector: 'HUMAN', en: '', fr: '' }); mark(root); renderAdmin(root); } }, '+ ' + t('add')),
      h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('code'), t('sector'), 'English', 'Français', ''].map(x => h('th', null, x)))),
        h('tbody', null, list.map((d, i) => h('tr', null, h('td', null, h('code', null, d.code)), h('td', null, bind(root, select('s' + i, opts('sector'), d.sector, { empty: false }), `definitions.${i}.sector`)),
          h('td', null, bind(root, textarea('en' + i, d.en, 2), `definitions.${i}.en`)), h('td', null, bind(root, textarea('fr' + i, d.fr, 2), `definitions.${i}.fr`)),
          h('td', null, h('button', { class: 'link danger', onclick: () => { list.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove'))))))));
  },
  ibs(root) {
    const rules = draft.ibsRules; const prog = h('span', { class: 'muted' });
    const deSel = (i, val) => { const s = select('de' + i, [], val); loadDes().then(des => { for (const d of des) s.appendChild(h('option', { value: d.id, selected: d.id === val }, d.displayName)); }); return bind(root, s, `ibsRules.${i}.dataElement`); };
    const weeksBack = input('wb', '1', 'number', { min: 1, max: 104, style: { width: '6em' } });
    const closeHist = h('input', { type: 'checkbox', checked: true });
    const lastScanP = h('p', { class: 'muted' });
    dsGet('ibs-state', null).catch(() => null).then(st => { const ls = (st && st.lastScan) || cfg().lastScan; if (ls) lastScanP.textContent = t('lastScan', { d: fmtDateTime(ls.at) + ' · ' + JSON.stringify(ls.result) }); });
    return h('div', null, h('div', { class: 'card' }, h('p', null, t('ibsIntro')), lastScanP,
      h('div', { class: 'filter-row' }, h('button', { class: 'btn', onclick: () => { rules.push({ id: 'ibs_' + Date.now().toString(36), name: '', dataElement: '', hazard: 'BIO_OTHER', type: 'ABSOLUTE', value: 1, min: 1, weeks: 8, level: 4, enabled: true }); mark(root); renderAdmin(root); } }, '+ ' + t('addRule')),
        h('button', { class: 'btn', disabled: !draft.ibsDataSet, onclick: async () => { draft.ibsRules = await seedRules(draft.ibsDataSet); mark(root); renderAdmin(root); } }, '↺ ' + t('seedDefaults')),
        h('label', { class: 'inline' }, t('weeksToScan'), weeksBack),
        h('label', { class: 'check' }, closeHist, t('closeHistorical')),
        h('button', { class: 'btn', disabled: dirty, onclick: async (e) => { e.target.disabled = true; try {
          const res = await runScan({ weeksBack: Number(weeksBack.value) || 1, dryRun: true, onProgress: (i, n) => { prog.textContent = t('scanning', { i, n }); } });
          prog.textContent = '';
          modal({ title: t('scanPreview'), body: h('div', null,
            h('p', null, t('scanPreviewSummary', { c: res.created, h: res.historical, s: res.skipped })),
            res.errors.length ? h('div', { class: 'notice warn' }, res.errors.slice(0, 5).join('; ')) : null,
            h('div', { class: 'table-wrap', style: { maxHeight: '50vh' } }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('ruleName'), t('location'), t('period'), t('observed'), t('threshold'), ''].map(x => h('th', null, x)))),
              h('tbody', null, res.preview.map(p => h('tr', null, h('td', null, p.rule), h('td', null, p.ou), h('td', null, p.pe), h('td', null, String(p.observed)), h('td', null, String(p.threshold)), h('td', null, p.historical ? t('historical') : '')))))),
            res.preview.length < res.created ? h('p', { class: 'muted' }, `+ ${res.created - res.preview.length}`) : null), wide: true, cancelLabel: t('close') });
        } finally { e.target.disabled = false; } } }, '👁 ' + t('previewScan')),
        h('button', { class: 'btn btn-primary', disabled: dirty, title: dirty ? t('save') + ' first' : '', onclick: async (e) => { e.target.disabled = true; try { const res = await runScan({ weeksBack: Number(weeksBack.value) || 1, closeHistorical: closeHist.checked, onProgress: (i, n) => { prog.textContent = t('scanning', { i, n }); } }); await dsSet('ibs-state', { lastScan: { at: new Date().toISOString(), by: S.me.username, result: { created: res.created, historical: res.historical, updated: res.updated, skipped: res.skipped } } }).catch(x => console.warn('ibs-state', x)); await loadSignals(); toast(t('scanDone', { c: res.created, u: res.updated, s: res.skipped }) + (res.errors.length ? ` (${res.errors.length} errors: ${res.errors.slice(0, 2).join('; ')})` : ''), res.errors.length ? 'warn' : 'ok', 10000); renderAdmin(root); } finally { e.target.disabled = false; } } }, '▶ ' + t('runScan')), prog)),
      h('div', { class: 'card table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('enabled'), t('ruleName'), t('dataElement'), t('hazard'), t('ruleType'), t('ruleValue'), t('ruleMin'), t('ruleWeeks'), t('ruleLevel'), ''].map(x => h('th', null, x)))),
        h('tbody', null, rules.map((r, i) => h('tr', null, h('td', null, bind(root, checkbox('en' + i, r.enabled !== false), `ibsRules.${i}.enabled`)), h('td', null, bind(root, input('n' + i, r.name), `ibsRules.${i}.name`)), h('td', null, deSel(i, r.dataElement)),
          h('td', null, bind(root, select('h' + i, opts('hazard'), r.hazard, { empty: false }), `ibsRules.${i}.hazard`)), h('td', null, bind(root, select('t' + i, [{ value: 'ABSOLUTE', label: t('absolute') }, { value: 'MEAN_SD', label: t('meanSd') }, { value: 'PCT', label: t('pctIncrease') }], r.type, { empty: false }), `ibsRules.${i}.type`)),
          h('td', null, bind(root, input('v' + i, r.value, 'number', { step: 'any', style: { width: '5em' } }), `ibsRules.${i}.value`, Number)), h('td', null, bind(root, input('m' + i, r.min, 'number', { style: { width: '5em' } }), `ibsRules.${i}.min`, Number)),
          h('td', null, bind(root, input('w' + i, r.weeks, 'number', { style: { width: '4em' } }), `ibsRules.${i}.weeks`, Number)), h('td', null, bind(root, input('l' + i, r.level, 'number', { min: 1, max: 5, style: { width: '4em' } }), `ibsRules.${i}.level`, Number)),
          h('td', null, h('button', { class: 'link danger', onclick: () => { rules.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove')))))))));
  },
  risk(root) {
    const ta = textarea('qira', JSON.stringify(draft.risk.qira, null, 2), 24); ta.classList.add('mono');
    const err = h('div', { class: 'form-error' });
    ta.addEventListener('input', () => { try { draft.risk.qira = JSON.parse(ta.value); err.textContent = ''; mark(root); } catch (e) { err.textContent = t('invalidJson', { e: e.message }); } });
    return h('div', { class: 'card' }, h('div', { class: 'notice warn' }, t('qiraNote')),
      field(t('raTool') + ' (default)', bind(root, select('dt', opts('raTool'), draft.risk.defaultTool, { empty: false }), 'risk.defaultTool')),
      h('h3', null, 'QIRA – ' + t('editJson')), h('p', { class: 'sub' }, 'domains[].questions[] (code, en, fr, ar) · scoring[] rules use domain codes and "flags" · actions{risk: [action type codes]}'), ta, err);
  },
  contacts(root) {
    const list = draft.contacts;
    const COLS = ['name', 'email', 'phone', 'organisation', 'sector', 'level', 'role', 'language'];
    const exportCsv = () => download(`signal-contacts-${new Date().toISOString().slice(0, 10)}.csv`, [COLS.join(','), ...list.map(c => COLS.map(k => csvEscape(c[k] || '')).join(','))].join('\n'));
    const fileIn = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, onchange: async () => {
      const f = fileIn.files[0]; if (!f) return; const text = (await f.text()).replace(/^\uFEFF/, '');
      const rows = parseCsv(text); if (rows.length < 2) return toast(t('csvEmpty'), 'error');
      const head = rows[0].map(x => x.trim().toLowerCase()); const idx = Object.fromEntries(COLS.map(k => [k, head.indexOf(k)]));
      if (idx.email < 0 || idx.name < 0) return toast(t('csvNeedCols'), 'error');
      let added = 0, updated = 0, skipped = 0; const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      for (const r of rows.slice(1)) {
        const rec = Object.fromEntries(COLS.map(k => [k, idx[k] > -1 ? (r[idx[k]] || '').trim() : '']));
        if (!rec.email || !emailRe.test(rec.email)) { skipped++; continue; }
        if (rec.sector && !OPTION_CODES.sector.includes(rec.sector.toUpperCase())) { const m = OPTION_CODES.sector.find(c => optLabel('sector', c).toLowerCase() === rec.sector.toLowerCase()); rec.sector = m || ''; } else rec.sector = (rec.sector || '').toUpperCase();
        const ex = list.find(c => (c.email || '').toLowerCase() === rec.email.toLowerCase());
        if (ex) { Object.assign(ex, Object.fromEntries(Object.entries(rec).filter(([, v]) => v))); updated++; } else { list.push({ id: newUid(), ...rec }); added++; }
      }
      fileIn.value = ''; mark(root); renderAdmin(root); toast(t('csvImported', { a: added, u: updated, s: skipped }), skipped ? 'warn' : 'ok', 8000);
    } });
    const tmpl = () => download('signal-contacts-template.csv', COLS.join(',') + '\nAmina Hassan,amina@example.org,+000 000 0000,Ministry of Agriculture,ANIMAL,national,Focal point,fr');
    return h('div', { class: 'card' }, h('p', { class: 'sub' }, t('contactsIntro')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { list.push({ id: newUid(), name: '', email: '', organisation: '', sector: '' }); mark(root); renderAdmin(root); } }, '+ ' + t('addContact')),
        h('button', { class: 'btn', onclick: () => fileIn.click() }, '⬆ ' + t('importCsv')), h('button', { class: 'btn', onclick: exportCsv, disabled: !list.length }, '⬇ ' + t('exportCsv')), h('button', { class: 'link', onclick: tmpl }, t('csvTemplate')), fileIn),
      h('p', { class: 'sub' }, t('csvHelp', { cols: COLS.join(', ') })),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('contactName'), t('email'), t('phone'), t('organisation'), t('sector'), t('level'), t('role'), t('language'), ''].map(x => h('th', null, x)))),
        h('tbody', null, list.map((c, i) => h('tr', null, h('td', null, bind(root, input('n' + i, c.name), `contacts.${i}.name`)), h('td', null, bind(root, input('e' + i, c.email, 'email'), `contacts.${i}.email`)),
          h('td', null, bind(root, input('p' + i, c.phone || '', 'tel'), `contacts.${i}.phone`)), h('td', null, bind(root, input('o' + i, c.organisation), `contacts.${i}.organisation`)), h('td', null, bind(root, select('s' + i, opts('sector'), c.sector), `contacts.${i}.sector`)),
          h('td', null, bind(root, select('lv' + i, [{ value: 'national', label: t('national') }, { value: 'region', label: t('region') }, { value: 'district', label: t('district') }, { value: 'international', label: t('international') }], c.level), `contacts.${i}.level`)),
          h('td', null, bind(root, input('r' + i, c.role || ''), `contacts.${i}.role`)), h('td', null, bind(root, select('lg' + i, LANGS, c.language), `contacts.${i}.language`)),
          h('td', null, h('button', { class: 'link danger', onclick: () => { list.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove')))))))));
  },
  templates(root) {
    const list = draft.templates;
    return h('div', null, h('div', { class: 'card' }, h('p', null, t('placeholders') + ': ', PLACEHOLDERS.map(p => h('code', { class: 'ph' }, p))),
      h('button', { class: 'btn', onclick: () => { list.push({ id: 'tpl_' + Date.now().toString(36), name: 'New template', lang: draft.defaultLang, subject: '[Signal {{key}}] ', body: '{{title}}\n\n{{link}}' }); mark(root); renderAdmin(root); } }, '+ ' + t('addTemplate'))),
      list.map((tp, i) => h('div', { class: 'card form-grid' },
        field(t('templateName'), bind(root, input('n' + i, tp.name), `templates.${i}.name`)), field(t('templateLang'), bind(root, select('l' + i, LANGS, tp.lang, { empty: false }), `templates.${i}.lang`)),
        h('div', { class: 'span2' }, field(t('subject'), bind(root, input('s' + i, tp.subject), `templates.${i}.subject`))),
        h('div', { class: 'span2' }, (() => { const ed = richEditor('b' + i, tp.body, { placeholders: PLACEHOLDERS, minHeight: 160 }); ed.addEventListener('input', () => { tp.body = ed.getHtml(); mark(root); }); return field(t('body') + ' (HTML)', ed); })()),
        h('div', { class: 'span2 form-actions' }, h('code', { class: 'sub' }, tp.id), h('button', { class: 'link danger', onclick: () => { if (draft.rules.some(r => r.templateId === tp.id)) return toast('Used by a notification rule', 'warn'); list.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove'))))));
  },
  rules(root) {
    const list = draft.rules;
    const trig = [{ value: 'CREATED', label: t('trigCreated') }, { value: 'STAGE', label: t('trigStage') }, { value: 'DECISION', label: t('trigDecision') }, { value: 'HIGH_RISK', label: t('trigHighRisk') }, { value: 'OVERDUE', label: t('trigOverdue') }];
    return h('div', null, h('div', { class: 'card' }, h('p', { class: 'sub' }, t('rulesIntro')),
      h('button', { class: 'btn', onclick: () => { list.push({ id: 'r_' + Date.now().toString(36), enabled: true, trigger: 'CREATED', templateId: draft.templates[0].id, userGroups: [], users: [], contacts: [], emails: '', includeOwner: false, inbox: true, hazardGroups: [], minRisk: '' }); mark(root); renderAdmin(root); } }, '+ ' + t('addRuleN'))),
      list.map((r, i) => h('div', { class: 'card form-grid' },
        h('label', { class: 'check' }, bind(root, checkbox('e' + i, r.enabled), `rules.${i}.enabled`), t('enabled')),
        field(t('ruleTrigger'), bind(root, select('t' + i, trig, r.trigger, { empty: false }), `rules.${i}.trigger`)),
        field(t('stage') + ' (' + t('trigStage') + ')', bind(root, select('st' + i, opts('stage'), r.stage), `rules.${i}.stage`)),
        field(t('template'), bind(root, select('tp' + i, draft.templates.map(x => ({ value: x.id, label: `${x.name} (${x.lang})` })), r.templateId, { empty: false }), `rules.${i}.templateId`)),
        field(t('userGroupsL'), bind(root, select('g' + i, Object.keys(IDS.userGroups).map(k => ({ value: k, label: UG_NAMES[k] })), r.userGroups, { multiple: true }), `rules.${i}.userGroups`)),
        field(t('contactsL'), bind(root, select('c' + i, draft.contacts.map(c => ({ value: c.id, label: `${c.name} <${c.email}>` })), r.contacts, { multiple: true }), `rules.${i}.contacts`)),
        field(t('usersL') + ' (' + t('username') + ')', bind(root, input('u' + i, (r.users || []).join(', ')), `rules.${i}.users`, (v) => v.split(/[,\s]+/).filter(Boolean))),
        field(t('extraEmails'), bind(root, input('m' + i, r.emails), `rules.${i}.emails`)),
        field(t('ruleFilterHazard'), bind(root, select('hg' + i, opts('hazardGroup'), r.hazardGroups, { multiple: true }), `rules.${i}.hazardGroups`)),
        field(t('ruleFilterRisk'), bind(root, select('mr' + i, opts('risk'), r.minRisk), `rules.${i}.minRisk`)),
        h('label', { class: 'check' }, bind(root, checkbox('o' + i, r.includeOwner), `rules.${i}.includeOwner`), t('includeOwner')),
        h('label', { class: 'check' }, bind(root, checkbox('ib' + i, r.inbox), `rules.${i}.inbox`), t('alsoInbox')),
        h('div', { class: 'span2 form-actions' }, h('button', { class: 'link danger', onclick: () => { list.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove'))))));
  },
  s717(root) {
    if (!draft.taxonomy || !draft.taxonomy.length) draft.taxonomy = JSON.parse(JSON.stringify(DEFAULT_TAXONOMY));
    if (!draft.related) draft.related = { days: 7, level: draft.dup.level };
    const list = draft.taxonomy;
    return h('div', null,
      h('div', { class: 'card form-grid' }, h('div', { class: 'span2' }, h('h3', null, t('relatedSettings'))),
        field(t('relatedDays'), bind(root, input('rd', draft.related.days, 'number', { min: 1, max: 60 }), 'related.days', Number)),
        field(t('relatedLevel'), bind(root, select('rl', [...new Set([...S.ous.values()].map(o => o.level))].sort().map(l => ({ value: String(l), label: 'L' + l })), String(draft.related.level), { empty: false }), 'related.level', Number))),
      h('div', { class: 'card' }, h('h3', null, t('taxonomyTitle')), h('p', { class: 'sub' }, t('taxonomyHelp')),
        h('div', { class: 'btn-row' }, h('button', { class: 'btn', onclick: () => { list.push({ code: 'NAT_' + Date.now().toString(36).toUpperCase(), theme: 'NATIONAL', themeEn: 'National category', themeFr: 'Catégorie nationale', bottleneck: '', enabler: '', mapsTo: '' }); mark(root); renderAdmin(root); } }, '+ ' + t('addCategory')),
          h('button', { class: 'link', onclick: () => { draft.taxonomy = JSON.parse(JSON.stringify(DEFAULT_TAXONOMY)).concat(list.filter(x => x.code.startsWith('NAT_'))); mark(root); renderAdmin(root); } }, t('resetAnnexA'))),
        h('div', { class: 'table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('code'), t('theme'), t('bottleneck'), t('enabler'), t('mapsTo'), ''].map(x => h('th', null, x)))),
          h('tbody', null, list.map((x, i) => h('tr', null, h('td', null, h('code', null, x.code)), h('td', null, x.code.startsWith('NAT_') ? bind(root, input('th' + i, x.themeEn), `taxonomy.${i}.themeEn`) : x.themeEn),
            h('td', null, bind(root, textarea('b' + i, x.bottleneck, 2), `taxonomy.${i}.bottleneck`)), h('td', null, bind(root, textarea('e' + i, x.enabler, 2), `taxonomy.${i}.enabler`)),
            h('td', null, x.code.startsWith('NAT_') ? bind(root, select('m' + i, DEFAULT_TAXONOMY.map(d => ({ value: d.code, label: d.bottleneck.slice(0, 60) })), x.mapsTo), `taxonomy.${i}.mapsTo`) : h('span', { class: 'muted' }, 'Annex A')),
            h('td', null, x.code.startsWith('NAT_') ? h('button', { class: 'link danger', onclick: () => { list.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove')) : null))))))));
  },
  ai(root) {
    const a = draft.ai = { ...aiCfg(), ...(draft.ai || {}) };
    const prov = select('prov', Object.entries(PROVIDERS).map(([k, p]) => ({ value: k, label: p.label })), a.provider);
    const chosen = PROVIDERS[a.provider] || { endpoint: '', model: '', models: [] };
    const ep = input('ep', a.endpoint || chosen.endpoint, 'url');
    const model = input('model', a.model || chosen.model, 'text', { list: 'models' });
    const models = h('datalist', { id: 'models' }, (chosen.models || []).map(m => h('option', { value: m })));
    const key = input('key', '', 'password', { autocomplete: 'new-password', placeholder: t('aiKeyPlaceholder') });
    const status = h('div', { class: 'sub' }, t('loading'));
    const routeSel = input('rc', a.routeCode || AI_ROUTE_CODE);
    findRoute(a.routeCode || AI_ROUTE_CODE).then(r => { status.textContent = r ? `✓ ${t('aiRouteOk')}: ${r.name} → ${r.url}` : '✕ ' + t('aiRouteMissing'); }).catch(e => { status.textContent = e.message; });
    prov.addEventListener('change', () => { const p = PROVIDERS[prov.value] || { endpoint: '', model: '', models: [] }; a.provider = prov.value; if (!a.provider) a.enabled = false; enable.checked = !!a.enabled; enable.disabled = !a.provider; showHosted(); ep.value = p.endpoint; model.value = p.model; a.endpoint = ''; a.model = p.model; mark(root); models.innerHTML = ''; (p.models || []).forEach(m => models.appendChild(h('option', { value: m }))); hint.textContent = p.local ? t('aiLocalHint') : t('aiKeyHint'); });
    ep.addEventListener('input', () => { a.endpoint = ep.value; mark(root); }); model.addEventListener('input', () => { a.model = model.value; mark(root); });
    const enable = bind(root, checkbox('en', a.enabled && !!a.provider), 'ai.enabled'); enable.disabled = !a.provider; enable.addEventListener('change', () => showHosted());
    const hostedBox = h('div', { class: 'notice warn span2' }); const showHosted = () => { const p = hostedProvider(a); hostedBox.hidden = !p; hostedBox.textContent = t('aiHosted', { p }); }; showHosted();
    const hint = h('p', { class: 'sub' }, chosen.local ? t('aiLocalHint') : t('aiKeyHint'));
    const out = h('pre', { class: 'report small', hidden: true });
    return h('div', null, h('div', { class: 'card form-grid' },
      h('div', { class: 'span2' }, h('p', null, t('aiIntro'))),
      hostedBox, h('label', { class: 'check span2' }, enable, t('aiEnable')),
      field(t('aiProvider'), prov), field(t('aiModel'), model), models,
      h('div', { class: 'span2' }, field(t('aiEndpoint'), ep)),
      field(t('aiKey'), key), h('div', null, hint),
      h('div', { class: 'span2 btn-row' },
        h('button', { class: 'btn btn-primary', onclick: async (e) => { if (!prov.value) return toast(t('aiChooseProvider'), 'error'); e.target.disabled = true; try { const r = await saveAiRoute({ provider: prov.value, endpoint: ep.value, key: key.value.trim() }); key.value = ''; a.routeCode = AI_ROUTE_CODE; mark(root); status.textContent = `✓ ${t('aiRouteOk')}: ${r.name} → ${r.url}`; toast(t('aiRouteSaved')); } catch (x) { toast(x.message, 'error'); } finally { e.target.disabled = false; } } }, '🔐 ' + t('aiSaveRoute')),
        h('button', { class: 'btn', onclick: async (e) => { e.target.disabled = true; out.hidden = false; out.textContent = t('loading'); try { const prev = cfg().ai; cfg().ai = { ...a }; const r = await aiChat([{ role: 'user', content: 'Reply with the single word OK.' }], { maxTokens: 10 }); cfg().ai = prev; out.textContent = `✓ ${r.provider}/${r.model} · ${r.ms} ms · "${r.text.trim().slice(0, 60)}"`; } catch (x) { out.textContent = '✕ ' + x.message; } finally { e.target.disabled = false; } } }, '▶ ' + t('aiTest'))),
      h('div', { class: 'span2' }, status, out)),
      h('div', { class: 'card form-grid' }, h('div', { class: 'span2' }, h('h3', null, t('aiPrivacy'))),
        h('label', { class: 'check span2' }, bind(root, checkbox('st', a.shareTitle), 'ai.shareTitle'), t('aiShareTitle')),
        h('label', { class: 'check span2' }, bind(root, checkbox('ac', a.allowConfidential), 'ai.allowConfidential'), t('aiAllowConfidential')),
        h('label', { class: 'check span2' }, bind(root, checkbox('at', a.autoAtTriage), 'ai.autoAtTriage'), t('aiAutoTriage')),
        field(t('aiAdvancedRoute'), bind(root, routeSel, 'ai.routeCode'), { hint: t('aiAdvancedRouteHint') })));
  },
  sources(root) {
    const saved = draft.enrichSources = draft.enrichSources || [];
    const list = allSources().map(s => ({ ...s, ...(saved.find(x => x.id === s.id) || {}) }));
    const upd = (src, patch) => { const i = saved.findIndex(x => x.id === src.id); if (i > -1) Object.assign(saved[i], patch); else saved.push({ id: src.id, ...patch }); mark(root); };
    const log = h('pre', { class: 'report small', hidden: true });
    return h('div', null, h('div', { class: 'card' }, h('p', null, t('sourcesIntro')),
      h('div', { class: 'btn-row' }, h('button', { class: 'btn btn-primary', onclick: async (e) => { e.target.disabled = true; log.hidden = false; log.textContent = t('loading'); try { const r = await ensureSourceRoutes(); log.textContent = r.map(x => `${x.ok ? '✓' : '✕'} ${x.id}${x.error ? ' – ' + x.error : ''}`).join('\n'); } finally { e.target.disabled = false; } } }, '🔌 ' + t('createConnections')),
        h('button', { class: 'btn', onclick: () => addSource(root, saved) }, '+ ' + t('addSource'))), log),
      h('div', { class: 'card table-wrap' }, h('table', { class: 'table compact' }, h('thead', null, h('tr', null, [t('enabled'), t('source'), t('type'), t('url'), t('note'), ''].map(x => h('th', null, x)))),
        h('tbody', null, list.map(src => h('tr', null, h('td', null, h('input', { type: 'checkbox', checked: !!src.enabled, onchange: (e) => upd(src, { enabled: e.target.checked }) })), h('td', null, src.name, h('div', { class: 'sub' }, t('viaRoute'))), h('td', null, src.type),
          h('td', { class: 'small' }, src.type === 'pubmed' || src.type === 'whodon' ? h('span', { class: 'muted' }, t('builtIn')) : h('input', { value: src.url || '', class: 'wide-input', onchange: (e) => upd(src, { url: e.target.value.trim() }) }),
            src.type === 'reliefweb' ? h('input', { value: src.appname || '', placeholder: 'appname', onchange: (e) => upd(src, { appname: e.target.value.trim() }) }) : null),
          h('td', { class: 'small' }, src.note || ''),
          h('td', null, src.mode === 'route' ? h('button', { class: 'link', onclick: () => credentialForm(src) }, '🔑 ' + t('credential')) : null, !DEFAULT_SOURCES.some(d => d.id === src.id) ? h('button', { class: 'link danger', onclick: () => { const i = saved.findIndex(x => x.id === src.id); saved.splice(i, 1); mark(root); renderAdmin(root); } }, t('remove')) : null)))))));
  },
  users(root) {
    const box = h('div', null, h('p', { class: 'loading' }, t('loading')));
    (async () => {
      const cards = [];
      for (const [k, id] of Object.entries(IDS.userGroups)) {
        let g; try { g = await get(`/userGroups/${id}?fields=id,name,users[id,username,displayName,email]`); } catch { continue; }
        const add = input('u_' + k, '', 'text', { placeholder: t('username') });
        cards.push(h('div', { class: 'card' }, h('h3', null, g.name), h('ul', { class: 'plain' }, (g.users || []).map(u => h('li', null, `${u.displayName} (${u.username})`, u.email ? h('span', { class: 'sub' }, ' · ' + u.email) : h('span', { class: 'sub warn' }, ' · no email'), ' ',
          h('button', { class: 'link danger', onclick: async () => { await del(`/userGroups/${id}/users/${u.id}`); toast(t('saved')); renderAdmin(root); } }, t('remove'))))),
          h('div', { class: 'filter-row' }, add, h('button', { class: 'btn', onclick: async () => { const r = await get(`/users?filter=username:eq:${encodeURIComponent(add.value.trim())}&fields=id`); const u = (r.users || [])[0]; if (!u) return toast(t('username') + ': ?', 'error'); await post(`/userGroups/${id}/users/${u.id}`); toast(t('saved')); renderAdmin(root); } }, t('addMember')))));
      }
      mount(box, h('p', { class: 'notice' }, t('usersIntro')), cards.length ? cards : emptyState(t('notInstalled')));
    })();
    return box;
  },
  history(root) {
    const box = h('div', null, t('loading'));
    dsGet('config-history', []).then(hist => mount(box, (hist || []).length ? h('table', { class: 'table compact card' }, h('tbody', null, hist.map((c, i) => h('tr', null, h('td', null, fmtDateTime(c.updatedAt)), h('td', null, c.updatedBy || ''), h('td', null, h('button', { class: 'link', onclick: () => { draft = { ...JSON.parse(JSON.stringify(c)), contacts: JSON.parse(JSON.stringify(cfg().contacts || [])), rules: (c.rules || []).map(r => ({ ...r, emails: ((cfg().rules || []).find(x => x.id === r.id) || {}).emails || '' })) }; draft.mapTiles = draft.mapTiles || { url: '' }; mark(root); tab = 'general'; renderAdmin(root); toast('Revision loaded – press Save to restore'); } }, 'Restore')))))) : emptyState('—')));
    return box;
  }
};

let desCache = null;
async function loadDes() { if (desCache) return desCache; if (!draft.ibsDataSet) return []; const ds = await get(`/dataSets/${draft.ibsDataSet}?fields=dataSetElements[dataElement[id,displayName]]`).catch(() => ({ dataSetElements: [] })); desCache = ds.dataSetElements.map(x => x.dataElement).sort((a, b) => a.displayName.localeCompare(b.displayName)); return desCache; }

function addHazard(root) {
  modal({ title: t('addHazard'), body: h('div', null, field(t('group'), select('group', opts('hazardGroup'), 'BIOLOGICAL', { empty: false })), field(t('code') + ' (A–Z, _)', input('code', '', 'text', { pattern: '[A-Z0-9_]+' }), { required: true }), field('English', input('en'), { required: true }), field('Français', input('fr')), field('العربية', input('ar'))),
    onSubmit: async (form, err) => {
      const v = formValues(form); const prefix = Object.entries(GROUP_OF_PREFIX).find(([, g]) => g === v.group)[0];
      const code = (prefix + '_' + v.code.toUpperCase().replace(/[^A-Z0-9_]/g, '')).slice(0, 50);
      if (OPTION_CODES.hazard.includes(code) || draft.customHazards.some(x => x.code === code)) { err(t('code') + ' exists'); return false; }
      // add the option to the DHIS2 option set so data and analytics accept it
      const os = await get(`/optionSets/${IDS.optionSets.hazard}?fields=id,name,code,valueType,options[id]`);
      const optId = newUid();
      await post('/metadata?importStrategy=CREATE_AND_UPDATE&mergeMode=MERGE', { options: [{ id: optId, code, name: v.en, optionSet: { id: os.id }, sortOrder: os.options.length + 1 }], optionSets: [{ ...os, options: [...os.options, { id: optId }] }] });
      draft.customHazards.push({ code, en: v.en, fr: v.fr, ar: v.ar, enabled: true, optionId: optId }); mark(root); renderAdmin(root); return true;
    } });
}

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false; const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function addSource(root, saved) {
  modal({ title: t('addSource'), body: h('div', null, field(t('sourceName'), input('name'), { required: true }), field(t('type'), select('type', [{ value: 'rss', label: 'RSS / Atom feed (filtered by keywords)' }, { value: 'rss-query', label: 'RSS search URL with {q}' }, { value: 'json', label: 'JSON API with {q}' }], 'rss', { empty: false })),
    field(t('url'), input('url', '', 'url', { placeholder: 'https://example.org/feed' }), { required: true }), field('JSON items path / title / url / date fields', input('map', '', 'text', { placeholder: 'items|title|url|date' }))),
    onSubmit: async (form, err) => { const v = formValues(form); if (!v.name || !/^https:\/\//.test(v.url)) { err('https URL'); return false; } const [itemsPath, titleField, urlField, dateField] = (v.map || '').split('|'); saved.push({ id: 'src_' + Date.now().toString(36), name: v.name, type: v.type, url: v.url, mode: 'route', enabled: true, kind: 'custom', itemsPath, titleField, urlField, dateField }); mark(root); renderAdmin(root); toast(t('createConnectionsAfter')); return true; } });
}
function credentialForm(src) {
  modal({ title: '🔑 ' + src.name, body: h('div', null, h('p', { class: 'sub' }, t('credentialHelp')), field(t('headerName'), input('hn', 'Authorization'), { required: true }), field(t('headerValue'), input('hv', '', 'password', { autocomplete: 'new-password', placeholder: 'Bearer …' }), { required: true })),
    onSubmit: async (form, err) => { const v = formValues(form); try { await setSourceCredential(src, v.hn, v.hv); toast(t('saved')); return true; } catch (e) { err(e.message); return false; } } });
}
