/**
 * Epidemiology figures for Trend Analysis.
 * Weeks are ISO epidemiological weeks. Rates use population when it exists.
 */
import { cfg, hazardGroupOf } from './config.js'
import { cfrOf, verifiedCaseTotals } from './figures.js'
import { ouAncestor } from './store.js'
import { isTestSurveillanceRecord } from './testRecords.js'
import { parseUtc } from './time.js'

export function isoEpiWeek(ymd) {
    const raw = String(ymd || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return null
    }
    const d = new Date(`${raw}T12:00:00Z`)
    if (Number.isNaN(+d)) {
        return null
    }
    const day = d.getUTCDay() || 7
    d.setUTCDate(d.getUTCDate() + 4 - day)
    const year = d.getUTCFullYear()
    const yearStart = new Date(Date.UTC(year, 0, 1))
    const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
    const key = `${year}-W${String(week).padStart(2, '0')}`
    return { year, week, key, label: key }
}

export function addDays(ymd, days) {
    const d = parseUtc(ymd)
    if (!d) {
        return ''
    }
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
}

export function shiftYear(ymd, years) {
    const d = parseUtc(ymd)
    if (!d) {
        return ''
    }
    const month = d.getUTCMonth()
    d.setUTCFullYear(d.getUTCFullYear() + years)
    if (d.getUTCMonth() !== month) {
        d.setUTCDate(0)
    }
    return d.toISOString().slice(0, 10)
}

function dayOf(value) {
    const d = parseUtc(value)
    return d ? d.toISOString().slice(0, 10) : ''
}

function inRange(day, from, to) {
    if (!day) {
        return false
    }
    if (from && day < from) {
        return false
    }
    if (to && day > to) {
        return false
    }
    return true
}

export function signalDay(signal) {
    return dayOf(
        signal?.a?.onset || signal?.a?.detectedAt || signal?.enrolledAt
    )
}

export function caseDay(row) {
    return dayOf(row?.onset || row?.enrolledAt)
}

export const MISSING_PLACE = '__missing_place__'

function placeOf(orgUnit, level = 2) {
    return ouAncestor(orgUnit, level) || orgUnit || ''
}

function placeKey(orgUnit, level = 2) {
    return placeOf(orgUnit, level) || MISSING_PLACE
}

export function signalMatches(signal, filters = {}) {
    const { hazard, hazardGroup, region, source } = filters
    if (hazard && signal?.a?.hazard !== hazard) {
        return false
    }
    if (hazardGroup && hazardGroupOf(signal?.a?.hazard) !== hazardGroup) {
        return false
    }
    if (region && placeOf(signal?.orgUnit) !== region) {
        return false
    }
    if (source && signal?.a?.source !== source) {
        return false
    }
    return true
}

export function caseMatches(row, filters = {}, signalsById = new Map()) {
    const { hazard, hazardGroup, region, source } = filters
    if (hazard && row?.hazard !== hazard) {
        return false
    }
    if (hazardGroup && hazardGroupOf(row?.hazard) !== hazardGroup) {
        return false
    }
    if (region && placeOf(row?.orgUnit) !== region) {
        return false
    }
    if (source) {
        const linked = signalsById.get(row?.signalId)
        if (!linked || linked.a?.source !== source) {
            return false
        }
    }
    return true
}

function num(value) {
    const n = Number(value)
    return Number.isFinite(n) ? n : 0
}

export function weekKeysBetween(from, to) {
    if (!from || !to || from > to) {
        return []
    }
    const keys = []
    let cursor = from
    const seen = new Set()
    while (cursor <= to) {
        const wk = isoEpiWeek(cursor)
        if (wk && !seen.has(wk.key)) {
            seen.add(wk.key)
            keys.push(wk.key)
        }
        cursor = addDays(cursor, 1)
        if (keys.length > 120) {
            break
        }
    }
    return keys
}

function emptyWeek(key) {
    return {
        key,
        label: key,
        cases: 0,
        deaths: 0,
        signals: 0,
        alerts: 0,
        verified: 0,
    }
}

