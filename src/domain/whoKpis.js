/**
 * WHO EWAR Module 14 / Table 28 style performance KPIs.
 * Complements 7-1-7 (detect/notify/respond) with 48h/72h process targets.
 */
import { rowsToCsv } from 'dhis2-report'
import { computeInvestigationKpis } from './investigation.js'
import { hasAlertDecision } from './lifecycle.js'
import { dayOf } from './s717.js'
import { hoursBetween } from './store.js'
import { localDateInput } from './time.js'

function pct(met, n) {
    if (!n) {
        return { n: 0, met: 0, pct: null }
    }
    return { n, met, pct: Math.round((1000 * met) / n) / 10 }
}

function reportedAt(sig) {
    return sig?.enrolledAt || sig?.a?.detectedAt || sig?.a?.onset || null
}

function investigationStart(sig, invBySignal = {}) {
    const fromInv = invBySignal[sig?.id]?.startedAt
    if (fromInv) {
        return fromInv
    }
    if (sig?.a?.investigationStartedAt) {
        return sig.a.investigationStartedAt
    }
    const acts = (sig?.events || []).filter(
        (e) =>
            e.stage === 'action' &&
            (e.v?.actType === 'INVESTIGATION' || e.v?.actType === 'RRT')
    )
    if (!acts.length) {
        return null
    }
    return acts
        .map((e) => e.createdAt || e.occurredAt)
        .filter(Boolean)
        .sort()[0]
}

/**
 * Compute WHO process KPIs across a signal list.
 * @param {object[]} sigs
 * @param {{ bySignal?: object }} [invState] optional investigation store
 */
export function computeWhoKpis(sigs = [], invState = null) {
    const live = (sigs || []).filter((s) => s?.a?.historical !== 'true')
    const by = invState?.bySignal || {}

    let verN = 0
    let verMet = 0
    let raN = 0
    let raMet = 0
    let invN = 0
    let invMet = 0

    for (const s of live) {
        const a = s.a || {}
        if (a.verifiedAt) {
            verN += 1
            const h = hoursBetween(reportedAt(s), a.verifiedAt)
            if (h != null && h >= 0 && h <= 48) {
                verMet += 1
            }
        }
        if (a.verifiedAt && a.assessedAt) {
            raN += 1
            const h = hoursBetween(a.verifiedAt, a.assessedAt)
            if (h != null && h >= 0 && h <= 48) {
                raMet += 1
            }
        }
        if (a.verifiedAt) {
            const invAt = investigationStart(s, by)
            if (invAt) {
                invN += 1
                const h = hoursBetween(a.verifiedAt, invAt)
                if (h != null && h >= 0 && h <= 72) {
                    invMet += 1
                }
            }
        }
    }

    const invK = invState
        ? computeInvestigationKpis(live, invState)
        : { labConfirm72h: { n: 0, met: 0, pct: null } }

    return {
        verified48h: pct(verMet, verN),
        riskAssessed48h: pct(raMet, raN),
        investigation72h: pct(invMet, invN),
        labConfirm72h: invK.labConfirm72h,
    }
}

/**
 * Weekly epi summary counts for export (ISO week ending today by default).
 */
export function weeklyEpiSummary(sigs = [], asOfYmd = localDateInput(new Date())) {
    const end = new Date(`${asOfYmd}T23:59:59`)
    const start = new Date(end)
    start.setDate(start.getDate() - 6)
    start.setHours(0, 0, 0, 0)

    const inWeek = (iso) => {
        if (!iso) {
            return false
        }
        const t = new Date(iso).getTime()
        return t >= start.getTime() && t <= end.getTime()
    }

    let signals = 0
    let events = 0
    let alerts = 0
    let discarded = 0
    let actions = 0
    let closed = 0

    for (const s of sigs || []) {
        if (inWeek(s.enrolledAt || s.a?.detectedAt)) {
            signals += 1
        }
        if (inWeek(s.a?.verifiedAt)) {
            events += 1
        }
        if (hasAlertDecision(s) && inWeek(s.a?.assessedAt || s.a?.notifiedAt)) {
            alerts += 1
        }
        if (
            ['DISCARDED', 'DUPLICATE'].includes(s.a?.stage) &&
            inWeek(s.a?.closedAt || s.a?.stageEnteredAt)
        ) {
            discarded += 1
        }
        if (['CLOSED'].includes(s.a?.stage) && inWeek(s.a?.closedAt)) {
            closed += 1
        }
        for (const e of s.events || []) {
            if (e.stage === 'action' && inWeek(e.createdAt)) {
                actions += 1
            }
        }
    }

    return {
        weekStart: localDateInput(start),
        weekEnd: asOfYmd,
        signals,
        events,
        alerts,
        discarded,
        actions,
        closed,
    }
}

export function weeklyEpiCsv(summary) {
    const rows = [
        ['metric', 'value'],
        ['week_start', summary.weekStart],
        ['week_end', summary.weekEnd],
        ['signals_reported', summary.signals],
        ['events_verified', summary.events],
        ['alerts_issued', summary.alerts],
        ['discarded', summary.discarded],
        ['response_actions_logged', summary.actions],
        ['closed', summary.closed],
    ]
    return rowsToCsv(rows)
}

export { dayOf }
