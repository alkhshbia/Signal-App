import {
    buildClimateConfigurationRevision,
    buildClimateReportBlockRegistry,
    buildClimateScopePreview,
    climateQualityExplanation,
    diffClimateConfiguration,
    resolveClimateMetadata,
    selectClimateRollbackRevision,
    validateClimateConfigurationRevision,
} from './climateGovernance.js'

const catalog = {
    schemaVersion: '1',
    version: '1.0.0',
    sources: [],
    indicators: [],
    rules: [],
}

describe('Climate governance contracts', () => {
    it('creates a deterministic secret-free configuration revision', () => {
        const revision = buildClimateConfigurationRevision({
            actor: 'admin',
            policy: { sourcePolicy: 'approved-route-only', approvedRouteId: 'route-1', token: 'secret' },
            catalog,
        })
        expect(revision.id).toMatch(/^climate-/)
        expect(revision.candidate.policy.token).toBeUndefined()
        expect(validateClimateConfigurationRevision(revision)).toEqual({})
    })

    it('rejects enabled configuration without a deployment route', () => {
        const revision = buildClimateConfigurationRevision({ policy: { enabled: true }, catalog })
        expect(validateClimateConfigurationRevision(revision)['policy.approvedRouteId']).toMatch(/approved route/)
    })

    it('diffs and only selects validated rollback revisions', () => {
        const first = buildClimateConfigurationRevision({ policy: { enabled: false }, catalog })
        const second = buildClimateConfigurationRevision({ policy: { enabled: false, signalCreationDefault: true, approvedRouteId: 'r1' }, catalog: { ...catalog, version: '2.0.0' } })
        expect(diffClimateConfiguration(first, second)).toMatchObject({ policyChanged: true, catalog: { toVersion: '2.0.0' } })
        expect(selectClimateRollbackRevision([first, { ...second, candidate: { policy: { enabled: true }, catalog } }], first.id)).toEqual(first)
    })

    it('resolves configured UID before code and confirmed default', () => {
        const metadata = [{ id: 'uid-1', code: 'climate-observation' }, { id: 'uid-2', code: 'other' }]
        expect(resolveClimateMetadata({ configuredUid: 'uid-1', code: 'other', metadata }).method).toBe('configured-uid')
        expect(resolveClimateMetadata({ configuredUid: 'missing', code: 'other', metadata }).method).toBe('stable-code')
        expect(resolveClimateMetadata({ configuredUid: 'missing', code: 'missing', defaultUid: 'uid-2', metadata }).method).toBe('confirmed-default-uid')
    })

    it('previews mapping, scope, and eligible observations', () => {
        const preview = buildClimateScopePreview({
            mappings: [{ organisationUnitId: 'ou-1', reviewState: 'approved' }, { organisationUnitId: 'ou-2', reviewState: 'expired' }],
            permittedOrganisationUnits: ['ou-1'],
            observations: [{ organisationUnitId: 'ou-1' }, { organisationUnitId: 'ou-2' }, { organisationUnitId: 'ou-3' }],
        })
        expect(preview).toMatchObject({ validMappingCount: 1, expiredMappingCount: 1, unmappedObservationCount: 2, eligibleObservationCount: 1 })
    })

    it('provides deterministic quality explanations and report blocks', () => {
        expect(climateQualityExplanation('unmapped')).toMatch(/organisation-unit mapping/)
        expect(buildClimateReportBlockRegistry().map((block) => block.id)).toEqual([
            'observation-summary', 'evaluation-result', 'quality-provenance', 'signal-lifecycle', 'technical-evidence',
        ])
    })
})
