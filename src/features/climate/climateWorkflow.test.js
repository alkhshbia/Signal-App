import {
    buildClimateEvidenceValues,
    buildClimatePublicationRequest,
    buildClimateSignalRequest,
    isClimateAlertEligible,
    publishClimateSignal,
} from './climateWorkflow.js'

const observation = {
    id: 'obs-1',
    sourceId: 'source-a',
    indicatorId: 'rainfall',
    organisationUnitId: 'ou-a',
    canonicalPeriod: '2026W50',
    canonicalValue: 180,
    canonicalUnit: 'mm',
    qualityStatus: 'verified',
    sourceRevision: 'rev-1',
}

const rule = {
    id: 'heavy-rain',
    name: 'Heavy rainfall',
    indicatorId: 'rainfall',
    operator: 'GT',
    threshold: 150,
    unit: 'mm',
    hazard: 'NAT_FLOOD',
    createsSignal: true,
    createsAlert: true,
    expectedAction: 'Review flood readiness.',
    version: 2,
}

describe('Climate Signal workflow contract', () => {
    const configuration = {
        climate: {
            enabled: true,
            signalCreationDefault: true,
            alertEligibilityPolicy: 'workflow-only',
            permittedOrganisationUnits: ['ou-a'],
        },
    }

    it('builds a real Signal request without country or provider hardcoding', () => {
        const request = buildClimateSignalRequest({ observation, rule, evaluation: { evaluationId: 'source-a|heavy-rain|ou-a|2026W50|rev-1' }, configuration })
        expect(request).toMatchObject({ method: 'CONNECTOR', source: 'ENVIRONMENT', origin: 'CONNECTOR', hazard: 'NAT_FLOOD', orgUnit: 'ou-a' })
        expect(request.extId).toContain('source-a|heavy-rain|ou-a|2026W50|rev-1')
        expect(request.title).toBe('Heavy rainfall')
    })

    it('maps all 13 configured Climate evidence values to the existing repeatable stage', () => {
        const values = buildClimateEvidenceValues({
            observationReference: 'obs-1', climateSourceId: 'source-a', climateIndicatorId: 'rainfall', climateRuleId: 'heavy-rain',
            climateRuleVersion: 2, canonicalPeriod: '2026W50', value: 180, unit: 'mm', qualityStatus: 'verified',
            sourceRevision: 'rev-1', evaluationReference: 'eval-1', explanation: 'explanation', correctionOf: '',
        })
        expect(Object.keys(values)).toHaveLength(13)
        expect(values).toMatchObject({ climateObservationId: 'obs-1', climateRuleId: 'heavy-rain', climateValue: 180 })
    })

    it('allows eligibility only through the existing workflow and never fabricates an Alert', () => {
        expect(isClimateAlertEligible({ rule, configuration })).toBe(true)
        expect(isClimateAlertEligible({ rule, configuration: { climate: { alertEligibilityPolicy: 'never' } } })).toBe(false)
        expect(isClimateAlertEligible({ rule: { ...rule, createsAlert: false }, configuration })).toBe(false)
    })

    it('rejects out-of-scope observations before Tracker creation', () => {
        expect(() => buildClimateSignalRequest({ observation: { ...observation, organisationUnitId: 'ou-other' }, rule, configuration })).toThrow(/outside the permitted/)
    })

    it('builds a reference-only gateway publication request', () => {
        expect(buildClimatePublicationRequest({ observation, rule, evaluation: { evaluationId: 'eval-1' }, configuration })).toEqual({
            observationId: 'obs-1',
            evaluationId: 'eval-1',
            ruleId: 'heavy-rain',
        })
    })

    it('publishes through the supplied gateway action and preserves workflow-only Alert policy', async () => {
        const publish = jest.fn().mockResolvedValue({ publicationId: 'pub-1', signal: { id: 'sig-1' } })
        const result = await publishClimateSignal({ observation, rule, evaluation: { evaluationId: 'eval-1' }, configuration, publish })
        expect(publish).toHaveBeenCalledWith({ observationId: 'obs-1', evaluationId: 'eval-1', ruleId: 'heavy-rain' })
        expect(result).toMatchObject({ publicationId: 'pub-1', alertEligible: true, deduplicationKey: 'eval-1' })
    })
})