export function isAlertSignal(signal) {
    return (
        signal?.a?.decision === 'EARLY_ACTION' ||
        signal?.a?.stage === 'EARLY_ACTION' ||
        !!signal?.a?.responseStartAt
    )
}

/** WHO event: a signal that has been verified. */
export function isEventSignal(signal) {
    const a = signal?.a || {}
    const stage = a.stage || 'RAW'
    return (
        !!a.verifiedAt ||
        ['RISK_ASSESSMENT', 'EARLY_ACTION', 'MONITORING', 'CLOSED'].includes(
            stage
        )
    )
}

export function partitionTestSignals(signals, includeTest = false) {
    const kept = []
    let excluded = 0
    for (const signal of signals || []) {
        if (!includeTest && isTestSurveillanceRecord(signal)) {
            excluded += 1
            continue
        }
        kept.push(signal)
    }
    return { signals: kept, excluded }
}

export function partitionTestCases(cases, signalsById, includeTest = false) {
    const kept = []
    let excluded = 0
    for (const row of cases || []) {
        const linked = signalsById?.get?.(row?.signalId)
        const dummy =
            isTestSurveillanceRecord(row) ||
            (linked && isTestSurveillanceRecord(linked))
        if (!includeTest && dummy) {
            excluded += 1
            continue
        }
        kept.push(row)
    }
    return { cases: kept, excluded }
}

const minCases = () => (cfg() || {}).cfrMinCases

export function signalsInPeriod(signals, from, to) {
    return (signals || []).filter((signal) =>
        inRange(signalDay(signal), from, to)
    )
}

export function casesInPeriod(cases, from, to) {
    return (cases || []).filter((row) => inRange(caseDay(row), from, to))
}

export function pctChange(current, baseline) {
    const now = num(current)
    const then = num(baseline)
    if (then === 0 && now === 0) {
        return 0
    }
    if (then === 0) {
        return null
    }
    return Math.round(((now - then) / then) * 1000) / 10
}

export function headerFigures({
    signals = [],
    cases = [],
    useCases = false,
} = {}) {
    let caseCount = 0
    let deaths = 0
    if (useCases) {
        caseCount = cases.length
        deaths = cases.filter((row) => row?.outcome === 'DIED').length
    } else {
        for (const signal of signals) {
            caseCount += num(signal?.a?.cases)
            deaths += num(signal?.a?.deaths)
        }
    }
    const signalCount = signals.length
    const events = signals.filter(isEventSignal).length
    const alerts = signals.filter(isAlertSignal).length
    const verified = signals.filter((s) => s?.a?.verifiedAt).length
    return {
        cases: caseCount,
        deaths,
        // R-18: from verified signals only (or the case registry), hidden below the minimum case count.
        cfr: useCases
            ? cfrOf(deaths, caseCount, minCases())
            : cfrOf(verifiedCaseTotals(signals).deaths, verifiedCaseTotals(signals).cases, minCases()),
        signals: signalCount,
        events,
        alerts,
        verified,
        verifiedPct:
            signalCount > 0
                ? Math.round((1000 * verified) / signalCount) / 10
                : null,
        caseSource: useCases ? 'cases' : 'signals',
    }
}

export function activeWeeks(series) {
    const rows = series || []
    const shown = rows.filter(
        (row) => row.cases > 0 || row.deaths > 0 || row.signals > 0
    )
    return { shown, hidden: rows.length - shown.length }
}

export function weeklyTotal(series) {
    const rows = series || []
    const total = rows.reduce(
        (acc, row) => {
            acc.cases += row.cases
            acc.deaths += row.deaths
            acc.signals += row.signals
            acc.alerts += row.alerts
            acc.verified += row.verified
            return acc
        },
        { cases: 0, deaths: 0, signals: 0, alerts: 0, verified: 0 }
    )
    return {
        ...total,
        cfr: cfrOf(total.deaths, total.cases, minCases()),
        verifiedPct:
            total.signals > 0
                ? Math.round((1000 * total.verified) / total.signals) / 10
                : null,
    }
}

export function crossedWeeks(series, threshold) {
    if (threshold == null) {
        return []
    }
    return (series || [])
        .filter((row) => row.cases >= threshold && row.cases > 0)
        .map((row) => row.key)
}

