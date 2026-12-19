import {
    buildSuitabilityEvidence,
    countSuitablePeriods,
    evaluateSuitability,
    validateSuitabilityDefinition,
} from './climateSuitability.js'

describe('climate suitability', () => {
    const definition = {
        id: 'malaria-uganda-v1',
        version: 1,
        thresholds: {
            precipitation: { minimum: 100, maximum: 200 },
            temperature: { minimum: 20, maximum: 30 },
            humidity: { minimum: 50, maximum: 80 },
        },
        minimumCompleteness: 0.9,
        lagPeriods: 1,
    }

    it('validates all three threshold dimensions', () => {
        expect(validateSuitabilityDefinition(definition)).toEqual({})
        expect(Object.prototype.hasOwnProperty.call(
            validateSuitabilityDefinition({ id: 'bad', thresholds: {} }),
            'thresholds.precipitation'
        )).toBe(true)
    })

    it('calculates composite score and suitability', () => {
        const evaluation = evaluateSuitability({
            period: '2026-12',
            precipitation: { value: 140 },
            temperature: { value: 25 },
            humidity: { value: 60 },
            completeness: 1,
        }, definition)
        expect(evaluation).toMatchObject({ score: 3, suitable: true, lagPeriods: 1 })
        expect(evaluation.thresholdResults).toEqual({ precipitation: true, temperature: true, humidity: true })
    })

    it('blocks incomplete periods and counts suitable months', () => {
        const incomplete = evaluateSuitability({
            precipitation: { value: 140 },
            temperature: { value: 25 },
            humidity: { value: 60 },
            completeness: 0.5,
        }, definition)
        expect(incomplete).toMatchObject({ score: null, suitable: false, reason: 'completeness' })
        expect(countSuitablePeriods([incomplete, { suitable: true }])).toBe(1)
    })

    it('builds explainable evidence with parameter periods', () => {
        const evidence = buildSuitabilityEvidence({
            evaluation: { ...evaluateSuitability({
                period: '2026-12',
                precipitation: { value: 140, period: '2026-12' },
                temperature: { value: 25, period: '2026-12' },
                humidity: { value: 60, period: '2026-12' },
            }, definition) },
            parameters: {
                precipitation: { period: '2026-12' },
                temperature: { period: '2026-12' },
                humidity: { period: '2026-12' },
            },
        })
        expect(evidence).toMatchObject({ definitionId: 'malaria-uganda-v1', period: '2026-12', lagPeriods: 1 })
    })
})
