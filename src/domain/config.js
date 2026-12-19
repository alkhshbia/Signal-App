// Configuration lives in the DHIS2 dataStore (namespace signal-mgmt). Every save keeps a revision.
import i18n from '@dhis2/d2-i18n';
import { validateQiraRules } from 'dhis2-scoring';
import { NS, dsGet, dsSet, get, post, withDataStoreLock } from './api.js';
import { DEFAULT_EIOS } from './eios-core.js';
import { IDS, OPTION_CODES } from './ids.js';

export const GROUP_OF_PREFIX = { BIO: 'BIOLOGICAL', CHE: 'CHEMICAL', RAD: 'RADIONUCLEAR', NAT: 'NATURAL', TEC: 'TECHNOLOGICAL', SOC: 'SOCIETAL', UNK: 'UNKNOWN' };
export const hazardGroupOf = (code) => GROUP_OF_PREFIX[(code || '').split('_')[0]] || 'UNKNOWN';
export const RISK_ORDER = ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'];

// QIRA structure following the BRD (RTSL, Annex B10) screens: Exposure -> Severity -> Spread and scale -> Capacity ->
// Confidence -> Actions. Answers Yes / No / Unknown with a rationale. If further exposure is unlikely ("No"), Severity is
// skipped. The scoring rules are configurable and must be aligned with the WHO QIRA algorithm (Feb 2026) before use.
const qira = {
  version: 2, draft: true,
  note: 'Questions follow the WHO QIRA flow as shown in the 7-1-7 BRD. Align the scoring rules and actions with the WHO QIRA user manual (ISBN 9789240112797) before operational use.',
  domains: [
    { code: 'EXPOSURE', en: 'Exposure', fr: 'Exposition', ar: 'التعرض', questions: [
      { code: 'Q1', en: 'Is further exposure likely to take place?', fr: 'Une exposition supplémentaire est-elle probable ?', ar: 'هل من المرجح حدوث تعرض إضافي؟',
        guide: { en: ['Is the hazard still present?', 'Can people still be exposed to the hazard?', 'Is the population susceptible to developing disease upon exposure?'], fr: ['Le danger est-il toujours présent ?', 'Des personnes peuvent-elles encore être exposées ?', 'La population est-elle susceptible de développer la maladie après exposition ?'] },
        path: { en: 'If Yes or Unknown, continue to Severity. If No, Severity is skipped and the assessment continues to Spread and scale question 3.1.', fr: 'Si Oui ou Inconnu, passer à la gravité. Si Non, la gravité est ignorée et l’évaluation passe à la question 3.1.' } }] },
    { code: 'SEVERITY', en: 'Severity', fr: 'Gravité', ar: 'الشدة', skipIf: { Q1: 'NO' }, questions: [
      { code: 'Q2', en: 'Is the disease (or health impact) likely to be moderate to severe among cases in this population?', fr: 'La maladie (ou l’impact sanitaire) est-elle susceptible d’être modérée à grave chez les cas de cette population ?', ar: 'هل من المرجح أن يكون المرض متوسطًا إلى شديد لدى الحالات في هذه الفئة؟',
        guide: { en: ['Deaths or severe cases?', 'Vulnerable groups affected (children, elderly, pregnant women, malnourished)?', 'Case fatality higher than expected?'], fr: ['Décès ou cas graves ?', 'Groupes vulnérables touchés ?', 'Létalité plus élevée que prévu ?'] } }] },
    { code: 'SPREAD', en: 'Spread and scale', fr: 'Propagation et ampleur', ar: 'الانتشار والنطاق', questions: [
      { code: 'S31', en: '3.1 Is a significant number of people affected?', fr: '3.1 Un nombre important de personnes est-il touché ?', ar: '3.1 هل تأثر عدد كبير من الأشخاص؟' },
      { code: 'S32', en: '3.2 Are high case numbers or wide geographic spread expected?', fr: '3.2 Un nombre élevé de cas ou une large propagation géographique sont-ils attendus ?', ar: '3.2 هل يُتوقع ارتفاع عدد الحالات أو انتشار جغرافي واسع؟',
        guide: { en: ['Crowded or mobile population (camp, school, prison, mass gathering, point of entry)?', 'Cross-border or animal-human transmission?', 'Seasonality favouring spread?'], fr: ['Population dense ou mobile ?', 'Transmission transfrontalière ou animal-humain ?', 'Saisonnalité favorable ?'] } }] },
    { code: 'CAPACITY', en: 'Capacity', fr: 'Capacités', ar: 'القدرات', questions: [
      { code: 'C41', en: '4.1 Is the health care system likely to be overwhelmed?', fr: '4.1 Le système de santé risque-t-il d’être débordé ?', ar: '4.1 هل من المرجح أن يُثقل النظام الصحي؟' },
      { code: 'C42', en: '4.2 Are prevention and control capacities in place?', fr: '4.2 Les capacités de prévention et de contrôle sont-elles en place ?', ar: '4.2 هل قدرات الوقاية والمكافحة متوفرة؟', inverse: true }] }
  ],
  // Variables: Q1, Q2, S31, S32, C41 are true for Yes/Unknown; C42N is true when capacities are NOT in place (No/Unknown);
  // SPREAD = S31 || S32; CAP = C41 || C42N. Rules are evaluated in order.
  scoring: [
    { if: 'Q1 && Q2 && SPREAD && CAP', risk: 'VERY_HIGH' },
    { if: 'Q1 && Q2 && SPREAD', risk: 'HIGH' },
    { if: 'Q1 && (Q2 || SPREAD) && CAP', risk: 'HIGH' },
    { if: 'Q1 && (Q2 || SPREAD)', risk: 'MODERATE' },
    { if: 'SPREAD && CAP', risk: 'MODERATE' },
    { if: 'true', risk: 'LOW' }
  ],
  actions: {
    LOW: [{ en: 'Monitor the signal or event through the routine surveillance systems', fr: 'Suivre le signal ou l’événement par les systèmes de surveillance de routine' }, { en: 'Document the assessment and inform the surveillance focal point', fr: 'Documenter l’évaluation et informer le point focal surveillance' }],
    MODERATE: [{ en: 'Ensure that all 7-1-7 early response actions are promptly implemented', fr: 'Veiller à la mise en œuvre rapide des 7 actions de riposte précoce 7-1-7' }, { en: 'Collect additional information and reassess within 72 hours', fr: 'Collecter des informations complémentaires et réévaluer sous 72 heures' }, { en: 'Generate and share the QIRA report', fr: 'Produire et partager le rapport QIRA' }],
    HIGH: [{ en: 'Ensure that all 7-1-7 early response actions are promptly implemented', fr: 'Veiller à la mise en œuvre rapide des 7 actions de riposte précoce 7-1-7' }, { en: 'Notify decision makers and PHEOC leadership', fr: 'Informer les décideurs et la direction du COUSP' }, { en: 'Generate and share relevant reports (SPOTREP, QIRA report)', fr: 'Produire et partager les rapports (SPOTREP, rapport QIRA)' }, { en: 'Assess the event against IHR Annex 2', fr: 'Évaluer l’événement selon l’annexe 2 du RSI' }],
    VERY_HIGH: [{ en: 'Ensure that all 7-1-7 early response actions are promptly implemented', fr: 'Veiller à la mise en œuvre rapide des 7 actions de riposte précoce 7-1-7' }, { en: 'Alert risk assessment leads to conduct a full multisectoral rapid risk assessment (MS-RRA)', fr: 'Alerter les responsables pour une évaluation rapide multisectorielle complète (MS-RRA)' }, { en: 'Consider PHEOC activation and notify decision makers', fr: 'Envisager l’activation du COUSP et informer les décideurs' }, { en: 'Generate and share relevant reports (SPOTREP, QIRA report); assess against IHR Annex 2', fr: 'Produire les rapports (SPOTREP, QIRA) ; évaluer selon l’annexe 2 du RSI' }]
  },
  actionTypes: {
    LOW: ['RISK_COMM'],
    MODERATE: ['INVESTIGATION', 'SAMPLING', 'RISK_COMM'],
    HIGH: ['INVESTIGATION', 'SAMPLING', 'CASE_MGMT', 'IPC', 'RISK_COMM', 'COORDINATION'],
    VERY_HIGH: ['RRT', 'INVESTIGATION', 'SAMPLING', 'CASE_MGMT', 'IPC', 'RISK_COMM', 'COORDINATION']
  }
};

