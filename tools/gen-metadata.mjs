import fs from 'node:fs';
import { uid, PREFIX, OLD_SALT, optionSets, attributes, stages, userGroups } from './model.mjs';

const snake = s => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const ids = { program: uid('program'), tet: uid('tet'), optionSets: {}, attributes: {}, stages: {}, des: {}, userGroups: {}, relationshipTypes: {}, programIndicators: {} };

const ug = {};
for (const [k, name] of Object.entries(userGroups)) { ug[k] = uid('ug:' + k); ids.userGroups[k] = ug[k]; }
const share = (pub, groups) => ({ public: pub, external: false, users: {}, userGroups: Object.fromEntries(Object.entries(groups).map(([k, a]) => [ug[k], { id: ug[k], access: a }])) });
const META_READ = share('r-------', {});
// Metadata write is kept for configuration admins only; managers get data write, not metadata write.
const DATA_GROUPS = { reporters: 'r-rw----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----', viewers: 'r-r-----', admins: 'rwrw----' };

const md = { optionSets: [], options: [], trackedEntityAttributes: [], dataElements: [], trackedEntityTypes: [], programs: [], programStages: [], relationshipTypes: [], userGroups: [], programIndicators: [] };

for (const [k, name] of Object.entries(userGroups)) md.userGroups.push({ id: ug[k], name, code: PREFIX + '_UG_' + snake(k), sharing: share('r-------', { admins: 'rw------' }) });

for (const [k, list] of Object.entries(optionSets)) {
  const id = uid('os:' + k); ids.optionSets[k] = id;
  const opts = list.map((s, i) => { const [code, name] = [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)]; return { id: uid('opt:' + k + ':' + code), code, name: name.length > 230 ? name.slice(0, 230) : name, sortOrder: i + 1, optionSet: { id } }; });
  md.options.push(...opts);
  md.optionSets.push({ id, name: PREFIX + ' ' + k.replace(/([A-Z])/g, ' $1').toLowerCase(), code: PREFIX + '_OS_' + snake(k), valueType: 'TEXT', options: opts.map(o => ({ id: o.id })), sharing: META_READ });
}

for (const [k, [name, valueType, os, extra = {}]] of Object.entries(attributes)) {
  const id = uid('tea:' + k); ids.attributes[k] = id;
  md.trackedEntityAttributes.push({ id, name: PREFIX + ' ' + name, shortName: (PREFIX + ' ' + name).slice(0, 50), code: PREFIX + '_ATTR_' + snake(k), valueType, aggregationType: 'NONE', unique: !!extra.unique, orgunitScope: false, confidential: false, displayInListNoProgram: false, ...(os ? { optionSet: { id: ids.optionSets[os] } } : {}), sharing: META_READ });
}

const deNames = new Set();
for (const [sk, st] of Object.entries(stages)) {
  for (const [k, [name, valueType, os]] of Object.entries(st.des)) {
    const id = uid('de:' + k); ids.des[k] = id;
    if (deNames.has(name)) throw new Error('dup DE ' + name); deNames.add(name);
    md.dataElements.push({ id, name: PREFIX + ' ' + name, shortName: (PREFIX + ' ' + name).slice(0, 50), formName: name, code: PREFIX + '_DE_' + snake(k), valueType, domainType: 'TRACKER', aggregationType: 'NONE', zeroIsSignificant: false, ...(os ? { optionSet: { id: ids.optionSets[os] } } : {}), sharing: META_READ });
  }
}

md.trackedEntityTypes.push({ id: ids.tet, name: 'Signal (Signal app)', shortName: 'Signal (Signal app)', description: 'Public health signal (all-hazard)', allowAuditLog: true, featureType: 'NONE', minAttributesRequiredToSearch: 1, maxTeiCountToReturn: 0,
  trackedEntityTypeAttributes: ['key', 'title'].map(k => ({ trackedEntityAttribute: { id: ids.attributes[k] }, displayInList: true, searchable: true, mandatory: false })),
  sharing: share('--------', DATA_GROUPS) });

