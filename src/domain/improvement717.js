// 7-1-7 bottlenecks, enablers and corrective actions on one signal (spec L-01).
// Pure helpers: validation and the list views used by the 7-1-7 tab. Writes go through workflow.saveEvent.

export const BE_FIELDS = ['beKind', 'beInterval', 'beCategory', 'beJee', 'beDescription', 'beTop']
export const CA_FIELDS = [
    'caBottleneck',
    'caDescription',
    'caTerm',
    'caPerson',
    'caInstitution',
    'caStart',
    'caEnd',
    'caStatus',
    'caCompleted',
    'caTop',
    'caOpportunities',
    'caTimeframe',
]

export function bottlenecksOf(sig) {
    return (sig.events || []).filter((e) => e.stage === 'bottleneck')
}
export function correctivesOf(sig) {
    return (sig.events || []).filter((e) => e.stage === 'corrective')
}

/** Corrective actions linked to one bottleneck event. */
export function correctivesFor(sig, bottleneckEvent) {
    return correctivesOf(sig).filter((c) => c.v.caBottleneck === bottleneckEvent)
}

/** Returns a list of problems (field keys); empty when the bottleneck or enabler can be saved. */
export function validateBottleneck(v) {
    const missing = []
    if (!['BOTTLENECK', 'ENABLER'].includes(v.beKind)) {missing.push('beKind')}
    if (!['DETECTION', 'NOTIFICATION', 'RESPONSE'].includes(v.beInterval)) {missing.push('beInterval')}
    if (!String(v.beDescription || '').trim()) {missing.push('beDescription')}
    return missing
}

/**
 * Returns a list of problems (field keys); empty when the corrective action can be saved.
 * `today` is the local calendar day (YYYY-MM-DD) in the configured time zone.
 */
export function validateCorrective(v, { bottlenecks = [], today } = {}) {
    const problems = []
    if (!v.caBottleneck || !bottlenecks.some((b) => b.event === v.caBottleneck)) {problems.push('caBottleneck')}
    if (!String(v.caDescription || '').trim()) {problems.push('caDescription')}
    if (!['IMMEDIATE', 'LONG_TERM'].includes(v.caTerm)) {problems.push('caTerm')}
    if (!['NOT_STARTED', 'IN_PROGRESS', 'STUCK', 'DEFERRED', 'COMPLETED'].includes(v.caStatus)) {problems.push('caStatus')}
    if (v.caStatus === 'COMPLETED' && !v.caCompleted) {problems.push('caCompleted')}
    if (v.caStart && v.caEnd && v.caEnd < v.caStart) {problems.push('caEnd')}
    if (today && v.caCompleted && v.caCompleted > today) {problems.push('caCompleted')}
    return [...new Set(problems)]
}

/** Values written for a corrective action: completed date only kept while the status is COMPLETED. */
export function correctiveValues(v) {
    const out = Object.fromEntries(CA_FIELDS.map((k) => [k, v[k] ?? '']))
    if (out.caStatus !== 'COMPLETED') {out.caCompleted = ''}
    out.caTop = out.caTop === true || out.caTop === 'true' ? 'true' : ''
    return out
}

export function bottleneckValues(v) {
    const out = Object.fromEntries(BE_FIELDS.map((k) => [k, v[k] ?? '']))
    out.beTop = out.beTop === true || out.beTop === 'true' ? 'true' : ''
    return out
}

/** A one-line summary for the workflow log. */
export function logSummary(kind, v) {
    const text = String(v.beDescription || v.caDescription || '').replace(/\s+/g, ' ').trim()
    return `${kind}: ${text.slice(0, 120)}`
}