export function leadingPlace(placeCounts, nameOf) {
    let best = null
    for (const [id, cases] of placeCounts || []) {
        if (!best || cases > best.cases) {
            best = { id, cases, label: nameOf ? nameOf(id) : id }
        }
    }
    return best
}

export function surveillanceBrief({
    hazardLabel,
    placeLabel,
    period,
    figures,
    previous,
    series,
    rule,
    leading,
    excludedSignals = 0,
    excludedCases = 0,
    includeTest = false,
    populationMissing = false,
    personMissing = true,
    caseSource = 'signals',
} = {}) {
    const hazard = hazardLabel || 'All hazards'
    const place = placeLabel || 'all places'
    const parts = []
    const from = period?.from || 'the first recorded day'
    const to = period?.to || 'the last recorded day'
    parts.push(
        `${hazard} in ${place}, ${from} to ${to}: ${figures.cases} cases, ${figures.deaths} deaths` +
            (figures.cfr == null ? '' : `, case fatality ${figures.cfr}%`) +
            `, ${figures.signals} signals, ${figures.events} events, ${figures.alerts} alerts` +
            (figures.verifiedPct == null
                ? '.'
                : `, ${figures.verifiedPct}% verified.`)
    )
    const trend = trendWord(series)
    if (trend.word === 'not enough weeks') {
        parts.push(trend.detail)
    } else {
        parts.push(`${hazard} is ${trend.word}. ${trend.detail}`)
    }
    if (leading?.cases) {
        parts.push(
            `The highest case count is in ${leading.label} (${leading.cases} cases).`
        )
    }
    const threshold = absoluteThreshold(rule)
    const crossed = crossedWeeks(series, threshold)
    if (!rule) {
        parts.push('No threshold rule exists for this hazard.')
    } else if (threshold == null) {
        parts.push(
            `A threshold rule exists (${rule.name || rule.id || 'unnamed'}), but it is not an absolute case count, so no threshold line is drawn.`
        )
    } else if (crossed.length) {
        parts.push(
            `The alert threshold of ${threshold} cases was crossed in ${crossed.join(', ')}. The first crossing week is ${crossed[0]}.`
        )
    } else {
        parts.push(
            `The alert threshold of ${threshold} cases was not crossed in the selected weeks.`
        )
    }
    if (previous) {
        parts.push(
            changeSentence(
                'Cases',
                figures.cases,
                previous.cases,
                'the previous period'
            )
        )
        parts.push(
            changeSentence(
                'Deaths',
                figures.deaths,
                previous.deaths,
                'the previous period'
            )
        )
    }
    const limits = []
    if (caseSource === 'cases') {
        limits.push('Cases and deaths are counted from the Cases registry.')
    } else {
        limits.push(
            'The Cases registry returned no rows, so cases and deaths are the counts recorded on signals.'
        )
    }
    if (!includeTest && (excludedSignals || excludedCases)) {
        limits.push(
            `${excludedSignals} signal${excludedSignals === 1 ? '' : 's'} and ${excludedCases} case${excludedCases === 1 ? '' : 's'} marked dummy or not real were excluded.`
        )
    } else if (includeTest && (excludedSignals || excludedCases)) {
        limits.push(
            'Test records marked dummy or not real are included in these figures.'
        )
    }
    if (populationMissing) {
        limits.push(
            'Population is unavailable, so place figures are counts, not attack rates.'
        )
    }
    if (personMissing) {
        limits.push('The Cases program has no sex or age field.')
    }
    parts.push(`Limits: ${limits.join(' ')}`)
    return parts.join(' ')
}

/**
 * Weekly epi series.
 * Case rows are used when the Cases registry returned records.
 * Otherwise cases and deaths are the counts recorded on signals.
 */
