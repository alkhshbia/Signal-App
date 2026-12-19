const EMPTY_KPI = { n: 0, met: 0, pct: null }

export function emptyGroup(key) {
    return {
        key,
        sigs: [],
        rows: [],
        n: 0,
        events: 0,
        verified: 0,
        open: 0,
        high: 0,
        cases: 0,
        deaths: 0,
        cfr: null,
        K: {
            detection: { ...EMPTY_KPI },
            notification: { ...EMPTY_KPI },
            response: { ...EMPTY_KPI },
            full: { ...EMPTY_KPI },
            median: { detection: null, notification: null, response: null },
        },
    }
}

/**
 * Hazards that have at least one signal, sorted by count desc.
 * (Zero-filled full option list made “Signals by hazard” unreadable.)
 */
export function hazardsForChart(byHaz) {
    return (byHaz || [])
        .filter((g) => g && g.n > 0)
        .sort(
            (a, b) =>
                b.n - a.n || String(a.key).localeCompare(String(b.key))
        )
}

/**
 * Coloured bars for “Full 7-1-7 met by hazard group”.
 * Include groups with events even when full.n is still 0 (partial 7-1-7 dates)
 * so the chart is not empty while the table shows notification/response rows.
 */
export function fullByHazardGroupBars(byGroup, palette = []) {
    return (byGroup || [])
        .filter((g) => (g.K?.full?.n > 0) || (g.events > 0))
        .map((g, i) => ({
            key: g.key,
            value: g.K?.full?.pct ?? 0,
            met: g.K?.full?.met ?? 0,
            n: g.K?.full?.n ?? 0,
            color: palette[i % Math.max(palette.length, 1)] || undefined,
        }))
}

export function caStatusCounts(list, statuses) {
    return Object.fromEntries(
        statuses.map((s) => [
            s,
            (list || []).filter((c) => c.v?.caStatus === s).length,
        ])
    )
}

export function intervalCounts(list, intervals) {
    return Object.fromEntries(
        intervals.map((iv) => [
            iv,
            (list || []).filter((x) => x.v?.beInterval === iv).length,
        ])
    )
}

export const PERF_CSV_HEAD = [
    'Group',
    'Signals',
    'Events',
    'Open',
    'High/very high',
    'Cases',
    'Deaths',
    'CFR % (verified deaths/cases)',
    'CFR verified deaths',
    'CFR verified cases',
    'Median detection days',
    'Detection met %',
    'Notification met %',
    'Response met %',
    'All targets met %',
]

export function perfCsvRows(groups, labelFn) {
    return (groups || []).map((g) => [
        labelFn(g.key),
        g.n,
        g.events,
        g.open,
        g.high,
        g.cases ?? '',
        g.deaths ?? '',
        g.cfr ?? '',
        g.cfrDeaths ?? '',
        g.cfrCases ?? '',
        g.K.median.detection ?? '',
        g.K.detection.pct ?? '',
        g.K.notification.pct ?? '',
        g.K.response.pct ?? '',
        g.K.full.pct ?? '',
    ])
}
