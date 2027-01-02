// Single source of truth for the Signal Management metadata.
// gen-metadata.mjs turns this into metadata.json (DHIS2 package) and src/ids.js (UIDs for the app).
import crypto from 'node:crypto';

const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
// This app has a DHIS2 program of its own. The salt keeps every UID apart from the program that versions up to 1.3.0
// shared with another app (salt 'sigmgmt:'), so neither app can change the other's metadata or records.
export const SALT = 'signal-app:';
export const OLD_SALT = 'sigmgmt:';
// Deterministic UID from a stable key, so re-importing updates instead of duplicating.
export function uid(key, salt = SALT) {
  const h = crypto.createHash('sha256').update(salt + key).digest();
  let s = LETTERS[h[0] % 52];
  for (let i = 1; i < 11; i++) s += ALNUM[h[i] % 62];
  return s;
}

// Names and codes are unique per server, so they carry their own prefix too.
export const PREFIX = 'SGA';

export const optionSets = {
  stage: ['RAW:Raw', 'TRIAGE:Triage', 'VERIFICATION:Verification', 'RISK_ASSESSMENT:Risk assessment', 'EARLY_ACTION:Early action', 'MONITORING:Monitoring', 'CLOSED:Closed', 'DISCARDED:Discarded', 'DUPLICATE:Duplicate'],
  method: ['EBS:Event-based', 'IBS:Indicator-based', 'CONNECTOR:Connector'],
  hazardGroup: ['BIOLOGICAL:Biological', 'CHEMICAL:Chemical', 'RADIONUCLEAR:Radiological / nuclear', 'NATURAL:Natural', 'TECHNOLOGICAL:Technological', 'SOCIETAL:Societal', 'UNKNOWN:Unknown / under assessment'],
  hazard: [
    'BIO_AWD:Acute watery diarrhoea / suspected cholera', 'BIO_BLOODY_DIARRHOEA:Bloody diarrhoea / shigellosis', 'BIO_ARI:Acute respiratory illness cluster', 'BIO_SARI:Severe acute respiratory infection',
    'BIO_VHF:Viral haemorrhagic fever', 'BIO_AFP:Acute flaccid paralysis', 'BIO_MEASLES:Suspected measles / rash illness', 'BIO_MENINGITIS:Suspected meningitis', 'BIO_DIPHTHERIA:Suspected diphtheria',
    'BIO_DENGUE:Dengue / arboviral fever', 'BIO_MALARIA:Malaria increase', 'BIO_JAUNDICE:Acute jaundice syndrome', 'BIO_PLAGUE:Suspected plague', 'BIO_RABIES:Rabies / animal bite',
    'BIO_MPOX:Suspected mpox', 'BIO_UNEXPLAINED_DEATHS:Unexplained deaths / cluster of illness', 'BIO_ANIMAL_DEATHS:Unusual animal deaths or abortions', 'BIO_ZOONOSIS:Suspected zoonosis (e.g. RVF, avian influenza)',
    'BIO_FOODBORNE:Food-borne illness outbreak', 'BIO_VECTOR:Unusual vector density', 'BIO_OTHER:Other biological',
    'CHE_SPILL:Chemical spill or release', 'CHE_POISONING:Poisoning cluster', 'CHE_WATER:Water contamination', 'CHE_AIR:Air pollution / toxic smoke', 'CHE_OTHER:Other chemical',
    'RAD_EXPOSURE:Radiological exposure', 'RAD_OTHER:Other radiological / nuclear',
    'NAT_FLOOD:Flood / heavy rain', 'NAT_DROUGHT:Drought / food insecurity', 'NAT_HEAT:Extreme heat', 'NAT_EARTHQUAKE:Earthquake', 'NAT_STORM:Storm / cyclone', 'NAT_OTHER:Other natural',
    'TEC_INDUSTRIAL:Industrial accident', 'TEC_TRANSPORT:Transport accident / mass casualty', 'TEC_FIRE:Fire / explosion', 'TEC_INFRA:Infrastructure failure (power, water)', 'TEC_OTHER:Other technological',
    'SOC_DISPLACEMENT:Population displacement', 'SOC_CONFLICT:Conflict / violence', 'SOC_MASS_GATHERING:Mass gathering', 'SOC_OTHER:Other societal',
    'UNK_UNKNOWN:Unknown / under assessment'
  ],
  sector: ['HUMAN:Human health', 'ANIMAL:Animal health', 'ENVIRONMENT:Environment', 'FOOD:Food safety / agriculture', 'WASH:Water and sanitation', 'CIVIL_PROTECTION:Civil protection', 'POE:Points of entry', 'OTHER:Other'],
  source: ['COMMUNITY:Community (CBS)', 'HEALTH_FACILITY:Health facility', 'HOTLINE:Hotline / call centre', 'MEDIA:Media / social media', 'EIOS:EIOS', 'PARTNER:Partner / NGO', 'LAB:Laboratory', 'ANIMAL_HEALTH:Animal health services', 'ENVIRONMENT:Environment services', 'POE:Point of entry', 'IBS_SYSTEM:Indicator-based system', 'OTHER:Other'],
  reliability: ['UNKNOWN:Unknown', 'UNRELIABLE:Unreliable', 'FAIRLY_RELIABLE:Fairly reliable', 'RELIABLE:Reliable'],
  priority: ['HIGH:High', 'MEDIUM:Medium', 'LOW:Low'],
  risk: ['LOW:Low', 'MODERATE:Moderate', 'HIGH:High', 'VERY_HIGH:Very high'],
  confidence: ['LOW:Low', 'MEDIUM:Medium', 'HIGH:High'],
  confidentiality: ['OPEN:Open', 'RESTRICTED:Restricted', 'CONFIDENTIAL:Confidential'],
  triageOutcome: ['ADVANCE:Advance to verification', 'DUPLICATE:Duplicate', 'NOT_RELEVANT:Not relevant', 'MORE_INFO:Needs more information', 'DATA_ERROR:Data error (IBS)'],
  verifOutcome: ['TRUE:Verified - true', 'FALSE:Not true / false alarm', 'INSUFFICIENT:Insufficient information'],
  verifMethod: ['PHONE:Phone call', 'FIELD_VISIT:Field visit', 'LAB:Laboratory', 'OFFICIAL:Official confirmation', 'CROSS_SECTOR:Cross-sector confirmation', 'DATA_CHECK:Data check (IBS)', 'OTHER:Other'],
  raTool: ['QIRA:QIRA', 'BASIC:Basic 3-question', 'RRA:Rapid risk assessment', 'JRA:Joint risk assessment'],
  decision: ['EARLY_ACTION:Early action', 'MONITOR:Monitor', 'CLOSE:Close - no further action'],
  actionType: ['INVESTIGATION:Investigation', 'SAMPLING:Sample collection', 'CASE_MGMT:Case management', 'IPC:Infection prevention and control', 'VACCINATION:Vaccination', 'VECTOR:Vector control', 'WASH:WASH', 'RISK_COMM:Risk communication', 'ANIMAL:Animal control', 'DECON:Decontamination', 'FOOD_RECALL:Food recall', 'EVACUATION:Evacuation / shelter', 'COORDINATION:Coordination', 'RRT:RRT deployment', 'OTHER:Other'],
  actionStatus: ['PLANNED:Planned', 'IN_PROGRESS:In progress', 'BLOCKED:Blocked', 'COMPLETED:Completed', 'CANCELLED:Cancelled'],
  discardReason: ['NOT_HEALTH:Not relevant to public health', 'NOT_TRUE:Not a true event', 'DUPLICATE:Duplicate signal', 'OUT_OF_AREA:Outside area of responsibility', 'DATA_ERROR:Data entry error', 'OTHER:Other'],
  // An empty status means "pending review": nobody has said yet whether the action applies.
  eraStatus: ['DONE:Achieved', 'NOT_DONE:Applicable and open', 'NA:Not applicable'],
  era: ['ERA1:ERA1 Investigation or response team', 'ERA2:ERA2 Epidemiological analysis and risk assessment', 'ERA3:ERA3 Laboratory confirmation', 'ERA4:ERA4 Case management and IPC', 'ERA5:ERA5 Public health countermeasures', 'ERA6:ERA6 Risk communication and community engagement', 'ERA7:ERA7 Coordination mechanism', 'NONE:Supports the wider response'],
  interval717: ['DETECTION:Detection', 'NOTIFICATION:Notification', 'RESPONSE:Early response'],
  beKind: ['BOTTLENECK:Bottleneck', 'ENABLER:Enabler'],
  caTerm: ['IMMEDIATE:Immediate', 'LONG_TERM:Long-term'],
  caStatus: ['NOT_STARTED:Not started', 'IN_PROGRESS:In progress', 'STUCK:Stuck', 'DEFERRED:Deferred', 'COMPLETED:Completed'],
  origin: ['MANUAL:Manual entry', 'EIOS:EIOS (pinned article)', 'IBS:IBS threshold rule', 'CONNECTOR:Other connector', 'IMPORT:Bulk import'],
  closeReason: ['CONTROLLED:Event controlled', 'NO_RISK:No further risk', 'TRANSFERRED:Transferred to event / incident management', 'FALSE_ALARM:False alarm (late finding)', 'DUPLICATE:Duplicate', 'DATA_ERROR:Data error', 'HISTORICAL:Historical signal', 'RULE_DISABLED:Threshold rule disabled', 'ADMIN:Administrative closure', 'OTHER:Other']
};