export function weeklyEpiSeries({
    signals = [],
    cases = [],
    useCases = false,
    from = '',
    to = '',
} = {}) {
    const map = new Map()
    let minDay = ''
    let maxDay = ''
    const noteDay = (day) => {
        if (!day) {
            return
        }
        if (!minDay || day < minDay) {
            minDay = day
        }
        if (!maxDay || day > maxDay) {
            maxDay = day
        }
    }
    const touch = (day) => {
        const wk = isoEpiWeek(day)
        if (!wk) {
            return null
        }
        if (!map.has(wk.key)) {
            map.set(wk.key, emptyWeek(wk.key))
        }
        return map.get(wk.key)
    }
    for (const signal of signals) {
        const day = signalDay(signal)
        if (!inRange(day, from, to)) {
            continue
        }
        noteDay(day)
        const row = touch(day)
        if (!row) {
            continue
        }
        row.signals += 1
        if (isAlertSignal(signal)) {
            row.alerts += 1
        }
        if (signal?.a?.verifiedAt) {
            row.verified += 1
        }
        if (!useCases) {
            row.cases += num(signal?.a?.cases)
            row.deaths += num(signal?.a?.deaths)
        }
    }
    if (useCases) {
        for (const item of cases) {
            const day = caseDay(item)
            if (!inRange(day, from, to)) {
                continue
            }
            noteDay(day)
            const row = touch(day)
            if (!row) {
                continue
            }
            row.cases += 1
            if (item?.outcome === 'DIED') {
                row.deaths += 1
            }
        }
    }
    const observed = [...map.keys()].sort()
    const spanFrom = from || minDay
    const spanTo = to || maxDay
    const keys =
        spanFrom && spanTo ? weekKeysBetween(spanFrom, spanTo) : observed
    const filled = (keys.length ? keys : observed).map(
        (key) => map.get(key) || emptyWeek(key)
    )
    return filled.map((row) => ({
        ...row,
        cfr: cfrOf(row.deaths, row.cases, minCases()),
        verifiedPct:
            row.signals > 0
                ? Math.round((1000 * row.verified) / row.signals) / 10
                : null,
    }))
}

export function periodTotals(series) {
    return (series || []).reduce(
        (acc, row) => {
            acc.cases += row.cases
            acc.deaths += row.deaths
            acc.signals += row.signals
            return acc
        },
        { cases: 0, deaths: 0, signals: 0 }
    )
}

export function changeSentence(metric, current, baseline, baselineName) {
    const now = num(current)
    const then = num(baseline)
    if (then === 0 && now === 0) {
        return `${metric} were unchanged at 0 compared with ${baselineName}.`
    }
    if (then === 0) {
        return `${metric} rose from 0 to ${now} compared with ${baselineName}.`
    }
    const pct = Math.round(((now - then) / then) * 1000) / 10
    if (pct === 0) {
        return `${metric} were unchanged at ${now} compared with ${baselineName}.`
    }
    const verb = pct > 0 ? 'rose' : 'fell'
    return `${metric} ${verb} ${Math.abs(pct)}% compared with ${baselineName} (${then} to ${now}).`
}

/** Last 12 ISO epidemiological weeks, from the Monday of the first week through today. */
export function defaultTrendRange(today) {
    const raw = String(today || '').slice(0, 10)
    if (!isoEpiWeek(raw)) {
        return { from: '', to: '' }
    }
    const date = parseUtc(raw)
    const dow = date.getUTCDay() || 7
    const monday = addDays(raw, 1 - dow)
    return { from: addDays(monday, -77), to: raw }
}

function addCount(map, key, field, amount) {
    if (!map.has(key)) {
        map.set(key, { key, signals: 0, cases: 0, deaths: 0 })
    }
    map.get(key)[field] += amount
}

export function hazardBreakdown({
    signals = [],
    cases = [],
    useCases = false,
} = {}) {
    const map = new Map()
    let missingHazardSignals = 0
    let missingHazardCases = 0
    for (const signal of signals) {
        const hazard = signal?.a?.hazard || ''
        if (!hazard) {
            missingHazardSignals += 1
        }
        const key = hazard || '__missing_hazard__'
        addCount(map, key, 'signals', 1)
        if (!useCases) {
            addCount(map, key, 'cases', num(signal?.a?.cases))
            addCount(map, key, 'deaths', num(signal?.a?.deaths))
        }
    }
    if (useCases) {
        for (const row of cases) {
            const hazard = row?.hazard || ''
            if (!hazard) {
                missingHazardCases += 1
            }
            const key = hazard || '__missing_hazard__'
            addCount(map, key, 'cases', 1)
            if (row?.outcome === 'DIED') {
                addCount(map, key, 'deaths', 1)
            }
        }
    }
    return {
        rows: [...map.values()].sort((a, b) => b.cases - a.cases || b.signals - a.signals),
        missingHazardSignals,
        missingHazardCases,
    }
}

