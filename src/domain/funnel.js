/**
 * WHO Signal → Event → Alert → Response closed conversion funnel.
 */
import { isReceived } from './figures.js'
import { hasAlertDecision } from './lifecycle.js'

const CLOSED = new Set(['CLOSED', 'DISCARDED', 'DUPLICATE'])

/**
 * @param {object[]} sigs
 * @returns {{
 *   signals: number,
 *   events: number,
 *   alerts: number,
 *   responseClosed: number,
 *   rates: { signalToEvent: number|null, eventToAlert: number|null, alertToClosed: number|null }
 * }}
 */
export function computeConversionFunnel(sigs = []) {
    const all = sigs || []
    // R-18: "Received" excludes historical threshold periods and duplicates.
    const list = all.filter(isReceived)
    const signals = list.length
    let events = 0
    let alerts = 0
    let responseClosed = 0

    for (const s of list) {
        const a = s?.a || {}
        const st = a.stage || 'RAW'
        const isEvent =
            !!a.verifiedAt ||
            [
                'RISK_ASSESSMENT',
                'EARLY_ACTION',
                'MONITORING',
                'CLOSED',
            ].includes(st)
        if (isEvent) {
            events += 1
        }
        if (hasAlertDecision(s)) {
            alerts += 1
            if (st === 'CLOSED' || a.responseDoneAt) {
                responseClosed += 1
            }
        }
    }

    const rate = (num, den) =>
        den ? Math.round((1000 * num) / den) / 10 : null

    return {
        signals,
        events,
        alerts,
        responseClosed,
        discarded: all.filter((s) =>
            ['DISCARDED', 'DUPLICATE'].includes(s?.a?.stage)
        ).length,
        monitoring: list.filter((s) => s?.a?.stage === 'MONITORING').length,
        open: list.filter((s) => !CLOSED.has(s?.a?.stage)).length,
        rates: {
            signalToEvent: rate(events, signals),
            eventToAlert: rate(alerts, events),
            alertToClosed: rate(responseClosed, alerts),
        },
    }
}

/**
 * Source usefulness: which intake sources yield verified events / alerts.
 */
export function computeSourceUsefulness(sigs = []) {
    const by = new Map()
    for (const s of sigs || []) {
        const src = s?.a?.source || 'OTHER'
        const row = by.get(src) || {
            source: src,
            signals: 0,
            events: 0,
            alerts: 0,
            discarded: 0,
        }
        row.signals += 1
        if (s.a?.verifiedAt) {
            row.events += 1
        }
        if (hasAlertDecision(s)) {
            row.alerts += 1
        }
        if (['DISCARDED', 'DUPLICATE'].includes(s.a?.stage)) {
            row.discarded += 1
        }
        by.set(src, row)
    }
    return [...by.values()]
        .map((r) => ({
            ...r,
            alertYield:
                r.signals > 0
                    ? Math.round((1000 * r.alerts) / r.signals) / 10
                    : null,
            verifyYield:
                r.signals > 0
                    ? Math.round((1000 * r.events) / r.signals) / 10
                    : null,
        }))
        .sort((a, b) => (b.alertYield || 0) - (a.alertYield || 0))
}

/**
 * Hazard × geography counts for heat-style tables (org unit level 2 by default).
 */
export function computeHazardGeoHeat(sigs = [], ouAncestorFn, level = 2) {
    const cells = new Map()
    for (const s of sigs || []) {
        const haz = s?.a?.hazard || 'UNK_UNKNOWN'
        const geo = ouAncestorFn ? ouAncestorFn(s.orgUnit, level) : s.orgUnit
        const key = `${haz}|${geo || '—'}`
        const row = cells.get(key) || {
            hazard: haz,
            geo: geo || '—',
            n: 0,
            alerts: 0,
        }
        row.n += 1
        if (hasAlertDecision(s)) {
            row.alerts += 1
        }
        cells.set(key, row)
    }
    return [...cells.values()].sort((a, b) => b.n - a.n)
}
