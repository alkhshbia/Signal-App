// Shared definitions for published figures (spec R-18, MASTER-SPEC DATA-03).

/** Default minimum case count below which a case fatality ratio is not shown (configurable: cfrMinCases). */
export const DEFAULT_CFR_MIN_CASES = 10

export const METRIC_DEFINITIONS = Object.freeze({
    signals: Object.freeze({ id: 'signals', numerator: 'received signals', denominator: null, verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    events: Object.freeze({ id: 'events', numerator: 'verified events', denominator: null, verification: 'verified', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    cases: Object.freeze({ id: 'cases', numerator: 'reported cases', denominator: null, verification: 'verified', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    medDet: Object.freeze({ id: 'medDet', numerator: 'median detection hours', denominator: null, verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    full: Object.freeze({ id: 'full', numerator: 'signals meeting full 7-1-7 target', denominator: 'eligible received signals', verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    detection: Object.freeze({ id: 'detection', numerator: 'signals meeting detection target', denominator: 'eligible received signals', verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    notification: Object.freeze({ id: 'notification', numerator: 'signals meeting notification target', denominator: 'eligible received signals', verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
    response: Object.freeze({ id: 'response', numerator: 'signals meeting response target', denominator: 'eligible received signals', verification: 'all', duplicates: 'excluded', historical: 'excluded', period: 'group period', scope: 'requested organisation-unit scope', missing: 'omit group' }),
})

export function metricDefinition(metric) {
    return METRIC_DEFINITIONS[metric] || METRIC_DEFINITIONS.signals
}

export function metricValue(group, metric) {
    const key = metricDefinition(metric).id
    const values = {
        signals: group.n,
        events: group.events,
        cases: group.cases,
        medDet: group.K?.median?.detection,
        full: group.K?.full?.pct,
        detection: group.K?.detection?.pct,
        notification: group.K?.notification?.pct,
        response: group.K?.response?.pct,
    }
    return values[key]
}

/** Case fatality ratio in %, one decimal; null when there are too few cases to be meaningful. */
export function cfrOf(deaths, cases, minCases = DEFAULT_CFR_MIN_CASES) {
    const c = Number(cases) || 0
    const d = Number(deaths) || 0
    if (c <= 0 || c < Math.max(1, Number(minCases) || 1)) {
        return null
    }
    return Math.round((1000 * d) / c) / 10
}

/** CFR counts verified signals only. */
export const isVerified = (s) => !!(s && s.a && s.a.verifiedAt)

export function verifiedCaseTotals(signals) {
    let cases = 0
    let deaths = 0
    for (const s of signals || []) {
        if (!isVerified(s)) {continue}
        cases += Number(s.a.cases) || 0
        deaths += Number(s.a.deaths) || 0
    }
    return { cases, deaths }
}

/** "Received" excludes historical threshold periods and duplicates of another signal. */
export function isReceived(s) {
    const a = (s && s.a) || {}
    return a.historical !== 'true' && a.stage !== 'DUPLICATE'
}

// Preserve an explicit zero while leaving an entirely unreported group blank.
export function reportedCount(raw) {
    if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) {return null}
    const n = Number(raw)
    return Number.isFinite(n) && n >= 0 ? n : null
}

export function reportedTotal(signals, field) {
    let total = null
    for (const signal of signals) {
        const n = reportedCount(signal.a?.[field])
        if (n !== null) {total = (total ?? 0) + n}
    }
    return total
}