function methodOf(signal) {
    if (signal?.a?.method) {
        return signal.a.method
    }
    if (signal?.a?.origin === 'IBS') {
        return 'IBS'
    }
    return ''
}

export function methodSplit({
    signals = [],
    cases = [],
    useCases = false,
    signalsById = new Map(),
} = {}) {
    const map = new Map()
    let missingMethod = 0
    let missingLinkedSignal = 0
    for (const signal of signals) {
        const method = methodOf(signal)
        if (!method) {
            missingMethod += 1
        }
        const key = method || '__missing_method__'
        addCount(map, key, 'signals', 1)
        if (!useCases) {
            addCount(map, key, 'cases', num(signal?.a?.cases))
            addCount(map, key, 'deaths', num(signal?.a?.deaths))
        }
    }
    if (useCases) {
        for (const row of cases) {
            const linked = signalsById.get(row?.signalId)
            if (!linked) {
                missingLinkedSignal += 1
                addCount(map, '__missing_link__', 'cases', 1)
                if (row?.outcome === 'DIED') {
                    addCount(map, '__missing_link__', 'deaths', 1)
                }
                continue
            }
            const method = methodOf(linked)
            const key = method || '__missing_method__'
            addCount(map, key, 'cases', 1)
            if (row?.outcome === 'DIED') {
                addCount(map, key, 'deaths', 1)
            }
        }
    }
    return {
        rows: [...map.values()],
        missingMethod,
        missingLinkedSignal,
    }
}

export function alertOutcome(signals = []) {
    const risk = new Map()
    let verified = 0
    let unverified = 0
    let discarded = 0
    let duplicate = 0
    let missingRisk = 0
    for (const signal of signals) {
        if (signal?.a?.verifiedAt) {
            verified += 1
        } else {
            unverified += 1
        }
        const stage = signal?.a?.stage || ''
        if (stage === 'DISCARDED') {
            discarded += 1
        }
        if (stage === 'DUPLICATE') {
            duplicate += 1
        }
        const level = signal?.a?.risk || ''
        if (!level) {
            missingRisk += 1
        } else {
            risk.set(level, (risk.get(level) || 0) + 1)
        }
    }
    return {
        verified,
        unverified,
        discarded,
        duplicate,
        missingRisk,
        missingStage: signals.filter((s) => !s?.a?.stage).length,
        risk: [...risk.entries()].map(([key, count]) => ({ key, count })),
    }
}

export function deathsByPlaceFrom({
    signals = [],
    cases = [],
    useCases = false,
    level = 2,
} = {}) {
    const values = new Map()
    if (useCases) {
        for (const row of cases) {
            if (row?.outcome !== 'DIED') {
                continue
            }
            const id = placeKey(row.orgUnit, level)
            values.set(id, (values.get(id) || 0) + 1)
        }
        return values
    }
    for (const signal of signals) {
        const id = placeKey(signal.orgUnit, level)
        values.set(id, (values.get(id) || 0) + num(signal?.a?.deaths))
    }
    return values
}

export function reconcileSurveillanceCounts({
    figures,
    series,
    placeCases,
    placeDeaths,
} = {}) {
    const weekly = weeklyTotal(series)
    const sum = (map) =>
        [...(map || new Map()).values()].reduce((n, v) => n + Number(v || 0), 0)
    const placeCaseTotal = sum(placeCases)
    const placeDeathTotal = sum(placeDeaths)
    return {
        headerCases: figures?.cases || 0,
        headerDeaths: figures?.deaths || 0,
        weeklyCases: weekly.cases,
        weeklyDeaths: weekly.deaths,
        placeCases: placeCaseTotal,
        placeDeaths: placeDeathTotal,
        casesMatch:
            (figures?.cases || 0) === weekly.cases &&
            weekly.cases === placeCaseTotal,
        deathsMatch:
            (figures?.deaths || 0) === weekly.deaths &&
            weekly.deaths === placeDeathTotal,
    }
}

