import i18n from '@dhis2/d2-i18n'
import { optLabel } from '../domain/options.js'
import {
    S,
    isOpen,
    isOverdue,
    ouAncestor,
    ouLabel,
    stageClock,
} from '../domain/store.js'
import { parseUtc } from '../domain/time.js'

export const PAGE_SIZE = 50

export const QUEUE_DEFS = [
    ['qAll', (s) => isOpen(s)],
    [
        'qTriage',
        (s) => ['RAW', 'TRIAGE'].includes(s.a.stage || 'RAW'),
    ],
    ['qVerification', (s) => s.a.stage === 'VERIFICATION'],
    ['qRisk', (s) => s.a.stage === 'RISK_ASSESSMENT'],
    ['qAction', (s) => s.a.stage === 'EARLY_ACTION'],
    ['qMonitoring', (s) => s.a.stage === 'MONITORING'],
    ['qOverdue', (s) => isOverdue(s)],
    [
        'qMine',
        (s) => isOpen(s) && s.a.owner === S.me?.username,
    ],
    ['qUnassigned', (s) => isOpen(s) && !s.a.owner],
    ['qDuplicates', (s) => s.possibleDup],
    [
        'qClosed',
        (s) =>
            ['CLOSED', 'DISCARDED', 'DUPLICATE'].includes(s.a.stage) &&
            parseUtc(s.a.stageEnteredAt) > Date.now() - 30 * 864e5,
    ],
    ['qEverything', () => true],
]

export const QUEUE_LABELS = {
    qAll: 'All open',
    qTriage: 'Awaiting triage',
    qVerification: 'Awaiting verification',
    qRisk: 'Awaiting risk assessment',
    qAction: 'Early action',
    qMonitoring: 'Monitoring',
    qOverdue: 'Overdue',
    qMine: 'Assigned to me',
    qUnassigned: 'Unassigned',
    qDuplicates: 'Possible duplicates',
    qClosed: 'Recently closed (30 days)',
    qEverything: 'All signals',
}

export function originOf(s) {
    if (s?.a?.origin) {
        return s.a.origin
    }
    if (s?.a?.ibsKey || s?.a?.method === 'IBS') {
        return 'IBS'
    }
    return 'MANUAL'
}

export const SORTS = {
    received: (s) => s.enrolledAt || '',
    key: (s) => s.a.key || '',
    hazard: (s) => optLabel('hazard', s.a.hazard),
    location: (s) => ouLabel(s.orgUnit),
    stage: (s) => s.a.stage || '',
    risk: (s) =>
        ['LOW', 'MODERATE', 'HIGH', 'VERY_HIGH'].indexOf(s.a.risk),
    owner: (s) => s.a.owner || '',
    sla: (s) => {
        const c = stageClock(s)
        return c.status === 'none' ? 1e9 : c.remainingH
    },
}

/**
 * Apply queue tab + free-text / facet filters.
 */
export function filterSignals(signals, { queue = 'qAll', f = {} } = {}) {
    const entry = QUEUE_DEFS.find(([k]) => k === queue) || QUEUE_DEFS[0]
    const qf = entry[1]
    const q = (f.q || '').toLowerCase()
    return signals.filter(
        (s) =>
            qf(s) &&
            (!q ||
                [s.a.key, s.a.title, ouLabel(s.orgUnit), s.a.owner]
                    .join(' ')
                    .toLowerCase()
                    .includes(q)) &&
            (!f.stage || (s.a.stage || 'RAW') === f.stage) &&
            (!f.hazardGroup || s.a.hazardGroup === f.hazardGroup) &&
            (!f.hazard || s.a.hazard === f.hazard) &&
            (!f.region || ouAncestor(s.orgUnit, 2) === f.region) &&
            (!f.sector ||
                s.a.leadSector === f.sector ||
                (s.a.sectors || '').split(',').includes(f.sector)) &&
            (!f.origin || originOf(s) === f.origin) &&
            (!f.risk || s.a.risk === f.risk) &&
            (!f.method || s.a.method === f.method) &&
            (!f.source || s.a.source === f.source) &&
            (!f.from || (s.enrolledAt || '') >= f.from) &&
            (!f.to || (s.enrolledAt || '').slice(0, 10) <= f.to)
    )
}

export function sortSignals(list, sort = 'received', dir = -1) {
    const sorter = SORTS[sort] || SORTS.received
    return [...list].sort((a, b) => {
        const x = sorter(a)
        const y = sorter(b)
        return (x > y ? 1 : x < y ? -1 : 0) * dir
    })
}

export function queueCounts(signals) {
    return Object.fromEntries(
        QUEUE_DEFS.map(([k, fn]) => [k, signals.filter(fn).length])
    )
}

/** The page's own stage scope. */
export const SCOPE_QUEUE = 'qScope'
/** Views that span every stage and are reachable from every list (L-04). */
export const CROSS_QUEUES = ['qOverdue', 'qMine', 'qUnassigned', 'qDuplicates', 'qClosed']

export function queueLabel(queue, scopeLabel) {
    if (queue === SCOPE_QUEUE) {
        return scopeLabel
    }
    return i18n.t(QUEUE_LABELS[queue] || queue)
}

/** Scope queue filters the page's records; cross-stage queues filter every loaded signal. */
export function filterQueue(all, scoped, { queue = SCOPE_QUEUE, f = {} } = {}) {
    if (queue === SCOPE_QUEUE) {
        return filterSignals(scoped, { queue: 'qEverything', f })
    }
    return filterSignals(all, { queue, f })
}

export function queueCountsFor(all, scoped) {
    const out = { [SCOPE_QUEUE]: scoped.length }
    for (const q of CROSS_QUEUES) {
        const fn = (QUEUE_DEFS.find(([k]) => k === q) || [])[1]
        out[q] = fn ? all.filter(fn).length : 0
    }
    return out
}