const definitions = [
  { code: 'CBS_DIARRHOEA', sector: 'HUMAN', en: 'Three or more people with acute watery diarrhoea in the same place within a week, or any death from diarrhoea', fr: 'Trois personnes ou plus avec diarrhée aqueuse aiguë au même endroit en une semaine, ou tout décès par diarrhée' },
  { code: 'CBS_FEVER_BLEEDING', sector: 'HUMAN', en: 'Fever with unexplained bleeding, or death after fever with bleeding', fr: 'Fièvre avec saignements inexpliqués, ou décès après fièvre avec saignements' },
  { code: 'CBS_AFP', sector: 'HUMAN', en: 'Child under 15 with sudden weakness or paralysis of arms or legs', fr: 'Enfant de moins de 15 ans avec faiblesse ou paralysie soudaine des membres' },
  { code: 'CBS_RASH', sector: 'HUMAN', en: 'Fever with rash in two or more people', fr: 'Fièvre avec éruption chez deux personnes ou plus' },
  { code: 'CBS_CLUSTER', sector: 'HUMAN', en: 'Cluster of people with similar illness or unexplained deaths', fr: 'Groupe de personnes avec une maladie similaire ou décès inexpliqués' },
  { code: 'CBS_ANIMAL', sector: 'ANIMAL', en: 'Unusual sickness, deaths or abortions among animals', fr: 'Maladie, mortalité ou avortements inhabituels chez les animaux' },
  { code: 'CBS_BITE', sector: 'ANIMAL', en: 'Person bitten by an animal suspected of rabies', fr: 'Personne mordue par un animal suspect de rage' },
  { code: 'ENV_WATER', sector: 'ENVIRONMENT', en: 'Change in colour, smell or taste of drinking water, or dead fish', fr: 'Changement de couleur, d’odeur ou de goût de l’eau, ou poissons morts' },
  { code: 'ENV_CHEMICAL', sector: 'ENVIRONMENT', en: 'Chemical spill, unusual smell or smoke affecting people', fr: 'Déversement chimique, odeur ou fumée inhabituelle touchant la population' },
  { code: 'FOOD_ILLNESS', sector: 'FOOD', en: 'Several people ill after eating the same food', fr: 'Plusieurs personnes malades après avoir consommé le même aliment' },
  { code: 'NAT_DISASTER', sector: 'CIVIL_PROTECTION', en: 'Flood, storm, heat or other event affecting health or health services', fr: 'Inondation, tempête, chaleur ou autre événement affectant la santé ou les services' },
  { code: 'POE_ILL_TRAVELLER', sector: 'POE', en: 'Ill traveller or conveyance with suspected public health risk', fr: 'Voyageur ou moyen de transport malade avec risque suspecté' },
  { code: 'MEDIA_RUMOUR', sector: 'OTHER', en: 'Media report or rumour of unusual health event', fr: 'Rapport médiatique ou rumeur d’événement sanitaire inhabituel' }
];