export function surveillanceLines({
    hazardLabel,
    placeLabel,
    period,
    figures,
    previous,
    previousPeriod: prevBounds,
    series,
    rule,
    leading,
    hazards,
    excludedSignals = 0,
    excludedCases = 0,
    includeTest = false,
    populationMissing = false,
    personMissing = true,
    caseSource = 'signals',
} = {}) {
    const hazard = hazardLabel || 'All hazards'
    const place = placeLabel || 'all places'
    const lines = []
    lines.push(
        `Period: ${hazard} in ${place}, ${period?.from || '—'} to ${period?.to || '—'}.`
    )
    lines.push(
        `Counts: ${figures.cases} cases, ${figures.deaths} deaths, ${figures.signals} signals, ${figures.events} events, ${figures.alerts} alerts` +
            (figures.verifiedPct == null
                ? '.'
                : `, ${figures.verifiedPct}% verified.`)
    )
    lines.push(
        figures.cfr == null
            ? 'Case fatality: not calculated, because the case count is 0.'
            : `Case fatality: ${figures.cfr}% (${figures.deaths} deaths / ${figures.cases} cases).`
    )
    lines.push(
        leading?.cases
            ? `Place: the highest case count is ${leading.label} (${leading.cases} cases).`
            : 'Place: no cases are recorded for this period.'
    )
    const hazardBits = (hazards?.rows || [])
        .filter((row) => row.key !== '__missing_hazard__')
        .slice(0, 6)
        .map((row) => `${row.key} ${row.cases} cases`)
    lines.push(
        hazardBits.length
            ? `Hazard: ${hazardBits.join('; ')}.`
            : 'Hazard: no hazard is recorded on these records.'
    )
    if (hazards?.missingHazardSignals) {
        lines.push(
            `Hazard field missing on ${hazards.missingHazardSignals} signal${hazards.missingHazardSignals === 1 ? '' : 's'}.`
        )
    }
    const threshold = absoluteThreshold(rule)
    const crossed = crossedWeeks(series, threshold)
    if (!rule) {
        lines.push('Threshold: no threshold rule exists for this hazard.')
    } else if (threshold == null) {
        lines.push(
            `Threshold: a rule exists (${rule.name || rule.id || 'unnamed'}), but it is not an absolute case count.`
        )
    } else if (crossed.length) {
        lines.push(
            `Threshold: ${threshold} cases was crossed in ${crossed.join(', ')}.`
        )
    } else {
        lines.push(
            `Threshold: ${threshold} cases was not crossed in the selected weeks.`
        )
    }
    const prevFrom = prevBounds?.from || '—'
    const prevTo = prevBounds?.to || '—'
    lines.push(
        `Comparison: ${changeSentence('Cases', figures.cases, previous?.cases, `the previous period ${prevFrom} to ${prevTo}`)} ${changeSentence('Deaths', figures.deaths, previous?.deaths, `the previous period ${prevFrom} to ${prevTo}`)}`
    )
    const limits = []
    limits.push(
        caseSource === 'cases'
            ? 'Cases and deaths are counted from the Cases registry.'
            : 'The Cases registry returned no rows, so cases and deaths are the counts recorded on signals.'
    )
    if (!includeTest) {
        limits.push(
            `${excludedSignals} signals and ${excludedCases} cases marked dummy or not real were excluded.`
        )
    } else {
        limits.push('Test records marked dummy or not real are included.')
    }
    if (populationMissing) {
        limits.push('Population is unavailable, so place figures are counts.')
    }
    if (personMissing) {
        limits.push('The Cases program has no sex or age field.')
    }
    lines.push(`Data limits: ${limits.join(' ')}`)
    return lines
}

