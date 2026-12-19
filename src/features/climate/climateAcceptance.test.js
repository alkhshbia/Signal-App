import { evaluateRuleSeries } from './climateEngine.js'
import { buildClimateConfigurationRevision } from './climateGovernance.js'
import { classifyObservationWrite } from './climatePersistence.js'
import { buildClimateEvidenceValues, buildClimateSignalRequest, isClimateAlertEligible } from './climateWorkflow.js'

describe('Climate synthetic acceptance contract', () => {
    const rule = {
        id: 'heat-weekly',
        version: '1.0.0',
        operator: '>',
        threshold: 35,
        unit: 'C',
        temporalResolution: 'weekly',
        consecutivePeriods: 1,
        createsSignal: true,
        createsAlert: true,
        hazard: 'heat',
        leadSector: 'health',
    }

    it('keeps quality outcomes deterministic and quarantines unsafe observations', () => {
        expect(classifyObservationWrite({ observation: { id: 'accepted', sourceId: 'src', organisationUnitId: 'ou-1', canonicalPeriod: '2026W01', sourceRevision: 'r1', canonicalValue: 40, qualityStatus: 'accepted' } }).action).toBe('insert')
        expect(classifyObservationWrite({ observation: { id: 'missing', sourceId: 'src', canonicalPeriod: '2026W01', sourceRevision: 'r1', qualityStatus: 'missing' } }).reason).toBe('unmapped')
        expect(classifyObservationWrite({ observation: { id: 'rejected', sourceId: 'src', organisationUnitId: 'ou-1', canonicalPeriod: '2026W01', sourceRevision: 'r1', qualityStatus: 'rejected' } }).reason).toBe('rejected')
        expect(classifyObservationWrite({ observation: { id: 'correction', sourceId: 'src', organisationUnitId: 'ou-1', canonicalPeriod: '2026W01', sourceRevision: 'r2', canonicalValue: 41, qualityStatus: 'corrected' }, existing: { id: 'original', sourceRevision: 'r1', canonicalValue: 40 } }).action).toBe('correction')
    })

    it('preserves Signal/evidence/Alert boundaries', () => {
        const observation = { id: 'obs-1', sourceId: 'src', indicatorId: 'heat', organisationUnitId: 'ou-1', canonicalPeriod: '2026W01', sourceRevision: 'r1', canonicalValue: 40, canonicalUnit: 'C', qualityStatus: 'accepted' }
        const evaluation = { evaluationId: 'eval-1', result: true }
        const request = buildClimateSignalRequest({ observation, rule, evaluation, source: { id: 'src' }, configuration: { climate: { enabled: true, signalCreationDefault: true, alertEligibilityPolicy: 'workflow-only', permittedOrganisationUnits: ['ou-1'] } } })
        expect(request).toMatchObject({ source: 'ENVIRONMENT', origin: 'CONNECTOR', extId: expect.any(String) })
        expect(buildClimateEvidenceValues(request.climatePayload)).toMatchObject({ climateObservationId: 'obs-1', climateEvaluationId: 'eval-1' })
        expect(isClimateAlertEligible({ rule, configuration: { climate: { alertEligibilityPolicy: 'workflow-only' } } })).toBe(true)
        expect(isClimateAlertEligible({ rule, configuration: { climate: { alertEligibilityPolicy: 'never' } } })).toBe(false)
    })

    it('processes a 10,000-observation synthetic dataset deterministically', () => {
        const observations = Array.from({ length: 10000 }, (_, index) => ({
            id: `obs-${index}`,
            sourceId: 'src',
            organisationUnitId: `ou-${index % 25}`,
            canonicalPeriod: `2026W${String((index % 52) + 1).padStart(2, '0')}`,
            canonicalValue: index % 2 === 0 ? 40 : 20,
            canonicalUnit: 'C',
            qualityStatus: index % 100 === 0 ? 'partial' : 'accepted',
            sourceRevision: `r-${Math.floor(index / 100)}`,
        }))
        const start = Date.now()
        const evaluations = evaluateRuleSeries(observations, rule)
        const duration = Date.now() - start
        expect(evaluations).toHaveLength(10000)
        expect(evaluations.filter((evaluation) => evaluation.result).length).toBeGreaterThan(0)
        expect(duration).toBeLessThan(5000)
    })

    it('does not retain credentials in configuration revisions', () => {
        const revision = buildClimateConfigurationRevision({
            policy: { approvedRouteId: 'route-1', credentials: { token: 'secret' }, apiKey: 'secret' },
            catalog: { schemaVersion: '1', version: '1.0.0', sources: [], indicators: [], rules: [] },
        })
        expect(JSON.stringify(revision)).not.toContain('secret')
    })
})