const STAGE_ACCESS = {
  intake: { reporters: 'r-rw----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----', viewers: 'r-r-----' },
  sourceReport: { reporters: 'r-rw----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----', viewers: 'r-r-----' },
  ibs: { reporters: 'r-rw----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----', viewers: 'r-r-----' },
  triage: { triage: 'r-rw----', managers: 'r-rw----', assessors: 'r-r-----', viewers: 'r-r-----', reporters: 'r-r-----' },
  verification: { triage: 'r-rw----', managers: 'r-rw----', assessors: 'r-r-----', viewers: 'r-r-----', reporters: 'r-r-----' },
  risk: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  // triage officers can be assigned a task and report on it, so they need write access here
  action: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  closure: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  log: { reporters: 'r-rw----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----', viewers: 'r-r-----' },
  notification: { reporters: 'r--w----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----' },
  restricted: { reporters: 'r--w----', triage: 'r-rw----', assessors: 'r-rw----', managers: 'r-rw----' },
  s717: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  bottleneck: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  corrective: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' },
  enrichment: { assessors: 'r-rw----', managers: 'r-rw----', triage: 'r-rw----', viewers: 'r-r-----', reporters: 'r-r-----' }
};

let order = 1;
for (const [sk, st] of Object.entries(stages)) {
  const id = uid('ps:' + sk); ids.stages[sk] = id;
  md.programStages.push({ id, name: st.name, program: { id: ids.program }, repeatable: st.repeatable, sortOrder: order++, executionDateLabel: 'Date', autoGenerateEvent: false, generatedByEnrollmentDate: false, minDaysFromStart: 0, featureType: 'NONE', validationStrategy: 'ON_UPDATE_AND_INSERT',
    programStageDataElements: Object.keys(st.des).map((k, i) => ({ dataElement: { id: ids.des[k] }, compulsory: false, allowProvidedElsewhere: false, displayInReports: i < 6, sortOrder: i + 1 })),
    sharing: share('--------', STAGE_ACCESS[sk]) });
}

md.programs.push({ id: ids.program, name: 'Signal app (all-hazard, 7-1-7)', shortName: 'Signal app', code: PREFIX + '_PROGRAM', programType: 'WITH_REGISTRATION', trackedEntityType: { id: ids.tet },
  accessLevel: 'OPEN', displayFrontPageList: true, onlyEnrollOnce: true, selectEnrollmentDatesInFuture: false, selectIncidentDatesInFuture: false, displayIncidentDate: true,
  enrollmentDateLabel: 'Date received', incidentDateLabel: 'Date of onset / detection', featureType: 'NONE', minAttributesRequiredToSearch: 1, maxTeiCountToReturn: 0,
  programTrackedEntityAttributes: Object.keys(attributes).map((k, i) => ({ trackedEntityAttribute: { id: ids.attributes[k] }, mandatory: false, displayInList: !!(attributes[k][3] || {}).displayInList, searchable: ['key', 'title'].includes(k), sortOrder: i + 1, allowFutureDate: k === 'nextReview' })),
  programStages: Object.values(ids.stages).map(id => ({ id })), sharing: share('--------', DATA_GROUPS) });

for (const [k, name] of [['duplicateOf', PREFIX + ' Signal is duplicate of signal'], ['relatedTo', PREFIX + ' Signal is related to signal']]) {
  const id = uid('rt:' + k); ids.relationshipTypes[k] = id;
  md.relationshipTypes.push({ id, name, code: PREFIX + '_RT_' + snake(k), bidirectional: k === 'relatedTo', fromToName: k === 'duplicateOf' ? 'Duplicate of' : 'Related to', toFromName: k === 'duplicateOf' ? 'Has duplicate' : 'Related to',
    fromConstraint: { relationshipEntity: 'TRACKED_ENTITY_INSTANCE', trackedEntityType: { id: ids.tet }, program: { id: ids.program } },
    toConstraint: { relationshipEntity: 'TRACKED_ENTITY_INSTANCE', trackedEntityType: { id: ids.tet }, program: { id: ids.program } }, sharing: share('--------', DATA_GROUPS) });
}