export function selectedPeriod(signals, cases, from, to) {
    if (from && to) {
        return { from, to }
    }
    const days = [
        ...(signals || []).map(signalDay),
        ...(cases || []).map(caseDay),
    ]
        .filter(Boolean)
        .sort()
    if (!days.length) {
        return { from: from || '', to: to || '' }
    }
    return {
        from: from || days[0],
        to: to || days[days.length - 1],
    }
}

export function previousPeriod(from, to) {
    if (!from || !to || from > to) {
        return { from: '', to: '' }
    }
    const start = parseUtc(from)
    const end = parseUtc(to)
    const days = Math.round((end - start) / 86400000) + 1
    const prevTo = addDays(from, -1)
    const prevFrom = addDays(prevTo, -(days - 1))
    return { from: prevFrom, to: prevTo }
}

export function samePeriodLastYear(from, to) {
    return { from: shiftYear(from, -1), to: shiftYear(to, -1) }
}

export function comparisonSentences(current, previous, lastYear) {
    return [
        changeSentence('Cases', current.cases, previous.cases, 'the previous period'),
        changeSentence(
            'Deaths',
            current.deaths,
            previous.deaths,
            'the previous period'
        ),
        changeSentence(
            'Signals',
            current.signals,
            previous.signals,
            'the previous period'
        ),
        changeSentence(
            'Cases',
            current.cases,
            lastYear.cases,
            'the same period last year'
        ),
        changeSentence(
            'Deaths',
            current.deaths,
            lastYear.deaths,
            'the same period last year'
        ),
        changeSentence(
            'Signals',
            current.signals,
            lastYear.signals,
            'the same period last year'
        ),
    ]
}

export function thresholdForHazard(rules, hazard) {
    const enabled = (rules || []).filter((r) => r && r.enabled !== false)
    if (hazard) {
        return enabled.find((r) => r.hazard === hazard) || null
    }
    return enabled.length === 1 ? enabled[0] : null
}

export function absoluteThreshold(rule) {
    if (!rule) {
        return null
    }
    if (rule.type && rule.type !== 'ABSOLUTE') {
        return null
    }
    const value = Number(rule.value)
    return Number.isFinite(value) ? value : null
}

function caseSex(row) {
    return String(row?.sex || row?.gender || row?.a?.sex || row?.a?.gender || '')
        .trim()
        .toUpperCase()
}

function caseAgeYears(row) {
    const raw = row?.ageYears ?? row?.age ?? row?.a?.ageYears ?? row?.a?.age
    if (raw === '' || raw == null) {
        return null
    }
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
}

export function personBreakdown(cases) {
    const rows = cases || []
    let male = 0
    let female = 0
    let sexKnown = 0
    let under5 = 0
    let fivePlus = 0
    let ageKnown = 0
    for (const row of rows) {
        const sex = caseSex(row)
        if (sex === 'MALE' || sex === 'M' || sex === 'FEMALE' || sex === 'F') {
            sexKnown += 1
            if (sex === 'MALE' || sex === 'M') {
                male += 1
            } else {
                female += 1
            }
        }
        const age = caseAgeYears(row)
        const group = String(row?.ageGroup || row?.a?.ageGroup || '').toUpperCase()
        if (age != null) {
            ageKnown += 1
            if (age < 5) {
                under5 += 1
            } else {
                fivePlus += 1
            }
        } else if (group === 'UNDER_5' || group === 'UNDER5' || group === '<5') {
            ageKnown += 1
            under5 += 1
        } else if (group === 'FIVE_PLUS' || group === '5_PLUS' || group === '5+') {
            ageKnown += 1
            fivePlus += 1
        }
    }
    const missing = []
    if (!rows.length || sexKnown === 0) {
        missing.push('sex')
    }
    if (!rows.length || ageKnown === 0) {
        missing.push('age')
    }
    return {
        male,
        female,
        under5,
        fivePlus,
        sexKnown,
        ageKnown,
        missing,
        caseCount: rows.length,
    }
}

export function populationForPlace(placeId, popByOu, orgUnits) {
    if (!placeId) {
        return 0
    }
    const direct = Number(popByOu?.get?.(placeId) || 0)
    if (direct > 0) {
        return direct
    }
    let sum = 0
    const units = orgUnits || []
    for (const ou of units) {
        const id = ou?.id || ou
        if (placeOf(id) !== placeId && id !== placeId) {
            continue
        }
        const pop = Number(popByOu?.get?.(id) || 0)
        if (pop > 0) {
            sum += pop
        }
    }
    return sum
}

