import {
    alignClimatePeriod,
    buildClimateSignalPayload,
    canonicalPeriod,
    evaluateRuleSeries,
    normalizeClimateObservation,
    observationsCsv,
    summarizeImport,
} from './climateEngine.js'

describe('climate engine', () => {
    it('aligns timestamps to canonical daily, weekly, and monthly periods', () => {
        expect(canonicalPeriod('2026-01-05T12:00:00Z', 'daily')).toBe('2026-01-05')
        expect(canonicalPeriod('2026-01-05T12:00:00Z', 'monthly')).toBe('2026-01')
        expect(canonicalPeriod('2026-01-05T12:00:00Z', 'weekly')).toBe('2026W02')
        expect(alignClimatePeriod('2026-01-05T23:30:00Z', { resolution: 'daily', timeZone: 'Asia/Aden' })).toMatchObject({
            canonicalPeriod: '2026-01-06',
            sourceTimeZone: 'Asia/Aden',
            conversionRuleVersion: 'v1',
        })
    })

    it('rejects an observation without an organisation-unit mapping', () => {
        expect(normalizeClimateObservation({ id: 'o1', value: 4, observedAt: '2026-01-05', qualityStatus: 'accepted' }, { indicator: { unit: 'mm' } }).accepted).toBe(false)
    })

    it('requires consecutive threshold breaches before creating an evaluation result', () => {
        const observations = [
            { id: 'o1', canonicalPeriod: '2026W01', canonicalValue: 10, qualityStatus: 'accepted' },
            { id: 'o2', canonicalPeriod: '2026W02', canonicalValue: 12, qualityStatus: 'accepted' },
            { id: 'o3', canonicalPeriod: '2026W03', canonicalValue: 4, qualityStatus: 'accepted' },
        ]
        const result = evaluateRuleSeries(observations, { operator: '>=', threshold: 10, consecutivePeriods: 2 })
        expect(result.map((item) => item.result)).toEqual([false, true, false])
    })

    it('evaluates change-by and change-percent rules against the previous period', () => {
        expect(evaluateRuleSeries([
            { id: 'o1', canonicalPeriod: '2026W01', canonicalValue: 10, qualityStatus: 'accepted' },
            { id: 'o2', canonicalPeriod: '2026W02', canonicalValue: 13, qualityStatus: 'accepted' },
        ], { id: 'r1', operator: 'change-by', threshold: 2, temporalResolution: 'weekly' }).at(-1).result).toBe(true)
        expect(evaluateRuleSeries([
            { id: 'o1', canonicalPeriod: '2026W01', canonicalValue: 10, qualityStatus: 'accepted' },
            { id: 'o2', canonicalPeriod: '2026W02', canonicalValue: 12, qualityStatus: 'accepted' },
        ], { id: 'r2', operator: 'change-percent', threshold: 20, temporalResolution: 'weekly' }).at(-1).result).toBe(true)
    })

    it('builds explainable provenance with a replay-safe key', () => {
        const payload = buildClimateSignalPayload({
            observation: { id: 'o1', sourceId: 's1', indicatorId: 'rain', organisationUnitId: 'ou1', canonicalPeriod: '2026W01', canonicalValue: 120, canonicalUnit: 'mm', qualityStatus: 'accepted', sourceRevision: 'v1' },
            rule: { id: 'r1', version: 2, operator: '>=', threshold: 120, unit: 'mm' },
            evaluation: { evaluationId: 'e1' },
        })
        expect(payload.originSystem).toBe('climate')
        expect(payload.explanation).toContain('120 mm')
        expect(payload.deduplicationKey).toBe('s1|r1|ou1|2026W01|v1')
    })

    it('summarizes accepted, rejected, duplicate, and unmapped records', () => {
        expect(summarizeImport([
            { qualityStatus: 'accepted', organisationUnitId: 'ou1' },
            { qualityStatus: 'rejected' },
            { qualityStatus: 'duplicate', organisationUnitId: 'ou1' },
        ])).toEqual({ accepted: 1, rejected: 1, duplicates: 1, unmapped: 1, partial: 0, stale: 0 })
    })

    it('exports only climate fields and escapes CSV content', () => {
        const csv = observationsCsv([{ id: 'o1', sourceId: 's1', indicatorId: 'rain,weekly', canonicalValue: 1, canonicalUnit: 'mm', qualityStatus: 'accepted' }])
        expect(csv).toContain('"rain,weekly"')
        expect(csv).not.toContain('reporter')
    })
})
