/**
 * Alerts module — WHO Alert phase, not SLA or IBS.
 *
 * WHO (*Detect earlier to better protect*, 2015):
 *   Triage → Signal → Verification → Event → Risk assessment → Alert → Response
 * Alert = risk-assessed event requiring response (+ communication).
 * IBS thresholds and SLA overdue remain Signals / queue items.
 *
 * Product Alert steps: Alert Issued → Response → Complete → AAR.
 * Status overrides live in dataStore `alerts`.
 */
import { dsGet, dsSet } from './api.js'
import { isPublicHealthAlert, resolveLifecycle } from './lifecycle.js'
import { ouName } from './store.js'

export const ALERTS_KEY = 'alerts'

/** Lifecycle-aligned statuses for the Alerts queue. */
export const ALERT_STATUSES = [
    'ISSUED',
    'ACKNOWLEDGED',
    'ESCALATED',
    'RESPONSE',
    'COMPLETE',
    'AAR',
    'DISMISSED',
]

export const ALERT_PRIORITIES = ['HIGH', 'MEDIUM', 'LOW']

const DEFAULT_STATE = () => ({
    overrides: {},
    seq: 0,
    updatedAt: null,
})

/** Stable key for a derived alert (one per signal in Alert phase). */
export function alertKey(kind, signalId) {
    return `${kind}:${signalId}`
}

function defaultStatus(dates) {
    if (dates.aar) {
        return 'AAR'
    }
    if (dates.complete) {
        return 'COMPLETE'
    }
    if (dates.response) {
        return 'RESPONSE'
    }
    return 'ISSUED'
}

function defaultPriority(sig) {
    const risk = String(sig?.a?.risk || '').toUpperCase()
    if (risk === 'VERY_HIGH' || risk === 'HIGH') {
        return 'HIGH'
    }
    if (risk === 'MODERATE' || risk === 'MEDIUM') {
        return 'MEDIUM'
    }
    return 'MEDIUM'
}

/**
 * Build Alert-phase records from signals that require intervention.
 * @param {object[]} signals
 * @param {{ overrides?: object, seq?: number }} [state]
 */
export function deriveAlerts(signals, state = {}) {
    const overrides = state.overrides || {}
    const list = []
    let seq = state.seq || 0

    const ensureId = (key, year) => {
        const o = overrides[key]
        if (o?.id) {
            return o.id
        }
        seq += 1
        return `ALERT-${year}-${String(seq).padStart(4, '0')}`
    }

    for (const s of signals || []) {
        if (!s?.id || !isPublicHealthAlert(s)) {
            continue
        }
        const life = resolveLifecycle(s)
        const year = String(
            (life.dates.alertIssued ||
                s.a?.detectedAt ||
                s.enrolledAt ||
                new Date().toISOString()
            ).slice(0, 4)
        )
        const key = alertKey('ph', s.id)
        const o = overrides[key] || {}
        // Prefer ph: overrides; fall back to sla:/ibs: keys from 1.7.0
        const priorOverrides =
            overrides[alertKey('sla', s.id)] ||
            overrides[alertKey('ibs', s.id)] ||
            {}
        const merged = { ...priorOverrides, ...o }

        list.push({
            key,
            id: merged.id || ensureId(key, year),
            kind: 'ph',
            signalId: s.id,
            signalKey: s.a?.key || s.id,
            signalTitle: s.a?.title || '',
            label: 'Public health alert',
            rule: 'Alert after risk assessment (WHO EWAR)',
            phaseStep: life.currentStep,
            priority: merged.priority || defaultPriority(s),
            status: merged.status || defaultStatus(life.dates),
            location: ouName(s.orgUnit),
            hazard: s.a?.hazard || '',
            createdAt:
                merged.createdAt ||
                life.dates.alertIssued ||
                s.a?.stageEnteredAt ||
                s.enrolledAt ||
                null,
            issuedAt: life.dates.alertIssued,
            responseAt: life.dates.response,
            completeAt: life.dates.complete,
            aarAt: life.dates.aar,
            updatedAt: merged.updatedAt || null,
            note: merged.note || '',
        })
    }

    list.sort((a, b) => {
        const po = { HIGH: 0, MEDIUM: 1, LOW: 2 }
        const so = {
            ISSUED: 0,
            ACKNOWLEDGED: 1,
            ESCALATED: 2,
            RESPONSE: 3,
            COMPLETE: 4,
            AAR: 5,
            DISMISSED: 6,
            // 1.7.0 values still sortable if present
            ACTIVE: 0,
            INVESTIGATING: 3,
            RESOLVED: 4,
        }
        return (
            (so[a.status] ?? 9) - (so[b.status] ?? 9) ||
            (po[a.priority] ?? 9) - (po[b.priority] ?? 9) ||
            String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        )
    })

    return { alerts: list, seq }
}

export async function loadAlertsState() {
    const raw = await dsGet(ALERTS_KEY, null)
    if (!raw || typeof raw !== 'object') {
        return DEFAULT_STATE()
    }
    return {
        overrides: raw.overrides || {},
        seq: Number(raw.seq) || 0,
        updatedAt: raw.updatedAt || null,
    }
}

export async function saveAlertsState(state) {
    const payload = {
        overrides: state.overrides || {},
        seq: Number(state.seq) || 0,
        updatedAt: new Date().toISOString(),
    }
    await dsSet(ALERTS_KEY, payload)
    return payload
}

/**
 * Persist status/priority for a derived alert and bump seq if new id needed.
 */
export async function upsertAlertOverride(alert, patch) {
    const state = await loadAlertsState()
    const prev = state.overrides[alert.key] || {}
    let seq = state.seq || 0
    const id = prev.id || alert.id
    if (!prev.id) {
        const m = String(id).match(/ALERT-\d+-(\d+)/)
        if (m) {
            seq = Math.max(seq, Number(m[1]) || 0)
        }
    }
    state.overrides[alert.key] = {
        ...prev,
        id,
        status: patch.status ?? prev.status ?? alert.status,
        priority: patch.priority ?? prev.priority ?? alert.priority,
        note: patch.note ?? prev.note ?? '',
        createdAt: prev.createdAt || alert.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
    }
    state.seq = seq
    return saveAlertsState(state)
}

export function filterAlerts(
    alerts,
    { status = '', priority = '', from = '', to = '', q = '' } = {}
) {
    const ql = String(q || '').trim().toLowerCase()
    return (alerts || []).filter((a) => {
        if (status && status !== 'ALL' && a.status !== status) {
            return false
        }
        if (priority && priority !== 'ALL' && a.priority !== priority) {
            return false
        }
        if (from) {
            const d = String(a.createdAt || '').slice(0, 10)
            if (d && d < from) {
                return false
            }
        }
        if (to) {
            const d = String(a.createdAt || '').slice(0, 10)
            if (d && d > to) {
                return false
            }
        }
        if (ql) {
            const hay =
                `${a.id} ${a.signalKey} ${a.label} ${a.rule} ${a.location} ${a.status}`.toLowerCase()
            if (!hay.includes(ql)) {
                return false
            }
        }
        return true
    })
}

export function statusLabel(status) {
    const map = {
        ISSUED: 'Alert issued',
        ACKNOWLEDGED: 'Acknowledged',
        ESCALATED: 'Escalated',
        RESPONSE: 'Response',
        COMPLETE: 'Complete',
        AAR: 'AAR',
        DISMISSED: 'Dismissed',
        ACTIVE: 'Alert issued',
        INVESTIGATING: 'Response',
        RESOLVED: 'Complete',
    }
    return map[status] || status
}
