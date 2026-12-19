import { cfg, hazardGroupOf } from './config.js'
import { cfrOf, isReceived, metricValue, reportedTotal, verifiedCaseTotals } from './figures.js'
import {
    compute717,
    dayOf,
    daysBetween,
    isEvent,
    kpis,
    loadStageEvents,
    median,
} from './s717.js'
import { hoursBetween, isOpen, isOverdue, ouAncestor, S } from './store.js'

/** Load all stage payloads the dashboard tabs need. */
export async function loadPerfData({ force, includeLogs = true, includeRisks = true } = {}) {
    const [rec, bes, cas, risks, logs] = await Promise.all([
        loadStageEvents('s717', { force }),
        loadStageEvents('bottleneck', { force }),
        loadStageEvents('corrective', { force }),
        includeRisks ? loadStageEvents('risk', { force }) : Promise.resolve([]),
        includeLogs ? loadStageEvents('log', { force }) : Promise.resolve([]),
    ])
    return {
        recBySig: new Map(rec.map((e) => [e.trackedEntity, e.v])),
        bes,
        cas,
        risks,
        logs,
    }
}

/** Apply dashboard filters → signals, 7-1-7 rows, B/E and CA lists. */
export function scoped(data, f, signals = S.signals) {
    const sigs = (signals || []).filter((s) => {
        if (f.region && ouAncestor(s.orgUnit, 2) !== f.region) {
            return false
        }
        if (f.hazardGroup && s.a.hazardGroup !== f.hazardGroup) {
            return false
        }
        if (f.hazard && s.a.hazard !== f.hazard) {
            return false
        }
        if (f.method && s.a.method !== f.method) {
            return false
        }
        if (f.status === 'open' && !isOpen(s)) {
            return false
        }
        if (f.status === 'closed' && isOpen(s)) {
            return false
        }
        if (f.verification === 'verified' && !s.a.verifiedAt) {
            return false
        }
        if (f.verification === 'unverified' && s.a.verifiedAt) {
            return false
        }
        const d = dayOf(s.a.detectedAt || s.enrolledAt) || ''
        if (f.from && d < f.from) {
            return false
        }
        if (f.to && d > f.to) {
            return false
        }
        return true
    })
    const events = sigs.filter(
        (s) =>
            isEvent(s, data.recBySig) ||
            (f.verification === 'unverified' && s.a.historical !== 'true')
    )
    const rows = events.map((s) => ({
        sig: s,
        k: compute717(s, data.recBySig.get(s.id) || {}),
    }))
    const ids = new Set(sigs.map((s) => s.id))
    const bes = (data.bes || []).filter(
        (b) => ids.has(b.trackedEntity) && (!f.interval || b.v.beInterval === f.interval)
    )
    const cas = (data.cas || []).filter(
        (c) =>
            ids.has(c.trackedEntity) &&
            (!f.caStatus || c.v.caStatus === f.caStatus)
    )
    return { sigs, rows, bes, cas, ids, K: kpis(rows, bes, cas) }
}

export function groupPerf(rows, sigs, keyFn, cfrMinimum = (cfg() || {}).cfrMinCases) {
    const groups = new Map()
    for (const s of sigs) {
        const k = keyFn(s) || '—'
        if (!groups.has(k)) {
            groups.set(k, { key: k, sigs: [], rows: [] })
        }
        groups.get(k).sigs.push(s)
    }
    for (const r of rows) {
        const k = keyFn(r.sig) || '—'
        if (groups.has(k)) {
            groups.get(k).rows.push(r)
        }
    }
    return [...groups.values()]
        .map((g) => {
            const K = kpis(g.rows)
            const cases = reportedTotal(g.sigs, 'cases')
            const deaths = reportedTotal(g.sigs, 'deaths')
            const verified = verifiedCaseTotals(g.sigs)
            const cfr = cfrOf(verified.deaths, verified.cases, cfrMinimum)
            return {
                ...g,
                K,
                // R-18: "Received" excludes historical threshold periods and duplicates.
                n: g.sigs.filter(isReceived).length,
                events: g.rows.length,
                verified: g.sigs.filter((s) => s.a.verifiedAt).length,
                open: g.sigs.filter(isOpen).length,
                high: g.sigs.filter((s) =>
                    ['HIGH', 'VERY_HIGH'].includes(s.a.risk)
                ).length,
                cases,
                deaths,
                cfrCases: cfr === null ? null : verified.cases,
                cfrDeaths: cfr === null ? null : verified.deaths,
                // R-18: CFR from verified signals only, hidden below the minimum case count.
                cfr,
            }
        })
        .sort((a, b) => b.n - a.n)
}

