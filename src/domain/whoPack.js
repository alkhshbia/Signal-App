/**
 * Cox’s Bazar-style weekly pack figures. Pure helpers for tests and Reports.
 */
import { weekStartOf } from './reportingSites.js'
import { ouAncestor } from './store.js'

export function isoWeekLabel(ymd) {
    const d = new Date(`${String(ymd).slice(0, 10)}T12:00:00`)
    const target = new Date(d.valueOf())
    const dayNr = (d.getDay() + 6) % 7
    target.setDate(target.getDate() - dayNr + 3)
    const firstThursday = new Date(target.getFullYear(), 0, 4)
    const week =
        1 +
        Math.round(
            ((target - firstThursday) / 86400000 -
                3 +
                ((firstThursday.getDay() + 6) % 7)) /
                7
        )
    return { year: target.getFullYear(), week }
}

export function inWeek(sig, weekStart) {
    const day = String(
        sig?.a?.detectedAt || sig?.enrolledAt || sig?.a?.onset || ''
    ).slice(0, 10)
    if (!day) {
        return false
    }
    return weekStartOf(day) === weekStart
}

export function yearOf(ymd) {
    return String(ymd || '').slice(0, 4)
}

export function isAlert(sig) {
    return (
        sig?.a?.decision === 'EARLY_ACTION' ||
        sig?.a?.stage === 'EARLY_ACTION' ||
        !!sig?.a?.responseStartAt
    )
}

export function alertPerformance(sigs, weekStart) {
    const week = (sigs || []).filter((s) => inWeek(s, weekStart))
    const raised = week.filter(isAlert)
    const verified = raised.filter((s) => s.a?.verifiedAt)
    const discarded = week.filter((s) =>
        ['DISCARDED', 'DUPLICATE'].includes(s.a?.stage)
    )
    const inRa = week.filter((s) => s.a?.stage === 'RISK_ASSESSMENT')
    const raDone = week.filter((s) => s.a?.assessedAt)
    const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)
    const risk = { LOW: 0, MODERATE: 0, HIGH: 0, VERY_HIGH: 0 }
    for (const s of week) {
        if (risk[s.a?.risk] != null) {
            risk[s.a.risk] += 1
        }
    }
    return {
        raised: raised.length,
        verifiedPct: pct(verified.length, raised.length),
        autoDiscardedPct: pct(discarded.length, week.length),
        inRiskAssessmentPct: pct(inRa.length, week.length),
        riskCompletedPct: pct(raDone.length, week.length),
        risk,
        weekSignals: week.length,
    }
}

export function sourceCounts(sigs, weekStart) {
    const week = (sigs || []).filter((s) => inWeek(s, weekStart))
    return {
        indicator: week.filter((s) => s.a?.method === 'IBS').length,
        mortality: week.filter(
            (s) =>
                s.a?.hazard === 'BIO_UNEXPLAINED_DEATHS' ||
                Number(s.a?.deaths) > 0
        ).length,
        eventBased: week.filter(
            (s) => s.a?.method === 'EBS' || s.a?.method === 'CONNECTOR'
        ).length,
    }
}

export function alertsByPlace(sigs, weekStart, level = 2) {
    const map = new Map()
    for (const s of sigs || []) {
        if (!isAlert(s) || !inWeek(s, weekStart)) {
            continue
        }
        const ou = ouAncestor(s.orgUnit, level) || s.orgUnit
        if (!map.has(ou)) {
            map.set(ou, { ou, alerts: 0, verified: 0 })
        }
        const row = map.get(ou)
        row.alerts += 1
        if (s.a?.verifiedAt) {
            row.verified += 1
        }
    }
    return [...map.values()].map((r) => ({
        ...r,
        verifiedPct: r.alerts
            ? Math.round((1000 * r.verified) / r.alerts) / 10
            : null,
    }))
}

