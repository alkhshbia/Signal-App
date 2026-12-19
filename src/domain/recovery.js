import { dsGet, dsSet } from './api.js'

export const DELETION_RECOVERY_KEY = 'workflow-deletion-recovery'
const MAX_MARKERS = 100

function safeError(error) {
    return String(error?.message || error || 'Unknown error')
        .replace(/(token|password|secret|authorization)\s*[=:]\s*[^\s,;]+/gi, '$1=[redacted]')
        .slice(0, 240)
}

function markerId(signalId, eventId) {
    return `${signalId || 'unknown'}:${eventId || 'unknown'}`
}

export async function loadDeletionRecovery(signalId) {
    const raw = await dsGet(DELETION_RECOVERY_KEY, [])
    const markers = Array.isArray(raw) ? raw : []
    return markers.filter((marker) => marker?.status === 'OPEN' && (!signalId || marker.signalId === signalId))
}

export async function recordDeletionRecovery({ signalId, signalKey, eventId, logEventId, deleteError, compensationError }) {
    const raw = await dsGet(DELETION_RECOVERY_KEY, [])
    const markers = Array.isArray(raw) ? raw : []
    const now = new Date().toISOString()
    const marker = {
        id: markerId(signalId, eventId),
        type: 'DELETION_COMPENSATION_FAILED',
        status: 'OPEN',
        signalId: String(signalId || ''),
        signalKey: String(signalKey || '').slice(0, 120),
        eventId: String(eventId || ''),
        logEventId: String(logEventId || ''),
        deleteError: safeError(deleteError),
        compensationError: safeError(compensationError),
        createdAt: now,
        updatedAt: now,
    }
    const next = [marker, ...markers.filter((item) => item?.id !== marker.id)].slice(0, MAX_MARKERS)
    await dsSet(DELETION_RECOVERY_KEY, next)
    return marker
}
