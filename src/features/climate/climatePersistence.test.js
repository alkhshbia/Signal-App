import {
    buildDeadLetterRecord,
    buildOperationalAuditEntry,
    buildQuarantineRecord,
    buildRecoveryCheckpoint,
    buildRetrySchedule,
    buildTrackerWriteEnvelope,
    classifyObservationWrite,
    climateObservationKey,
    mergeOperationStatus,
} from './climatePersistence.js'

describe('climate persistence contracts', () => {
    const observation = {
        id: 'obs-1',
        sourceId: 'ee-era5',
        organisationUnitId: 'Abc12345678',
        canonicalPeriod: '2026-12',
        sourceRevision: 'rev-1',
        canonicalValue: 120,
        qualityStatus: 'accepted',
    }

    it('uses a stable observation key', () => {
        expect(climateObservationKey(observation)).toBe('ee-era5||Abc12345678|2026-12|rev-1')
    })

    it('classifies inserts, duplicates, and corrections', () => {
        expect(classifyObservationWrite({ observation })).toMatchObject({ action: 'insert' })
        expect(classifyObservationWrite({ observation, existing: observation })).toMatchObject({ action: 'duplicate' })
        expect(classifyObservationWrite({
            observation: { ...observation, id: 'obs-2', sourceRevision: 'rev-2', canonicalValue: 121 },
            existing: observation,
        })).toMatchObject({ action: 'correction', correctionOf: 'obs-1' })
    })

    it('quarantines unmapped and invalid observations', () => {
        expect(classifyObservationWrite({ observation: { ...observation, organisationUnitId: '' } })).toMatchObject({ action: 'quarantine', reason: 'unmapped' })
        expect(buildQuarantineRecord({ observation, reason: 'rejected', importId: 'import-1' })).toMatchObject({
            importId: 'import-1',
            observationId: 'obs-1',
            reason: 'rejected',
        })
    })

    it('creates resumable checkpoints and idempotent Tracker envelopes', () => {
        expect(buildRecoveryCheckpoint({ importId: 'import-1', cursor: 'page-2', processed: 50 })).toMatchObject({
            importId: 'import-1',
            cursor: 'page-2',
            resumable: true,
        })
        expect(buildRecoveryCheckpoint({ importId: 'import-1', cursor: 'page-3', cancelled: true })).toMatchObject({ resumable: false, cancelled: true })
        expect(buildRetrySchedule({ attempt: 2, baseDelayMs: 1000, now: '2026-01-01T00:00:00.000Z' })).toMatchObject({ attempt: 3, delayMs: 4000, retryAt: '2026-01-01T00:00:04.000Z' })
        expect(buildDeadLetterRecord({ importId: 'import-1', itemId: 'obs-1', attempt: 5 })).toMatchObject({ reason: 'retry-exhausted', attempt: 5 })
        expect(buildOperationalAuditEntry({ action: 'retry', importId: 'import-1', state: 'partial' })).toMatchObject({ action: 'retry', state: 'partial' })
        expect(buildTrackerWriteEnvelope({ signalPayload: { deduplicationKey: 'key-1' }, evidencePayload: { observationId: 'obs-1' } })).toMatchObject({
            idempotencyKey: 'key-1',
            writeMode: 'create-if-absent',
            correctionMode: 'append-linked-evidence',
        })
    })

    it('preserves resumability across failure and clears it on completion', () => {
        const failed = mergeOperationStatus({ state: 'running' }, { state: 'partial', resumable: true })
        expect(failed).toMatchObject({ state: 'partial', resumable: true })
        expect(mergeOperationStatus(failed, { state: 'complete' })).toMatchObject({ state: 'complete', resumable: false, safeFailureCategory: null })
        expect(mergeOperationStatus(failed, { state: 'cancelled' })).toMatchObject({ state: 'cancelled', resumable: false, cancelled: true })
    })
})