export function alertsByDisease(sigs, weekStart) {
    const by = new Map()
    let ebs = 0
    for (const s of sigs || []) {
        if (!isAlert(s) || !inWeek(s, weekStart)) {
            continue
        }
        if (s.a?.method === 'EBS' || s.a?.method === 'CONNECTOR') {
            ebs += 1
        }
        const h = s.a?.hazard || 'UNK_UNKNOWN'
        by.set(h, (by.get(h) || 0) + 1)
    }
    return {
        diseases: [...by.entries()]
            .map(([hazard, n]) => ({ hazard, n }))
            .sort((a, b) => b.n - a.n),
        eventBasedTotal: ebs,
    }
}

export function partnerPerformance(partners, sitesState, weekStart) {
    const sites = (sitesState?.sites || []).filter((s) => s.active !== false)
    const weeks = (sitesState?.weeks || []).filter((w) => w.weekStart === weekStart)
    const bySite = new Map(weeks.map((w) => [w.siteId, w]))
    const rows = (partners || []).map((p) => {
        const mine = sites.filter((s) => s.partnerId === p.id)
        let reported = 0
        let zero = 0
        let missing = 0
        let onTime = 0
        for (const site of mine) {
            const row = bySite.get(site.id)
            const st = row?.status || 'MISSING'
            if (st === 'REPORTED') {
                reported += 1
            } else if (st === 'ZERO') {
                zero += 1
            } else {
                missing += 1
            }
            if (row && st !== 'MISSING' && row.onTime !== false) {
                onTime += 1
            }
        }
        const enrolled = mine.length
        const submitted = reported + zero
        const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : enrolled ? 0 : null)
        return {
            partnerId: p.id,
            name: p.name,
            facilities: enrolled,
            reported,
            zero,
            missing,
            completenessPct: pct(submitted, enrolled),
            timelinessPct: pct(onTime, enrolled),
        }
    })
    const unassigned = sites.filter((s) => !s.partnerId)
    if (unassigned.length || !(partners || []).length) {
        let reported = 0
        let zero = 0
        let missing = 0
        for (const site of unassigned) {
            const st = bySite.get(site.id)?.status || 'MISSING'
            if (st === 'REPORTED') {
                reported += 1
            } else if (st === 'ZERO') {
                zero += 1
            } else {
                missing += 1
            }
        }
        rows.push({
            partnerId: '',
            name: 'Unassigned',
            facilities: unassigned.length,
            reported,
            zero,
            missing,
            completenessPct: unassigned.length
                ? Math.round((1000 * (reported + zero)) / unassigned.length) / 10
                : null,
            timelinessPct: null,
        })
    }
    return rows
}

export function completenessByPlace(sitesState, weekStart, level = 2) {
    const sites = (sitesState?.sites || []).filter((s) => s.active !== false)
    const weeks = (sitesState?.weeks || []).filter((w) => w.weekStart === weekStart)
    const bySite = new Map(weeks.map((w) => [w.siteId, w]))
    const map = new Map()
    for (const site of sites) {
        const ou = ouAncestor(site.orgUnitId || site.id, level) || site.orgUnitId || site.id
        if (!map.has(ou)) {
            map.set(ou, { ou, facilities: 0, submitted: 0, onTime: 0 })
        }
        const row = map.get(ou)
        row.facilities += 1
        const w = bySite.get(site.id)
        const st = w?.status || 'MISSING'
        if (st === 'REPORTED' || st === 'ZERO') {
            row.submitted += 1
            if (w.onTime !== false) {
                row.onTime += 1
            }
        }
    }
    return [...map.values()].map((r) => ({
        ...r,
        completenessPct: r.facilities
            ? Math.round((1000 * r.submitted) / r.facilities) / 10
            : null,
        timelinessPct: r.facilities
            ? Math.round((1000 * r.onTime) / r.facilities) / 10
            : null,
    }))
}