const P = '{{key}} {{hazard}} {{location}} {{stage}} {{risk}} {{decision}} {{owner}} {{title}} {{onset}} {{detected}} {{cases}} {{deaths}} {{reason}} {{user}} {{date}} {{link}} {{sectors}}';
export const PLACEHOLDERS = P.split(' ');

// Neutral defaults (App Hub review): English templates are the ones the rules use; French versions are kept as
// alternatives an administrator can pick. Saved configurations keep their own templates.
const templates = [
  { id: 'tpl_new', name: 'New signal', lang: 'en', subject: '[Signal {{key}}] New signal: {{hazard}} – {{location}}', body: 'Hello,\n\nA new signal has been recorded.\n\nKey: {{key}}\nSummary: {{title}}\nHazard: {{hazard}}\nLocation: {{location}}\nOnset: {{onset}}\nCases / deaths: {{cases}} / {{deaths}}\nSectors: {{sectors}}\n\nPlease triage within 24 hours:\n{{link}}\n\nSignal management – {{date}}' },
  { id: 'tpl_stage', name: 'Stage change', lang: 'en', subject: '[Signal {{key}}] Stage: {{stage}}', body: 'Signal {{key}} ({{hazard}}, {{location}}) was moved to the "{{stage}}" stage by {{user}}.\n\nReason / notes: {{reason}}\nOwner: {{owner}}\n\n{{link}}' },
  { id: 'tpl_decision', name: 'Risk decision / high risk', lang: 'en', subject: '[Signal {{key}}] Risk {{risk}} – decision: {{decision}}', body: 'Risk assessment of signal {{key}}\n\nHazard: {{hazard}}\nLocation: {{location}}\nRisk: {{risk}}\nDecision: {{decision}}\nRationale: {{reason}}\n\nAssessed by {{user}} on {{date}}.\n{{link}}' },
  { id: 'tpl_overdue', name: 'Overdue reminder', lang: 'en', subject: '[Signal {{key}}] Overdue at stage {{stage}}', body: 'Reminder: signal {{key}} ({{hazard}}, {{location}}) is past the time limit for the "{{stage}}" stage.\nOwner: {{owner}}\n\nPlease act as soon as possible:\n{{link}}' },
  { id: 'tpl_sector', name: 'Request confirmation from another sector', lang: 'en', subject: '[Signal {{key}}] Request for cross-sector confirmation', body: 'Hello,\n\nPlease confirm or rule out the following signal:\n\n{{title}}\nHazard: {{hazard}}\nLocation: {{location}}\nOnset: {{onset}}\n\nPlease reply to {{user}}.\n{{link}}' },
  { id: 'tpl_general', name: 'General update', lang: 'en', subject: '[Signal {{key}}] Update', body: 'Update on signal {{key}} ({{hazard}}, {{location}}).\nStage: {{stage}} – Risk: {{risk}}\n\n{{reason}}\n\n{{link}}' },
  { id: 'tpl_new_fr', name: 'New signal (French)', lang: 'fr', subject: '[Signal {{key}}] Nouveau signal : {{hazard}} – {{location}}', body: 'Bonjour,\n\nUn nouveau signal a été enregistré.\n\nClé : {{key}}\nRésumé : {{title}}\nDanger : {{hazard}}\nLieu : {{location}}\nDate de début : {{onset}}\nCas / décès : {{cases}} / {{deaths}}\nSecteurs : {{sectors}}\n\nMerci de le trier dans les 24 heures :\n{{link}}\n\nGestion des signaux – {{date}}' },
  { id: 'tpl_stage_fr', name: 'Stage change (French)', lang: 'fr', subject: '[Signal {{key}}] Étape : {{stage}}', body: 'Le signal {{key}} ({{hazard}}, {{location}}) est passé à l’étape « {{stage}} » par {{user}}.\n\nMotif / notes : {{reason}}\nResponsable : {{owner}}\n\n{{link}}' },
  { id: 'tpl_decision_fr', name: 'Risk decision / high risk (French)', lang: 'fr', subject: '[Signal {{key}}] Risque {{risk}} – décision : {{decision}}', body: 'Évaluation des risques du signal {{key}}\n\nDanger : {{hazard}}\nLieu : {{location}}\nRisque retenu : {{risk}}\nDécision : {{decision}}\nJustification : {{reason}}\n\nÉvalué par {{user}} le {{date}}.\n{{link}}' },
  { id: 'tpl_overdue_fr', name: 'Overdue reminder (French)', lang: 'fr', subject: '[Signal {{key}}] En retard à l’étape {{stage}}', body: 'Rappel : le signal {{key}} ({{hazard}}, {{location}}) a dépassé le délai de l’étape « {{stage}} ».\nResponsable : {{owner}}\n\nMerci d’agir dès que possible :\n{{link}}' },
  { id: 'tpl_sector_fr', name: 'Request confirmation from another sector (French)', lang: 'fr', subject: '[Signal {{key}}] Demande de confirmation intersectorielle', body: 'Bonjour,\n\nNous vous demandons de confirmer ou d’infirmer le signal suivant :\n\n{{title}}\nDanger : {{hazard}}\nLieu : {{location}}\nDate de début : {{onset}}\n\nMerci de répondre à {{user}}.\n{{link}}' },
  { id: 'tpl_general_fr', name: 'General update (French)', lang: 'fr', subject: '[Signal {{key}}] Mise à jour', body: 'Mise à jour sur le signal {{key}} ({{hazard}}, {{location}}).\nÉtape : {{stage}} – Risque : {{risk}}\n\n{{reason}}\n\n{{link}}' }
];