export function placeRates(caseCounts, popByOu, orgUnits) {
    const places = [...(caseCounts || new Map()).keys()]
    let anyPop = false
    const rows = places.map((id) => {
        const cases = Number(caseCounts.get(id) || 0)
        const population = populationForPlace(id, popByOu, orgUnits)
        if (population > 0) {
            anyPop = true
        }
        return { id, cases, population }
    })
    if (!anyPop) {
        return {
            mode: 'counts',
            per: null,
            values: new Map(rows.map((r) => [r.id, r.cases])),
            missingPopulation: rows.map((r) => r.id),
        }
    }
    const values = new Map()
    const missingPopulation = []
    for (const row of rows) {
        if (row.population > 0) {
            values.set(
                row.id,
                Math.round((1000 * row.cases * 10000) / row.population) / 1000
            )
        } else {
            missingPopulation.push(row.id)
        }
    }
    return { mode: 'rate', per: 10000, values, missingPopulation }
}

export function casesByPlaceFrom({
    signals = [],
    cases = [],
    useCases = false,
    level = 2,
} = {}) {
    const values = new Map()
    if (useCases) {
        for (const row of cases) {
            const id = placeKey(row.orgUnit, level)
            values.set(id, (values.get(id) || 0) + 1)
        }
        return values
    }
    for (const signal of signals) {
        const id = placeKey(signal.orgUnit, level)
        values.set(id, (values.get(id) || 0) + num(signal?.a?.cases))
    }
    return values
}

function trendWord(series) {
    const weeks = (series || []).filter((w) => w.cases > 0 || w.signals > 0)
    if (weeks.length < 4) {
        return {
            word: 'not enough weeks',
            detail: 'Fewer than four epidemiological weeks have data, so a rise or fall is not judged.',
        }
    }
    const recent = weeks.slice(-2)
    const prior = weeks.slice(-4, -2)
    const avg = (rows) =>
        rows.reduce((s, r) => s + r.cases, 0) / Math.max(1, rows.length)
    const a = avg(prior)
    const b = avg(recent)
    let word = 'stable'
    if (a === 0 && b > 0) {
        word = 'rising'
    } else if (b > a * 1.1) {
        word = 'rising'
    } else if (b < a * 0.9) {
        word = 'falling'
    }
    return {
        word,
        detail: `Mean cases were ${Math.round(a * 10) / 10} in ${prior
            .map((w) => w.key)
            .join(' and ')} and ${Math.round(b * 10) / 10} in ${recent
            .map((w) => w.key)
            .join(' and ')}.`,
    }
}

export function interpretTrend({
    hazardLabel,
    placeLabel,
    series,
    rule,
} = {}) {
    const hazard = hazardLabel || 'All hazards'
    const place = placeLabel || 'all places'
    const trend = trendWord(series)
    const threshold = absoluteThreshold(rule)
    const crossed = []
    if (threshold != null) {
        for (const row of series || []) {
            if (row.cases >= threshold && row.cases > 0) {
                crossed.push(row.key)
            }
        }
    }
    const parts = []
    if (trend.word === 'not enough weeks') {
        parts.push(`${hazard} in ${place}: ${trend.detail}`)
    } else {
        parts.push(`${hazard} in ${place} is ${trend.word}. ${trend.detail}`)
    }
    if (!rule) {
        parts.push('No threshold rule exists for this hazard.')
    } else if (threshold == null) {
        parts.push(
            `A threshold rule exists (${rule.name || rule.id || 'unnamed'}), but it is not an absolute case count, so no threshold line is drawn.`
        )
    } else if (crossed.length) {
        parts.push(
            `The alert threshold of ${threshold} cases was crossed in ${crossed.join(', ')}.`
        )
    } else {
        parts.push(
            `The alert threshold of ${threshold} cases was not crossed in the selected weeks.`
        )
    }
    return parts.join(' ')
}