export function countBy(list, keyFn) {
    const m = new Map()
    for (const item of list) {
        const key = keyFn(item) || '—'
        m.set(key, (m.get(key) || 0) + 1)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
}

export { hazardGroupOf, median, ouAncestor }

export function metricValues(groups, metric) {
    const m = new Map()
    for (const g of groups) {
        const v = metricValue(g, metric)
        if (v !== null && v !== undefined) {
            m.set(g.key, v)
        }
    }
    return m
}

/** Corrective actions with a due date before the supplied local day. */
export function overdueCorrectives(cas, now = new Date()) {
    const today = dayOf(now)
    return (cas || []).filter(
        (c) =>
            c.v.caStatus !== 'COMPLETED' &&
            c.v.caEnd &&
            daysBetween(c.v.caEnd, today) > 0
    )
}

/** User-level workflow stats for performance / reports. */
export function peopleStats(sc, logs = []) {
    const ids = sc.ids
    const filtered = (logs || [])
        .filter((l) => ids.has(l.trackedEntity))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    const bySig = new Map()
    for (const l of filtered) {
        if (!bySig.has(l.trackedEntity)) {
            bySig.set(l.trackedEntity, [])
        }
        bySig.get(l.trackedEntity).push(l)
    }
    const P = new Map()
    const get = (u) => {
        if (!P.has(u)) {
            P.set(u, {
                user: u,
                created: 0,
                triage: [],
                verify: [],
                risk: [],
                actions: 0,
                notes: 0,
                closed: 0,
                owned: 0,
                ownedOpen: 0,
                ownedOverdue: 0,
            })
        }
        return P.get(u)
    }
    for (const [, list] of bySig) {
        let prev = null
        for (const l of list) {
            const u =
                l.v.logUser || (l.createdBy || {}).username || '—'
            const p = get(u)
            const a = l.v.logAction || ''
            const dt = prev ? hoursBetween(prev.createdAt, l.createdAt) : null
            if (a === 'CREATED') {
                p.created++
            } else if (a.startsWith('TRIAGE')) {
                p.triage.push(dt)
            } else if (a.startsWith('VERIF')) {
                p.verify.push(dt)
            } else if (
                a.startsWith('RISK_') ||
                a === 'QIRA_PRE_VERIFICATION'
            ) {
                p.risk.push(dt)
            } else if (a.startsWith('ACTION_') || a.startsWith('ERA_')) {
                p.actions++
            } else if (a === 'CLOSE' || a === 'ADMIN_CLOSE') {
                p.closed++
            }
            if (l.v.logTo && l.v.logFrom !== l.v.logTo) {
                prev = l
            } else if (!prev) {
                prev = l
            }
        }
    }
    for (const s of sc.sigs) {
        if (s.a.owner) {
            const p = get(s.a.owner)
            p.owned++
            if (isOpen(s)) {
                p.ownedOpen++
            }
            if (isOverdue(s)) {
                p.ownedOverdue++
            }
        }
    }
    return [...P.values()]
        .filter((p) => p.user !== '—')
        .map((p) => ({
            ...p,
            triageN: p.triage.length,
            verifyN: p.verify.length,
            riskN: p.risk.length,
            mTriage: median(
                p.triage.filter((x) => x !== null && x >= 0)
            ),
            mVerify: median(
                p.verify.filter((x) => x !== null && x >= 0)
            ),
            mRisk: median(p.risk.filter((x) => x !== null && x >= 0)),
        }))
        .sort(
            (a, b) =>
                b.triageN +
                b.verifyN +
                b.riskN +
                b.created -
                (a.triageN + a.verifyN + a.riskN + a.created)
        )
}
