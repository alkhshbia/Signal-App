// Restricted content (reporter identity, and the title and report of restricted or confidential signals).
// It is stored only in the "Restricted details" program stage, whose DHIS2 sharing lets the triage, risk
// assessment and manager groups read it; reporters can write but not read it; viewers have no access.
// DHIS2 leaves events of a stage the user cannot read out of the API response, so "no restricted event"
// on a restricted signal means "not visible to you".

export const RESTRICTED_LEVELS = ['RESTRICTED', 'CONFIDENTIAL'];
export const isRestricted = (sig) => RESTRICTED_LEVELS.includes((sig && sig.a && sig.a.confidentiality) || '');

// Placeholder stored in the shared title attribute and the shared intake report of a restricted signal.
export const maskedTitle = (level, hazardLabel) => `${level === 'CONFIDENTIAL' ? 'Confidential' : 'Restricted'} signal${hazardLabel ? ' – ' + hazardLabel : ''}`;
export const MASKED_REPORT = '[Restricted: the report is kept in the restricted details, visible to cleared users only]';

// Split a new signal's form data into the shared part and the restricted event values (or null).
export function splitRestricted(d, hazardLabel) {
  const restrictedSig = RESTRICTED_LEVELS.includes(d.confidentiality || '');
  const values = { rdKind: 'INTAKE' };
  if (d.reporterName) values.reporterName = d.reporterName;
  if (d.reporterPhone) values.reporterPhone = d.reporterPhone;
  if (restrictedSig) { values.rdTitle = d.title || ''; values.rdReport = d.report || ''; }
  const needed = restrictedSig || d.reporterName || d.reporterPhone;
  return {
    title: restrictedSig ? maskedTitle(d.confidentiality, hazardLabel) : d.title,
    report: restrictedSig ? MASKED_REPORT : d.report,
    restricted: needed ? values : null
  };
}

// What the current user can see of a signal's restricted details.
export function restrictedView(sig) {
  const evs = (sig.events || []).filter(e => e.stage === 'restricted');
  const intake = evs.filter(e => (e.v.rdKind || 'INTAKE') === 'INTAKE').slice(-1)[0];
  const sources = evs.filter(e => e.v.rdKind === 'SOURCE');
  const restrictedSig = isRestricted(sig);
  return {
    restrictedSig,
    visible: !!intake || (!restrictedSig && evs.length > 0),
    hidden: restrictedSig && !intake,           // restricted signal, but this user cannot read its details
    title: restrictedSig && intake ? intake.v.rdTitle : null,
    report: restrictedSig && intake ? intake.v.rdReport : null,
    reporterName: intake ? intake.v.reporterName : null,
    reporterPhone: intake ? intake.v.reporterPhone : null,
    sources
  };
}

// Title to show to this user: the real one when they can read it, else the shared placeholder.
export const displayTitle = (sig) => { const r = restrictedView(sig); return (r.title || sig.a.title || ''); };