const rules = [
  { id: 'r_new', enabled: true, trigger: 'CREATED', templateId: 'tpl_new', userGroups: ['triage', 'managers'], users: [], contacts: [], emails: '', includeOwner: false, inbox: true, hazardGroups: [], minRisk: '' },
  { id: 'r_verified', enabled: true, trigger: 'STAGE', stage: 'RISK_ASSESSMENT', templateId: 'tpl_stage', userGroups: ['assessors', 'managers'], users: [], contacts: [], emails: '', includeOwner: true, inbox: true, hazardGroups: [], minRisk: '' },
  { id: 'r_highrisk', enabled: true, trigger: 'HIGH_RISK', templateId: 'tpl_decision', userGroups: ['managers', 'assessors'], users: [], contacts: [], emails: '', includeOwner: true, inbox: true, hazardGroups: [], minRisk: 'HIGH' },
  { id: 'r_overdue', enabled: true, trigger: 'OVERDUE', templateId: 'tpl_overdue', userGroups: [], users: [], contacts: [], emails: '', includeOwner: true, inbox: true, hazardGroups: [], minRisk: '' }
];

export function defaultConfig() {
  return {
    eios: { ...DEFAULT_EIOS },
    // No country, time zone or data set is built in: the app is generic and is set up per server (Setup page, Configuration → General).
    version: 1, countryCode: '', timeZone: '', defaultLang: 'en',
    // G-08: the only external host the browser calls (declared in the README); set an empty URL to turn tiles off.
    mapTiles: { ...DEFAULT_MAP_TILES },
    officialChannels: ['HEALTH_FACILITY', 'LAB', 'POE', 'IBS_SYSTEM', 'HOTLINE'],
    historicalWeeks: 4, dup: { days: 7, level: 2, text: true }, autoNotify: true,
    hazards: Object.fromEntries(OPTION_CODES.hazard.map(c => [c, { enabled: true }])),
    customHazards: [],
    leadSector: { BIOLOGICAL: 'HUMAN', CHEMICAL: 'ENVIRONMENT', RADIONUCLEAR: 'CIVIL_PROTECTION', NATURAL: 'CIVIL_PROTECTION', TECHNOLOGICAL: 'CIVIL_PROTECTION', SOCIETAL: 'CIVIL_PROTECTION', UNKNOWN: 'HUMAN' },
    animalHazards: ['BIO_ANIMAL_DEATHS', 'BIO_ZOONOSIS', 'BIO_RABIES'],
    sla: { triageH: 24, verificationH: 24, riskH: 24, detectionD: 7, notificationH: 24, responseD: 7, warnPct: 75, review: { LOW: 7, MODERATE: 3, HIGH: 2, VERY_HIGH: 1 } },
    definitions, ibsDataSet: '', ibsRules: [], ibsSeeded: false, lastScan: null,
    risk: { defaultTool: 'QIRA', qira, highThreat: ['BIO_VHF', 'BIO_PLAGUE', 'BIO_AWD', 'BIO_ZOONOSIS', 'CHE_SPILL', 'RAD_EXPOSURE', 'BIO_AFP', 'BIO_MENINGITIS'] },
    contacts: [], templates, rules, sectorFocal: {},
    climate: {
      enabled: false,
      approvedRouteId: '',
      earthEngineProjectRef: '',
      sourcePolicy: 'approved-route-only',
      defaultTemporalResolution: 'weekly',
      defaultSpatialResolution: 'organisationUnit',
      signalCreationDefault: false,
      alertEligibilityPolicy: 'workflow-only',
      staleAfterHours: 72,
      correctionPolicy: 'create-linked-correction',
      retentionDays: 730,
      permittedOrganisationUnits: [],
      schedule: '',
      retry: { maxAttempts: 3, backoffMs: 30000 }
    }
  };
}

