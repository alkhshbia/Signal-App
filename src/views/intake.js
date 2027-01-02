import { MASKED_REPORT } from '../restricted.js';
import { h, mount, field, select, input, textarea, formValues, missingRequired, toast, modal, utcStamp, fmtDate } from '../ui.js';
import { t, optLabel, getLang } from '../i18n.js';
import { S, can, findDuplicates, ouLabel, ouName } from '../store.js';
import { cfg, enabledHazards, hazardGroupOf } from '../config.js';
import { OPTION_CODES } from '../ids.js';
import { orgUnitPicker, stageBadge } from '../components.js';
import { createSignal, addEvents } from '../workflow.js';

export function renderIntake(root) {
  if (!can('create')) return mount(root, h('div', { class: 'empty' }, t('noAccess')));
  const c = cfg(); const L = getLang();
  const opts = (set, codes) => (codes || OPTION_CODES[set]).map(x => ({ value: x, label: optLabel(set, x) }));
  const hazardSel = select('hazard', [], '');
  const groupSel = select('hazardGroup', opts('hazardGroup'), '');
  const leadSel = select('leadSector', opts('sector'), '');
  const fillHazards = () => {
    const g = groupSel.value; hazardSel.innerHTML = ''; hazardSel.appendChild(h('option', { value: '' }, '—'));
    for (const code of enabledHazards().filter(x => !g || hazardGroupOf(x) === g)) hazardSel.appendChild(h('option', { value: code }, optLabel('hazard', code)));
    if (g && !leadSel.value) leadSel.value = c.leadSector[g] || '';
  };
  groupSel.addEventListener('change', () => { leadSel.value = c.leadSector[groupSel.value] || ''; fillHazards(); });
  hazardSel.addEventListener('change', () => { if (!groupSel.value && hazardSel.value) { groupSel.value = hazardGroupOf(hazardSel.value); leadSel.value = c.leadSector[groupSel.value] || ''; } if ((c.animalHazards || []).includes(hazardSel.value)) { const b = sectorBoxes.querySelector('input[value=ANIMAL]'); if (b) b.checked = true; } });
  fillHazards();
  const sectorBoxes = h('div', { class: 'checks' }, OPTION_CODES.sector.map(s => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'sectors_' + s, value: s }), optLabel('sector', s))));
  const defs = (c.definitions || []).map(d => ({ value: d.code, label: (d[L] || d.en) }));
  const ou = orgUnitPicker('orgUnit', (S.me.organisationUnits || []).length === 1 && S.me.organisationUnits[0].level >= 3 ? S.me.organisationUnits[0].id : '');
  ou.input.setAttribute('data-required', '1'); ou.input.name = 'orgUnitLabel';

  const form = h('form', { class: 'card form-grid', novalidate: true },
    h('h2', { class: 'span2' }, t('newSignal')),
    field(t('source'), select('source', opts('source', OPTION_CODES.source.filter(x => x !== 'IBS_SYSTEM')), ''), { required: true }),
    field(t('reliability'), select('reliability', opts('reliability'), 'UNKNOWN')),
    field(t('hazardGroup'), groupSel, { required: true }),
    field(t('hazard'), hazardSel, { required: true }),
    h('div', { class: 'span2' }, field(t('title'), input('title', '', 'text', { maxlength: 200, placeholder: t('titleHint') }), { required: true })),
    h('div', { class: 'span2' }, field(t('reportText'), textarea('report', '', 4), { required: true })),
    field(t('signalDefinition'), select('signalDefinition', defs, '')),
    field(t('location'), ou, { required: true }),
    field(t('placeDetail'), input('place')),
    field(t('onset'), input('onset', '', 'date', { max: new Date().toISOString().slice(0, 10) }), { hint: t('onsetHint') }),
    field(t('detection'), input('sourceDetection', '', 'date', { max: new Date().toISOString().slice(0, 10) })),
    field(t('cases'), input('cases', '', 'number', { min: 0 })), field(t('deaths'), input('deaths', '', 'number', { min: 0 })),
    field(t('peopleAffected'), input('peopleAffected', '', 'number', { min: 0 })),
    field(t('animalsAffected'), input('animals', '', 'number', { min: 0 })), field(t('animalDeaths'), input('animalDeaths', '', 'number', { min: 0 })),
    h('div', { class: 'span2' }, h('div', { class: 'field' }, h('label', null, t('sectors')), sectorBoxes)),
    field(t('leadSector'), leadSel),
    field(t('confidentiality'), select('confidentiality', opts('confidentiality'), 'OPEN'), { hint: t('restrictedHint') }),
    h('fieldset', { class: 'span2 confidential' }, h('legend', null, '🔒 ' + t('confidential')),
      h('div', { class: 'form-grid' }, field(t('reporterName'), input('reporterName')), field(t('reporterPhone'), input('reporterPhone', '', 'tel')), field(t('reporterOrg'), input('reporterOrg')))),
    h('div', { class: 'span2 form-actions' }, h('div', { class: 'form-error', role: 'alert' }), h('a', { class: 'btn', href: '#/queues' }, t('cancel')), h('button', { type: 'submit', class: 'btn btn-primary' }, t('createSignal'))));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.form-error'); err.textContent = '';
    const miss = missingRequired(form);
    const v = formValues(form);
    if (!v.orgUnit) miss.push(t('location'));
    if (!v.onset && !v.sourceDetection) miss.push(t('onset') + ' / ' + t('detection'));
    if (miss.length) { err.textContent = t('missingInfo') + ': ' + [...new Set(miss)].join(', '); return; }
    const data = { ...v, method: 'EBS', sectors: OPTION_CODES.sector.filter(s => v['sectors_' + s]), detectedAt: v.sourceDetection ? v.sourceDetection + 'T12:00:00.000' : utcStamp() };
    const dups = findDuplicates({ hazard: data.hazard, orgUnit: data.orgUnit, onset: data.onset, detectedAt: data.detectedAt, title: data.title, report: data.report, method: 'EBS' });
    const btn = form.querySelector('button[type=submit]');
    const doCreate = async () => {
      btn.disabled = true;
      try { const sig = await createSignal(data); toast(t('created', { key: sig.a.key })); location.hash = '#/signal/' + sig.id; }
      catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
    };
    if (!dups.length) return doCreate();
    let choice = 'new';
    const choices = h('div', { class: 'dup-list' },
      h('p', null, t('dupIntro')),
      h('label', { class: 'dup-opt' }, h('input', { type: 'radio', name: 'dup', value: 'new', checked: true, onchange: () => { choice = 'new'; } }), h('strong', null, t('dupCreate'))),
      dups.map(({ s, score }) => h('label', { class: 'dup-opt' }, h('input', { type: 'radio', name: 'dup', value: s.id, onchange: () => { choice = s.id; } }),
        h('div', null, h('strong', null, t('dupAttach', { key: s.a.key })), ' ', stageBadge(s.a.stage), h('div', { class: 'sub' }, `${optLabel('hazard', s.a.hazard)} · ${ouName(s.orgUnit)} · ${fmtDate(s.a.onset || s.enrolledAt)} · ${Math.round(score * 100)}%`), h('div', { class: 'sub' }, s.a.title)))));
    modal({ title: t('dupTitle'), body: choices, submitLabel: t('save'), onSubmit: async () => {
      if (choice === 'new') { await doCreate(); return true; }
      const target = S.signals.find(s => s.id === choice);
      const full = await import('../store.js').then(m => m.loadSignal(target.id));
      const who = [data.reporterName, data.reporterPhone, data.reporterOrg].filter(Boolean).join(' / ');
      const restrictedNew = ['RESTRICTED', 'CONFIDENTIAL'].includes(data.confidentiality);
      await addEvents(full, [{ stage: 'sourceReport', values: { srcChannel: data.source, srcText: restrictedNew ? MASKED_REPORT : `${data.title}\n\n${data.report}` } },
        ...(who || restrictedNew ? [{ stage: 'restricted', values: { rdKind: 'SOURCE', reporterName: who, ...(restrictedNew ? { rdTitle: data.title, rdReport: data.report } : {}) } }] : [])], { sourceCount: (Number(full.a.sourceCount) || 1) + 1 }, 'SOURCE_ADDED', `${optLabel('source', data.source)}: ${data.title}`);
      toast(t('attached', { key: target.a.key })); location.hash = '#/signal/' + target.id; return true;
    } });
  });
  mount(root, h('div', { class: 'page-head' }, h('h1', null, t('navNew'))), form);
}
