import { climateDeduplicationKey } from './climateValidation.js'

export function climateObservationKey(observation = {}) {
    return climateDeduplicationKey({
        sourceId: observation.sourceId,
        ruleId: observation.ruleId || '',
        organisationUnitId: observation.organisationUnitId,
        canonicalPeriod: observation.canonicalPeriod,
        sourceRevision: observation.sourceRevision,
    })
}

export function classifyObservationWrite({ observation, existing = null } = {}) {
    const key = climateObservationKey(observation)
    if (!observation?.organisationUnitId) {
        return { action: 'quarantine', reason: 'unmapped', key }
    }
    if (observation.qualityStatus === 'rejected' || observation.qualityStatus === 'missing') {
        return { action: 'quarantine', reason: observation.qualityStatus, key }
    }
    if (!existing) {return { action: 'insert', key }}
    if (existing.sourceRevision === observation.sourceRevision && existing.canonicalValue === observation.canonicalValue) {
        return { action: 'duplicate', reason: 'same-revision-and-value', key }
    }
    return { action: 'correction', correctionOf: existing.id, key }
}

export function buildQuarantineRecord({ observation, reason, importId, createdAt = new Date().toISOString() } = {}) {
    return {
        id: `quarantine-${observation?.id || createdAt.replace(/[^0-9]/g, '')}`,
        importId: importId || '',
        observationId: observation?.id || '',
        sourceId: observation?.sourceId || '',
        reason: reason || 'validation',
        receivedAt: observation?.receivedAt || createdAt,
        createdAt,
        payloadHash: observation?.payloadHash || null,
    }
}

export function buildRecoveryCheckpoint({ importId, cursor = null, processed = 0, total = null, cancelled = false, updatedAt = new Date().toISOString() } = {}) {
    return {
        importId,
        cursor,
        processed,
        total,
        updatedAt,
        cancelled,
        resumable: Boolean(cursor) && !cancelled,
    }
}

export function buildRetrySchedule({ attempt = 0, baseDelayMs = 1000, maxDelayMs = 86400000, now = new Date().toISOString() } = {}) {
    const nextAttempt = Math.max(1, Number(attempt) + 1)
    const delayMs = Math.min(maxDelayMs, baseDelayMs * (2 ** (nextAttempt - 1)))
    return {
        attempt: nextAttempt,
        delayMs,
        retryAt: new Date(new Date(now).getTime() + delayMs).toISOString(),
    }
}

export function buildDeadLetterRecord({ importId, itemId = '', reason = 'retry-exhausted', attempt = 0, payloadHash = null, createdAt = new Date().toISOString() } = {}) {
    return {
        id: `dead-letter-${importId || 'unknown'}-${itemId || createdAt.replace(/[^0-9]/g, '')}`,
        importId,
        itemId,
        reason,
        attempt,
        payloadHash,
        createdAt,
    }
}

export function buildOperationalAuditEntry({ action, importId = '', actor = 'climate-worker', state = '', category = '', details = {}, at = new Date().toISOString() } = {}) {
    return {
        action,
        importId,
        actor,
        state,
        category,
        details,
        at,
    }
}

export function buildTrackerWriteEnvelope({ signalPayload, evidencePayload, idempotencyKey, actor = 'climate-worker' } = {}) {
    return {
        idempotencyKey: idempotencyKey || signalPayload?.deduplicationKey || '',
        actor,
        signal: signalPayload || null,
        evidence: evidencePayload || null,
        writeMode: 'create-if-absent',
        correctionMode: 'append-linked-evidence',
    }
}

export function mergeOperationStatus(previous = {}, patch = {}) {
    const next = { ...previous, ...patch }
    if (patch.state === 'complete') {
        next.resumable = false
        next.safeFailureCategory = null
    }
    if (patch.state === 'failed' || patch.state === 'partial' || patch.state === 'quarantined') {
        next.resumable = patch.resumable ?? Boolean(previous.resumable)
    }
    if (patch.state === 'cancelled') {
        next.resumable = false
        next.cancelled = true
    }
    return next
}