export const DEFAULT_MAP_TILES = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap' };
/** A tile URL template: https, no spaces, and {z}, {x}, {y} in any order (subdomains {s}, {r} and query strings allowed). */
export function validTileUrl(url) { return /^https:\/\/\S+$/.test(String(url)) && ['{z}', '{x}', '{y}'].every(k => String(url).includes(k)); }
/** Leaflet renders attribution as HTML, so the configured text is escaped and always shown as plain text. */
export function escapeAttribution(text) { return String(text || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
export function mapTiles(c = current) { const t = (c && c.mapTiles) || DEFAULT_MAP_TILES; return { url: t.url === undefined ? DEFAULT_MAP_TILES.url : t.url, attribution: t.attribution || '' }; }
let current = null;
export function cfg() { return current; }

// App Hub review: the contact list and typed rule addresses are personal data. They are kept out of the shared
// `config` key (which every app user reads) in their own key, `contacts`, whose sharing is limited to the SIG
// triage, assessor, manager and admin groups. The namespace itself is reserved in d2.config.js (dataStoreNamespace),
// so users without access to the app cannot read either key.
export const PRIVATE_KEY = 'contacts';
export const PRIVATE_GROUPS = ['triage', 'assessors', 'managers', 'admins'];
/** Split a config into the shared part and the personal part (contacts, typed rule addresses). */
export function splitPrivate(c) {
  const pub = JSON.parse(JSON.stringify(c || {}));
  const priv = { contacts: pub.contacts || [], ruleEmails: {} };
  for (const r of pub.rules || []) { if (r && r.emails) { priv.ruleEmails[r.id] = r.emails; } if (r) { r.emails = ''; } }
  delete pub.contacts;
  return { pub, priv };
}
/** Put the personal part back into a loaded config. */
export function mergePrivate(c, priv) {
  if (!c || !priv) {return c;}
  c.contacts = Array.isArray(priv.contacts) ? priv.contacts : [];
  for (const r of c.rules || []) { if (r && priv.ruleEmails && priv.ruleEmails[r.id] !== undefined) {r.emails = priv.ruleEmails[r.id];} }
  return c;
}
/** A copy of a stored config without contacts or typed rule addresses (for config-history). */
export const scrubPrivate = (c) => (c && typeof c === 'object' ? splitPrivate(c).pub : c);
/** Sharing applied to the personal key: no public access, read/write for the SIG groups that send notifications. */
export function privateSharing() {
  return { publicAccess: '--------', externalAccess: false, userAccesses: [], userGroupAccesses: PRIVATE_GROUPS.map(g => IDS.userGroups[g]).filter(Boolean).map(id => ({ id, access: 'rw------' })) };
}
async function restrictPrivateKey() {
  const meta = await get(`/dataStore/${NS}/${PRIVATE_KEY}/metaData`);
  if (!meta || !meta.id) {throw new Error('no metaData id');}
  await post(`/sharing?type=dataStore&id=${meta.id}`, { object: privateSharing() });
}

export async function loadConfig() {
  const saved = await dsGet('config', null);
  const def = defaultConfig();
  current = saved ? deepMerge(def, saved) : def;
  // The personal key: absent on servers that have not saved since 2.2.0 (contacts are then still in `config`
  // and move on the next save); refused for users outside PRIVATE_GROUPS (they see no contacts).
  let priv = null, privateReadable = true;
  try { priv = await dsGet(PRIVATE_KEY, null); } catch (e) { if (e && (e.status === 403 || e.status === 401)) {privateReadable = false;} else {throw e;} }
  if (priv) {mergePrivate(current, priv);} else if (!privateReadable) {current.contacts = []; for (const r of current.rules || []) {if (r) {r.emails = '';}}}
  current._privateReadable = privateReadable;
  if (!saved || !saved.risk || !saved.risk.qira || saved.risk.qira.version !== 2) {current.risk.qira = def.risk.qira;} // migrate earlier draft structure
  // A stored QIRA rule the safe parser refuses must not break risk assessment (R-05). The stored rules are
  // kept in the config (so no save overwrites them); scoring uses the defaults until an admin fixes them.
  const problems = validateQiraRules(current.risk.qira);
  current._qiraProblems = problems;
  loadedQiraJson = problems.length ? JSON.stringify(current.risk.qira) : null;
  current._saved = !!saved;
  return current;
}
let loadedQiraJson = null;
let defaultQira = null;
/** Stored QIRA rules that the parser refused at load (empty when none). */
export function qiraProblems(c = current) { return (c && c._qiraProblems) || []; }
/** The QIRA set used for scoring and the risk form: the stored one, or the defaults while it is not valid. */
export function effectiveQira(c = current) {
  if (!c || qiraProblems(c).length) {return (defaultQira = defaultQira || defaultConfig().risk.qira);}
  return c.risk.qira;
}
export class ConfigConflictError extends Error {
  constructor(by, at) {
    super(i18n.t('The configuration was changed by {{user}} after you opened it. Reload the page and apply your changes again.', { user: by || i18n.t('another user'), interpolation: { escapeValue: false } }));
    this.at = at;
    this.name = 'ConfigConflictError';
    this.status = 409;
  }
}

const VALID_TRIGGERS = ['CREATED', 'STAGE', 'DECISION', 'HIGH_RISK', 'OVERDUE'];
/** Checks every section before a save (R-06). Returns a list of messages; empty when the config can be saved. */
export function validateConfig(c) {
  const errors = [];
  if (!c || typeof c !== 'object') {return ['Configuration is empty.'];}
  if (c.countryCode && !/^[A-Za-z]{2,3}$/.test(c.countryCode)) {errors.push('Country code must be 2 or 3 letters.');}
  if (c.timeZone) { try { new Intl.DateTimeFormat('en', { timeZone: c.timeZone }); } catch { errors.push(`Unknown time zone: ${c.timeZone}`); } }
  if (c.defaultLang && !['en', 'fr', 'ar'].includes(c.defaultLang)) {errors.push('Default language must be en, fr or ar.');}
  const sla = c.sla || {};
  for (const k of ['triageH', 'verificationH', 'riskH', 'detectionD', 'notificationH', 'responseD']) {
    if (sla[k] !== undefined && sla[k] !== '' && !(Number(sla[k]) > 0)) {errors.push(`Timeliness: ${k} must be a positive number.`);}
  }
  if (sla.warnPct !== undefined && !(Number(sla.warnPct) > 0 && Number(sla.warnPct) <= 100)) {errors.push('Timeliness: warning % must be between 1 and 100.');}
  if (c.historicalWeeks !== undefined && !(Number(c.historicalWeeks) >= 0)) {errors.push('Historical weeks must be 0 or more.');}
  if (c.dup && !(Number(c.dup.days) >= 0)) {errors.push('Duplicate window must be 0 days or more.');}
  for (const r of c.rules || []) {
    if (!VALID_TRIGGERS.includes(r.trigger)) {errors.push(`Notification rule ${r.id || ''}: unknown trigger ${r.trigger}.`);}
    if (r.minRisk && !RISK_ORDER.includes(r.minRisk)) {errors.push(`Notification rule ${r.id || ''}: unknown minimum risk ${r.minRisk}.`);}
  }
  if (c.mapTiles && c.mapTiles.url && !validTileUrl(c.mapTiles.url)) {errors.push('Map tile URL must start with https:// and contain {z}, {x} and {y}.');}
  const qira = c.risk && c.risk.qira;
  // Rules already stored and left untouched are kept as they are (an unrelated save must not fail or replace them).
  const untouched = qira && loadedQiraJson !== null && JSON.stringify(qira) === loadedQiraJson;
  if (qira && !untouched) {for (const p of validateQiraRules(qira)) {errors.push(`QIRA rule ${p.index + 1}: ${p.error}`);}}
  const climate = c.climate || {};
  const routeId = String(climate.approvedRouteId || '');
  const projectRef = String(climate.earthEngineProjectRef || '');
  if (routeId && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(routeId)) {errors.push('Climate approved route ID contains unsafe characters.');}
  if (projectRef && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(projectRef)) {errors.push('Climate Earth Engine project reference contains unsafe characters.');}
  if (!['approved-route-only', 'deployment-managed'].includes(climate.sourcePolicy || 'approved-route-only')) {errors.push('Climate source policy is invalid.');}
  if (!['daily', 'weekly', 'monthly', 'seasonal'].includes(climate.defaultTemporalResolution || 'weekly')) {errors.push('Climate temporal resolution is invalid.');}
  if (!['organisationUnit', 'point', 'polygon'].includes(climate.defaultSpatialResolution || 'organisationUnit')) {errors.push('Climate spatial resolution is invalid.');}
  if (!['workflow-only', 'never'].includes(climate.alertEligibilityPolicy || 'workflow-only')) {errors.push('Climate alert eligibility policy is invalid.');}
  if (!['create-linked-correction', 'ignore-correction'].includes(climate.correctionPolicy || 'create-linked-correction')) {errors.push('Climate correction policy is invalid.');}
  if (climate.staleAfterHours !== undefined && !(Number(climate.staleAfterHours) > 0 && Number(climate.staleAfterHours) <= 8760)) {errors.push('Climate stale threshold must be between 1 and 8760 hours.');}
  if (climate.retentionDays !== undefined && !(Number(climate.retentionDays) > 0 && Number(climate.retentionDays) <= 36500)) {errors.push('Climate retention must be between 1 and 36500 days.');}
  if (!Array.isArray(climate.permittedOrganisationUnits) || climate.permittedOrganisationUnits.some((id) => !/^[A-Za-z0-9_-]{1,50}$/.test(String(id)))) {errors.push('Climate permitted organisation units must be valid DHIS2 IDs.');}
  const retry = climate.retry || {};
  if (!(Number(retry.maxAttempts) >= 1 && Number(retry.maxAttempts) <= 10)) {errors.push('Climate retry attempts must be between 1 and 10.');}
  if (!(Number(retry.backoffMs) >= 0 && Number(retry.backoffMs) <= 86400000)) {errors.push('Climate retry backoff must be between 0 and 86400000 milliseconds.');}
  return errors;
}

/** Revision token of a stored config: the counter when present, else the last save time. */
export const revOf = (c) => (c ? (c.rev !== undefined ? 'r' + c.rev : 't' + (c.updatedAt || '')) : 'none');

// Validated, version-checked save (R-06, MASTER-SPEC DATA-04): history and config are written while holding a
// dataStore lock, and refused when someone saved after this draft was loaded.
export async function saveConfig(next, user) {
  const clean = JSON.parse(JSON.stringify(next)); delete clean._saved; delete clean._qiraProblems; delete clean._privateReadable; delete clean._privateSharing;
  stripForbidden(clean);
  const errors = validateConfig(clean);
  if (errors.length) {throw new Error(i18n.t('Configuration not saved: {{errors}}', { errors: errors.join(' '), interpolation: { escapeValue: false } }));}
  const baseRev = revOf(next);
  const privateReadable = !next || next._privateReadable !== false;
  const { ran, value } = await withDataStoreLock('config', async () => {
    const stored = await dsGet('config', null);
    if (stored && revOf(stored) !== baseRev) {throw new ConfigConflictError(stored.updatedBy, stored.updatedAt);}
    clean.rev = ((stored && Number(stored.rev)) || 0) + 1;
    clean.updatedAt = new Date().toISOString(); clean.updatedBy = user;
    const { pub, priv } = splitPrivate(clean);
    const hist = (await dsGet('config-history', [])) || [];
    if (stored) {hist.unshift(stored);}
    await dsSet('config-history', hist.slice(0, 20).map(scrubPrivate));
    // A user who cannot read the personal key never overwrites it (their draft has no contacts to save).
    if (privateReadable) {await dsSet(PRIVATE_KEY, priv);}
    await dsSet('config', pub);
    return { pub, priv };
  }, { owner: user });
  if (!ran) {throw new Error(i18n.t('Another administrator is saving the configuration. Try again in a minute.'));}
  let sharing = 'skipped';
  if (privateReadable) { try { await restrictPrivateKey(); sharing = 'ok'; } catch { sharing = 'failed'; } }
  current = mergePrivate({ ...value.pub, _saved: true, _privateReadable: privateReadable, _privateSharing: sharing }, privateReadable ? value.priv : null);
  if (!privateReadable) { current.contacts = []; }
  return current;
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
/** Remove keys that could change object prototypes, at any depth. */
export function stripForbidden(o) {
  if (Array.isArray(o)) { o.forEach(stripForbidden); return o; }
  if (o && typeof o === 'object') {
    for (const k of Object.keys(o)) { if (FORBIDDEN.has(k)) {delete o[k];} else {stripForbidden(o[k]);} }
  }
  return o;
}
export function deepMerge(a, b) {
  if (Array.isArray(b)) {return b;}
  if (b && typeof b === 'object' && a && typeof a === 'object' && !Array.isArray(a)) {
    const out = { ...a };
    for (const k of Object.keys(b)) { if (FORBIDDEN.has(k)) {continue;} out[k] = deepMerge(a[k], b[k]); }
    return out;
  }
  return b === undefined ? a : b;
}

export function enabledHazards(c = current) {
  const base = OPTION_CODES.hazard.filter(code => (c.hazards[code] || {}).enabled !== false);
  return base.concat((c.customHazards || []).filter(h => h.enabled !== false).map(h => h.code));
}