// Tracked entity attributes (program attributes). key: [name, valueType, optionSet?, extra]
export const attributes = {
  key: ['Signal key', 'TEXT', null, { unique: true, searchable: true, displayInList: true }],
  title: ['Signal title', 'TEXT', null, { searchable: true, displayInList: true }],
  stage: ['Signal stage', 'TEXT', 'stage', { displayInList: true }],
  method: ['Detection method', 'TEXT', 'method'],
  hazardGroup: ['Hazard group', 'TEXT', 'hazardGroup'],
  hazard: ['Hazard', 'TEXT', 'hazard', { displayInList: true }],
  leadSector: ['Lead sector', 'TEXT', 'sector'],
  sectors: ['Sectors involved', 'TEXT'],
  source: ['Source channel', 'TEXT', 'source'],
  owner: ['Owner (username)', 'TEXT'],
  priority: ['Priority', 'TEXT', 'priority'],
  risk: ['Decided risk level', 'TEXT', 'risk'],
  decision: ['Latest decision', 'TEXT', 'decision'],
  confidentiality: ['Confidentiality', 'TEXT', 'confidentiality'],
  onset: ['Date of onset', 'DATE'],
  detectedAt: ['Detected at', 'DATETIME'],
  notifiedAt: ['Notified at', 'DATETIME'],
  triagedAt: ['Triaged at', 'DATETIME'],
  verifiedAt: ['Verified at', 'DATETIME'],
  responseStartAt: ['Early response started at', 'DATETIME'],
  responseDoneAt: ['Early response completed at', 'DATETIME'],
  closedAt: ['Closed at', 'DATETIME'],
  stageEnteredAt: ['Stage entered at', 'DATETIME'],
  nextReview: ['Next review date', 'DATE'],
  cases: ['Cases (latest)', 'INTEGER_ZERO_OR_POSITIVE'],
  deaths: ['Deaths (latest)', 'INTEGER_ZERO_OR_POSITIVE'],
  duplicateOf: ['Duplicate of (signal key)', 'TEXT'],
  historical: ['Historical signal', 'BOOLEAN'],
  ibsKey: ['IBS rule key', 'TEXT', null, { unique: true }],
  sourceCount: ['Number of sources', 'INTEGER_ZERO_OR_POSITIVE'],
  origin: ['Origin system', 'TEXT', 'origin', { displayInList: true }],
  extId: ['External ID (source system)', 'TEXT', null, { unique: true, searchable: true }],
  extUrl: ['Source article link', 'TEXT'],
  extPinnedAt: ['Pinned in source system at', 'DATETIME'],
  extBoards: ['Source boards', 'TEXT']
};