export function ytdSiteRates(sitesState, weekStart) {
    const year = yearOf(weekStart)
    const weeks = [
        ...new Set(
            (sitesState?.weeks || [])
                .map((w) => w.weekStart)
                .filter((w) => yearOf(w) === year && w <= weekStart)
        ),
    ]
    if (!weeks.includes(weekStart)) {
        weeks.push(weekStart)
    }
    let submitted = 0
    let due = 0
    let onTime = 0
    const sites = (sitesState?.sites || []).filter((s) => s.active !== false)
    for (const ws of weeks) {
        const rows = (sitesState?.weeks || []).filter((w) => w.weekStart === ws)
        const by = new Map(rows.map((r) => [r.siteId, r]))
        for (const site of sites) {
            due += 1
            const row = by.get(site.id)
            const st = row?.status || 'MISSING'
            if (st === 'REPORTED' || st === 'ZERO') {
                submitted += 1
                if (row.onTime !== false) {
                    onTime += 1
                }
            }
        }
    }
    const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null)
    return {
        weeks: weeks.length,
        completenessPct: pct(submitted, due),
        timelinessPct: pct(onTime, due),
    }
}

export function proportionalMorbidity(sigs, weekStart) {
    const week = (sigs || []).filter((s) => inWeek(s, weekStart))
    const total = week.reduce((a, s) => a + (Number(s.a?.cases) || 0), 0) || week.length
    const by = new Map()
    for (const s of week) {
        const h = s.a?.hazard || 'UNK_UNKNOWN'
        const n = Number(s.a?.cases) || 1
        by.set(h, (by.get(h) || 0) + n)
    }
    return [...by.entries()]
        .map(([hazard, n]) => ({
            hazard,
            n,
            pct: total ? Math.round((1000 * n) / total) / 10 : 0,
        }))
        .sort((a, b) => b.n - a.n)
}

export function diseaseSexAge(sigs, hazard) {
    let male = 0
    let female = 0
    let under5 = 0
    let fivePlus = 0
    for (const s of sigs || []) {
        if (s.a?.hazard !== hazard) {
            continue
        }
        const v = s.demo || {}
        male += Number(v.male || s.a?.casesMale || 0)
        female += Number(v.female || s.a?.casesFemale || 0)
        const u = Number(v.under5 || s.a?.casesUnder5 || 0)
        under5 += u
        const cases = Number(s.a?.cases) || 0
        fivePlus += Math.max(0, cases - u)
    }
    return { male, female, under5, fivePlus }
}

export function dailyCaseTable(cases, { level = 2, asOf } = {}) {
    const map = new Map()
    let latest = asOf || ''
    for (const c of cases || []) {
        const ou = ouAncestor(c.orgUnit, level) || c.orgUnit
        if (!map.has(ou)) {
            map.set(ou, {
                ou,
                suspected: 0,
                probable: 0,
                confirmed: 0,
                deathsSuspected: 0,
                deathsProbable: 0,
                deathsConfirmed: 0,
                recovered: 0,
            })
        }
        const row = map.get(ou)
        const cls = c.status || 'SUSPECTED'
        const died = c.outcome === 'DIED'
        if (cls === 'CONFIRMED') {
            row.confirmed += 1
            if (died) {
                row.deathsConfirmed += 1
            }
        } else if (cls === 'PROBABLE') {
            row.probable += 1
            if (died) {
                row.deathsProbable += 1
            }
        } else {
            row.suspected += 1
            if (died) {
                row.deathsSuspected += 1
            }
        }
        if (c.outcome === 'RECOVERED') {
            row.recovered += 1
        }
        const stamp = String(c.enrolledAt || c.onset || '').slice(0, 10)
        if (stamp && stamp > latest) {
            latest = stamp
        }
    }
    const rows = [...map.values()].map((r) => ({
        ...r,
        cfrConfirmed: r.confirmed
            ? Math.round((1000 * r.deathsConfirmed) / r.confirmed) / 10
            : null,
    }))
    return { asOf: latest || asOf || '', rows }
}

export function ebsDuplicateHints(signals) {
    const raw = (signals || []).filter((s) =>
        ['RAW', 'TRIAGE'].includes(s.a?.stage || 'RAW')
    )
    const hints = []
    for (let i = 0; i < raw.length; i++) {
        for (let j = i + 1; j < raw.length; j++) {
            const a = raw[i]
            const b = raw[j]
            if (
                a.a?.hazard &&
                a.a.hazard === b.a?.hazard &&
                a.orgUnit === b.orgUnit
            ) {
                hints.push({ a: a.id, b: b.id, hazard: a.a.hazard, orgUnit: a.orgUnit })
            }
        }
    }
    return hints
}