const A = k => `A{${ids.attributes[k]}}`;
const pis = {
  received: [PREFIX + ' Signals received', 'V{enrollment_count}', ''],
  verifiedTrue: [PREFIX + ' Signals verified true', 'V{enrollment_count}', `d2:hasValue(${A('verifiedAt')})`],
  detEligible: [PREFIX + ' 7-1-7 detection - signals with dates', 'V{enrollment_count}', `d2:hasValue(${A('onset')}) && d2:hasValue(${A('detectedAt')}) && ${A('historical')} != true`],
  detMet: [PREFIX + ' 7-1-7 detection - met (<=7 days)', 'V{enrollment_count}', `d2:hasValue(${A('onset')}) && d2:hasValue(${A('detectedAt')}) && ${A('historical')} != true && d2:daysBetween(${A('onset')}, ${A('detectedAt')}) >= 0 && d2:daysBetween(${A('onset')}, ${A('detectedAt')}) <= 7`],
  notEligible: [PREFIX + ' 7-1-7 notification - signals with dates', 'V{enrollment_count}', `d2:hasValue(${A('detectedAt')}) && d2:hasValue(${A('notifiedAt')}) && ${A('historical')} != true`],
  notMet: [PREFIX + ' 7-1-7 notification - met (<=1 day)', 'V{enrollment_count}', `d2:hasValue(${A('detectedAt')}) && d2:hasValue(${A('notifiedAt')}) && ${A('historical')} != true && d2:daysBetween(${A('detectedAt')}, ${A('notifiedAt')}) >= 0 && d2:daysBetween(${A('detectedAt')}, ${A('notifiedAt')}) <= 1`],
  resEligible: [PREFIX + ' 7-1-7 response - signals with dates', 'V{enrollment_count}', `d2:hasValue(${A('notifiedAt')}) && d2:hasValue(${A('responseDoneAt')}) && ${A('historical')} != true`],
  resMet: [PREFIX + ' 7-1-7 response - met (<=7 days)', 'V{enrollment_count}', `d2:hasValue(${A('notifiedAt')}) && d2:hasValue(${A('responseDoneAt')}) && ${A('historical')} != true && d2:daysBetween(${A('notifiedAt')}, ${A('responseDoneAt')}) <= 7`]
};
for (const [k, [name, expression, filter]] of Object.entries(pis)) {
  const id = uid('pi:' + k); ids.programIndicators[k] = id;
  md.programIndicators.push({ id, name, shortName: name.slice(0, 50), code: PREFIX + '_PI_' + snake(k), program: { id: ids.program }, analyticsType: 'ENROLLMENT', expression, ...(filter ? { filter } : {}), aggregationType: 'SUM', sharing: META_READ });
}

fs.writeFileSync(new URL('../src/metadata.json', import.meta.url), JSON.stringify(md));
fs.writeFileSync(new URL('../src/ids.js', import.meta.url), '// Generated by tools/gen-metadata.mjs. Do not edit.\nexport const IDS = ' + JSON.stringify(ids, null, 1) + ';\nexport const OPTION_CODES = ' + JSON.stringify(Object.fromEntries(Object.entries(optionSets).map(([k, l]) => [k, l.map(s => s.split(':')[0])]))) + ';\nexport const OPTION_LABELS_EN = ' + JSON.stringify(Object.fromEntries(Object.entries(optionSets).map(([k, l]) => [k, Object.fromEntries(l.map(s => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)]))]))) + ';\n');
// Identifiers in the program that versions up to 1.3.0 used, for the optional copy of its signals. Fields that this
// program leaves out are listed here by hand, because the model no longer knows them.
const old = { program: uid('program', OLD_SALT), stages: {}, attributes: {}, des: {}, relationshipTypes: {} };
const DROPPED_ATTRS = ['externalRef', 'assessedAt'];
const DROPPED_DES = ['cases', 'deaths', 'sourceDetection', 'srcReporter', 'ibsDataElement', 'finalClass', 'earWell', 'earBottlenecks', 'enrUser', 'actMandatory'];
const NEW_DES = ['actEra', 'actAssignee', 'actBlocker', 'actNextStep', 'actOutcome', 'actNotice', 'eraMeta', 'beEra', 'beTask'];
for (const k of Object.keys(stages)) old.stages[k] = uid('ps:' + k, OLD_SALT);
for (const k of [...Object.keys(attributes), ...DROPPED_ATTRS]) old.attributes[k] = uid('tea:' + k, OLD_SALT);
for (const k of [...Object.keys(ids.des).filter(x => !NEW_DES.includes(x)), ...DROPPED_DES]) old.des[k] = uid('de:' + k, OLD_SALT);
for (const k of Object.keys(ids.relationshipTypes)) old.relationshipTypes[k] = uid('rt:' + k, OLD_SALT);
fs.writeFileSync(new URL('../src/old-ids.js', import.meta.url), '// Generated by tools/gen-metadata.mjs. Do not edit.\nexport const OLD = ' + JSON.stringify(old, null, 1) + ';\n');
fs.writeFileSync(new URL('../metadata/signal-management-metadata.json', import.meta.url), JSON.stringify(md));
console.log('metadata:', Object.fromEntries(Object.entries(md).map(([k, v]) => [k, v.length])));