// Program stages: key: { name, repeatable, des: { key: [name, valueType, optionSet?] } }
export const stages = {
  intake: { name: 'Intake', repeatable: false, des: {
    report: ['Original report', 'LONG_TEXT'], reliability: ['Source reliability', 'TEXT', 'reliability'],
    peopleAffected: ['People affected', 'INTEGER_ZERO_OR_POSITIVE'],
    animals: ['Animals affected', 'INTEGER_ZERO_OR_POSITIVE'], animalDeaths: ['Animal deaths', 'INTEGER_ZERO_OR_POSITIVE'],
    place: ['Place detail (village, site)', 'TEXT'],
    reporterOrg: ['Reporting organisation or channel', 'TEXT'], signalDefinition: ['Signal definition (reporter)', 'TEXT'] } },
  sourceReport: { name: 'Source report', repeatable: true, des: {
    srcChannel: ['Additional source channel', 'TEXT', 'source'], srcText: ['Additional report text', 'LONG_TEXT'],
    srcFromSignal: ['Merged from signal key', 'TEXT'] } },
  // Personal and confidential content lives only here. The stage is shared with the triage, risk assessment and
  // manager groups; reporters can write to it but not read it, viewers have no access. DHIS2 enforces this.
  restricted: { name: 'Restricted details', repeatable: true, des: {
    rdKind: ['Restricted record type', 'TEXT'], rdTitle: ['Restricted title', 'TEXT'], rdReport: ['Restricted report text', 'LONG_TEXT'],
    reporterName: ['Reporter name', 'TEXT'], reporterPhone: ['Reporter phone', 'TEXT'] } },
  ibs: { name: 'IBS trigger', repeatable: false, des: {
    ibsRule: ['IBS rule id', 'TEXT'], ibsPeriod: ['IBS period', 'TEXT'],
    ibsObserved: ['IBS observed value', 'NUMBER'], ibsThreshold: ['IBS threshold', 'NUMBER'], ibsType: ['IBS threshold type', 'TEXT'],
    ibsTrend: ['IBS trend (JSON)', 'LONG_TEXT'] } },
  triage: { name: 'Triage', repeatable: true, des: {
    triageOutcome: ['Triage outcome', 'TEXT', 'triageOutcome'], triageNotes: ['Triage notes', 'LONG_TEXT'],
    triageDefinition: ['Signal definition (triage)', 'TEXT'], triageDiscard: ['Triage discard reason', 'TEXT', 'discardReason'],
    triageDuplicateOf: ['Triage duplicate of', 'TEXT'], triageDue: ['Follow-up due date', 'DATE'] } },
  verification: { name: 'Verification', repeatable: true, des: {
    q1: ['Q1 Signal true', 'BOOLEAN'], q2: ['Q2 Credible source', 'BOOLEAN'], q3: ['Q3 Meets signal definition', 'BOOLEAN'],
    verifOutcome: ['Verification outcome', 'TEXT', 'verifOutcome'], verifMethod: ['Verification method', 'TEXT', 'verifMethod'],
    verifDefinition: ['Signal definition (verification)', 'TEXT'], verifNotes: ['Verification notes', 'LONG_TEXT'],
    verifDiscard: ['Verification discard reason', 'TEXT', 'discardReason'], verifDue: ['Verification follow-up date', 'DATE'],
    verifCases: ['Cases at verification', 'INTEGER_ZERO_OR_POSITIVE'], verifDeaths: ['Deaths at verification', 'INTEGER_ZERO_OR_POSITIVE'] } },
  risk: { name: 'Risk assessment', repeatable: true, des: {
    raTool: ['Risk assessment tool', 'TEXT', 'raTool'], raAnswers: ['Risk assessment answers (JSON)', 'LONG_TEXT'],
    raComputed: ['Computed risk', 'TEXT', 'risk'], raDecided: ['Decided risk', 'TEXT', 'risk'], raOverride: ['Override justification', 'LONG_TEXT'],
    raConfidence: ['Assessment confidence', 'TEXT', 'confidence'], raDecision: ['Decision', 'TEXT', 'decision'],
    raJustification: ['Decision justification', 'LONG_TEXT'], raNextReview: ['Next review', 'DATE'], raIhr: ['Consider IHR notification', 'BOOLEAN'],
    raSectors: ['Participating sectors', 'TEXT'], raPreVerification: ['Pre-verification assessment', 'BOOLEAN'] } },
  action: { name: 'Early action', repeatable: true, des: {
    actType: ['Action type', 'TEXT', 'actionType'], actDescription: ['Action description', 'LONG_TEXT'], actResponsible: ['Responsible team / person', 'TEXT'],
    actSector: ['Action sector', 'TEXT', 'sector'], actDue: ['Action due date', 'DATE'], actStatus: ['Action status', 'TEXT', 'actionStatus'],
    actCompleted: ['Action completed date', 'DATE'],
    // one accountable DHIS2 user, the early response action it supports, and the follow-up
    actEra: ['Early response action it supports', 'TEXT', 'era'], actAssignee: ['Assigned to (username)', 'TEXT'],
    actBlocker: ['What is blocking it', 'LONG_TEXT'], actNextStep: ['Next step', 'LONG_TEXT'], actOutcome: ['Outcome', 'LONG_TEXT'],
    actNotice: ['Assignment email status', 'TEXT'] } },
  closure: { name: 'Closure', repeatable: true, des: {
    closeReason: ['Closure reason', 'TEXT', 'closeReason'], closeNotes: ['Closure notes', 'LONG_TEXT'],
    reopenReason: ['Reopen reason', 'LONG_TEXT'] } },
  log: { name: 'Workflow log', repeatable: true, des: {
    logFrom: ['Log from stage', 'TEXT'], logTo: ['Log to stage', 'TEXT'], logAction: ['Log action', 'TEXT'], logReason: ['Log reason', 'LONG_TEXT'], logUser: ['Log user', 'TEXT'] } },
  // 7-1-7 record (RTSL BRD section 5): one per signal, updated in place. Milestone dates themselves are attributes
  // (onset = emergence, detectedAt, notifiedAt, responseStartAt/responseDoneAt derived from the seven early response actions).
  s717: { name: '7-1-7 record', repeatable: false, des: {
    msEmergenceNarr: ['7-1-7 emergence narrative', 'LONG_TEXT'], msDetectionNarr: ['7-1-7 detection narrative', 'LONG_TEXT'],
    msNotificationNarr: ['7-1-7 notification narrative', 'LONG_TEXT'], msResponseNarr: ['7-1-7 early response narrative', 'LONG_TEXT'],
    msEmergenceSource: ['7-1-7 emergence date source', 'TEXT'], msDetectionSource: ['7-1-7 detection date source', 'TEXT'],
    notifDistrict: ['Date of notification to district', 'DATE'], notifRegion: ['Date of notification to region', 'DATE'], notifNational: ['Date of notification to national', 'DATE'],
    era1Status: ['ERA1 Investigation / response team status', 'TEXT', 'eraStatus'], era1Date: ['ERA1 date', 'DATE'], era1Reason: ['ERA1 not applicable reason', 'LONG_TEXT'],
    era2Status: ['ERA2 Epidemiological analysis and risk assessment status', 'TEXT', 'eraStatus'], era2Date: ['ERA2 date', 'DATE'], era2Reason: ['ERA2 not applicable reason', 'LONG_TEXT'],
    era3Status: ['ERA3 Laboratory confirmation status', 'TEXT', 'eraStatus'], era3Date: ['ERA3 date', 'DATE'], era3Reason: ['ERA3 not applicable reason', 'LONG_TEXT'],
    era4Status: ['ERA4 Case management and IPC status', 'TEXT', 'eraStatus'], era4Date: ['ERA4 date', 'DATE'], era4Reason: ['ERA4 not applicable reason', 'LONG_TEXT'],
    era5Status: ['ERA5 Public health countermeasures status', 'TEXT', 'eraStatus'], era5Date: ['ERA5 date', 'DATE'], era5Reason: ['ERA5 not applicable reason', 'LONG_TEXT'],
    era6Status: ['ERA6 Risk communication and community engagement status', 'TEXT', 'eraStatus'], era6Date: ['ERA6 date', 'DATE'], era6Reason: ['ERA6 not applicable reason', 'LONG_TEXT'],
    era7Status: ['ERA7 Coordination mechanism status', 'TEXT', 'eraStatus'], era7Date: ['ERA7 date', 'DATE'], era7Reason: ['ERA7 not applicable reason', 'LONG_TEXT'],
    eraMeta: ['ERA evidence and provenance (JSON)', 'LONG_TEXT'],
    reviewHeld: ['Early action review held', 'BOOLEAN'], reviewDate: ['Early action review date', 'DATE'],
    eventEndDate: ['Event end date', 'DATE'], lastOnset: ['Date of last onset of illness', 'DATE'],
    casesConfirmed: ['Confirmed cases', 'INTEGER_ZERO_OR_POSITIVE'] } },
  bottleneck: { name: '7-1-7 bottleneck / enabler', repeatable: true, des: {
    beKind: ['Bottleneck or enabler', 'TEXT', 'beKind'], beInterval: ['7-1-7 interval', 'TEXT', 'interval717'],
    beDescription: ['Bottleneck / enabler description', 'LONG_TEXT'], beCategory: ['Bottleneck / enabler category (taxonomy code)', 'TEXT'],
    beJee: ['JEE technical area', 'TEXT'], beTop: ['Top priority', 'BOOLEAN'],
    beEra: ['Early response action affected', 'TEXT', 'era'], beTask: ['Linked task (event id)', 'TEXT'] } },
  corrective: { name: '7-1-7 corrective action', repeatable: true, des: {
    caBottleneck: ['Linked bottleneck (event id)', 'TEXT'], caDescription: ['Corrective action', 'LONG_TEXT'], caTerm: ['Immediate or long-term', 'TEXT', 'caTerm'],
    caPerson: ['Responsible person', 'TEXT'], caInstitution: ['Responsible institution', 'TEXT'], caStart: ['Target start date', 'DATE'], caEnd: ['Target end date', 'DATE'],
    caStatus: ['Implementation status', 'TEXT', 'caStatus'], caCompleted: ['Completion date', 'DATE'], caTop: ['Corrective action top priority', 'BOOLEAN'],
    caOpportunities: ['Opportunities for planning and funding', 'LONG_TEXT'], caTimeframe: ['Target timeframe (quarter)', 'TEXT'] } },
  enrichment: { name: 'Open-source enrichment', repeatable: true, des: {
    enrQuery: ['Enrichment query', 'LONG_TEXT'], enrSources: ['Enrichment results (JSON)', 'LONG_TEXT'], enrSummary: ['Enrichment AI summary', 'LONG_TEXT'],
    enrModel: ['Enrichment AI model', 'TEXT'], enrStatus: ['Enrichment status', 'TEXT'] } },
  notification: { name: 'Notification log', repeatable: true, des: {
    notTemplate: ['Notification template', 'TEXT'], notRecipients: ['Notification recipients', 'LONG_TEXT'], notSubject: ['Notification subject', 'TEXT'], notStatus: ['Notification status', 'TEXT'] } }
};

export const userGroups = {
  reporters: 'Signal app - Signal reporters', triage: 'Signal app - Triage and verification', assessors: 'Signal app - Risk assessors and response',
  managers: 'Signal app - Signal managers', viewers: 'Signal app - Signal viewers', admins: 'Signal app - Configuration admins'
};
