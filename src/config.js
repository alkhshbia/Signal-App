// Configuration lives in the DHIS2 dataStore (namespace signal-app). Every save keeps a revision.
import { dsGet, dsSet } from './api.js';
import { OPTION_CODES } from './ids.js';
import { DEFAULT_EIOS } from './eios-core.js';
import { protectKey } from './access.js';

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

const templates = [
  { id: 'tpl_new', name: 'New signal', lang: 'en', subject: '[Signal {{key}}] New signal: {{hazard}} – {{location}}', body: 'Hello,\n\nA new signal has been recorded.\n\nKey: {{key}}\nSummary: {{title}}\nHazard: {{hazard}}\nLocation: {{location}}\nOnset: {{onset}}\nCases / deaths: {{cases}} / {{deaths}}\nSectors: {{sectors}}\n\nPlease triage within 24 hours:\n{{link}}\n\nSignal management – {{date}}' },
  { id: 'tpl_stage', name: 'Stage change', lang: 'en', subject: '[Signal {{key}}] Stage: {{stage}}', body: 'Signal {{key}} ({{hazard}}, {{location}}) was moved to the stage "{{stage}}" by {{user}}.\n\nReason / notes: {{reason}}\nOwner: {{owner}}\n\n{{link}}' },
  { id: 'tpl_decision', name: 'Risk decision / high risk', lang: 'en', subject: '[Signal {{key}}] Risk {{risk}} – decision: {{decision}}', body: 'Risk assessment of signal {{key}}\n\nHazard: {{hazard}}\nLocation: {{location}}\nRisk level: {{risk}}\nDecision: {{decision}}\nJustification: {{reason}}\n\nAssessed by {{user}} on {{date}}.\n{{link}}' },
  { id: 'tpl_overdue', name: 'Overdue reminder', lang: 'en', subject: '[Signal {{key}}] Overdue at stage {{stage}}', body: 'Reminder: signal {{key}} ({{hazard}}, {{location}}) has passed the time target of the stage "{{stage}}".\nOwner: {{owner}}\n\nPlease act as soon as possible:\n{{link}}' },
  { id: 'tpl_sector', name: 'Request confirmation from another sector', lang: 'en', subject: '[Signal {{key}}] Request for confirmation from another sector', body: 'Hello,\n\nPlease confirm or rule out the following signal:\n\n{{title}}\nHazard: {{hazard}}\nLocation: {{location}}\nOnset: {{onset}}\n\nPlease reply to {{user}}.\n{{link}}' },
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
    version: 1, countryCode: '', timeZone: '', defaultLang: 'en',
    officialChannels: ['HEALTH_FACILITY', 'LAB', 'POE', 'IBS_SYSTEM', 'HOTLINE'],
    historicalWeeks: 4, dup: { days: 7, level: 2, text: true }, autoNotify: true,
    hazards: Object.fromEntries(OPTION_CODES.hazard.map(c => [c, { enabled: true }])),
    customHazards: [], enrichNeighbours: [], mapTiles: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '© OpenStreetMap' },
    leadSector: { BIOLOGICAL: 'HUMAN', CHEMICAL: 'ENVIRONMENT', RADIONUCLEAR: 'CIVIL_PROTECTION', NATURAL: 'CIVIL_PROTECTION', TECHNOLOGICAL: 'CIVIL_PROTECTION', SOCIETAL: 'CIVIL_PROTECTION', UNKNOWN: 'HUMAN' },
    animalHazards: ['BIO_ANIMAL_DEATHS', 'BIO_ZOONOSIS', 'BIO_RABIES'],
    sla: { triageH: 24, verificationH: 24, riskH: 24, detectionD: 7, notificationH: 24, responseD: 7, warnPct: 75, review: { LOW: 7, MODERATE: 3, HIGH: 2, VERY_HIGH: 1 } },
    definitions, ibsDataSet: '', ibsRules: [], ibsSeeded: false, lastScan: null,
    risk: { defaultTool: 'QIRA', qira, highThreat: ['BIO_VHF', 'BIO_PLAGUE', 'BIO_AWD', 'BIO_ZOONOSIS', 'CHE_SPILL', 'RAD_EXPOSURE', 'BIO_AFP', 'BIO_MENINGITIS'] },
    contacts: [], templates, rules, sectorFocal: {}
  };
}

// The contact list and the addresses typed into notification rules are personal data. They live in their own key
// ('contacts'), closed to reporters and viewers; the shared 'config' key and its history never hold them.
export function splitPrivate(c) {
  const { contacts, _contactsDenied, _saved, _movePrivate, ...rest } = c; const ruleEmails = {};
  const rules = (rest.rules || []).map(r => { if (r.emails) ruleEmails[r.id] = r.emails; return { ...r, emails: '' }; });
  return { shared: { ...rest, rules }, priv: { contacts: contacts || [], ruleEmails } };
}
const joinPrivate = (c, priv) => ({ ...c, contacts: priv.contacts || c.contacts || [], rules: (c.rules || []).map(r => ({ ...r, emails: (priv.ruleEmails || {})[r.id] || r.emails || '' })) });
const hasPrivate = (c) => !!((c.contacts || []).length || (c.rules || []).some(r => r.emails));

let current = null;
export function cfg() { return current; }
export async function loadConfig() {
  const saved = await dsGet('config', null);
  const def = defaultConfig(); let priv = {}, denied = false;
  try { priv = (await dsGet('contacts', {})) || {}; } catch (e) { if (e.status !== 403 && e.status !== 401) throw e; denied = true; }
  current = joinPrivate(saved ? deepMerge(def, saved) : def, priv);
  if (!saved || !saved.risk || !saved.risk.qira || saved.risk.qira.version !== 2) current.risk.qira = def.risk.qira; // migrate earlier draft structure
  current._saved = !!saved; current._contactsDenied = denied; current._movePrivate = !!saved && hasPrivate(saved);
  return current;
}
export async function saveConfig(next, user) {
  const before = current || {};
  // a revision restored from the history has no contacts: keep the ones in use
  const { shared, priv } = splitPrivate(JSON.parse(JSON.stringify({ ...next, contacts: next.contacts || before.contacts || [] })));
  const clean = { ...shared, updatedAt: new Date().toISOString(), updatedBy: user };
  const hist = ((await dsGet('config-history', [])) || []).map(x => splitPrivate(x).shared);
  if (before._saved) hist.unshift(splitPrivate(JSON.parse(JSON.stringify(before))).shared);
  // first, so that nothing is removed from 'config' before it is safe in its own key
  if (!before._contactsDenied) { await protectKey('contacts'); await dsSet('contacts', priv); }
  await dsSet('config-history', hist.slice(0, 20));
  await dsSet('config', clean);
  current = { ...joinPrivate(clean, before._contactsDenied ? {} : priv), _saved: true, _contactsDenied: !!before._contactsDenied, _movePrivate: false };
  return current;
}
function deepMerge(a, b) {
  if (Array.isArray(b)) return b;
  if (b && typeof b === 'object' && a && typeof a === 'object' && !Array.isArray(a)) {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = deepMerge(a[k], b[k]);
    return out;
  }
  return b === undefined ? a : b;
}

export function enabledHazards(c = current) {
  const base = OPTION_CODES.hazard.filter(code => (c.hazards[code] || {}).enabled !== false);
  return base.concat((c.customHazards || []).filter(h => h.enabled !== false).map(h => h.code));
}
