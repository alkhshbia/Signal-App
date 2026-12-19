import {
    buildClimateCatalogManifest,
    diffClimateCatalog,
    isClimateCatalogValid,
    validateClimateCatalog,
} from './climateCatalog.js'

const validCatalog = {
    schemaVersion: '1',
    version: '1.0.0',
    defaultAlertEligibilityPolicy: 'workflow-only',
    sources: [{ id: 'rain-provider', name: 'Rain provider', type: 'approved-provider', enabled: false }],
    indicators: [{
        id: 'rainfall-7d',
        version: 1,
        name: 'Seven-day rainfall',
        sourceId: 'rain-provider',
        canonicalUnit: 'mm',
        sourceUnit: 'mm',
        signalEnabled: true,
        temporalResolution: 'weekly',
        spatialResolution: 'organisationUnit',
    }],
    rules: [{
        id: 'heavy-rain-flood-risk',
        version: 1,
        name: 'Heavy rain',
        indicatorId: 'rainfall-7d',
        operator: '>=',
        threshold: 120,
        unit: 'mm',
        organisationUnitScope: ['Dis7OU001'],
        enabled: false,
        createsSignal: true,
        createsAlert: true,
        alertEligibilityPolicy: 'workflow-only',
    }],
}

describe('Climate catalog governance', () => {
    it('accepts a valid versioned catalog with linked source, indicator, and rule', () => {
        expect(validateClimateCatalog(validCatalog)).toEqual({})
        expect(isClimateCatalogValid(validCatalog)).toBe(true)
    })

    it('rejects duplicate or malformed stable IDs and unknown references', () => {
        const errors = validateClimateCatalog({
            ...validCatalog,
            indicators: [validCatalog.indicators[0], { ...validCatalog.indicators[0], id: 'Rainfall_7D' }],
            rules: [{ ...validCatalog.rules[0], indicatorId: 'missing-indicator' }],
        })
        expect(errors['indicators.Rainfall_7D.id']).toMatch(/lowercase kebab-case/)
        expect(errors['rules.heavy-rain-flood-risk.indicatorId']).toMatch(/Unknown indicator/)
    })

    it('rejects invalid versions, unit mismatches without conversion, and direct Alert creation', () => {
        const errors = validateClimateCatalog({
            ...validCatalog,
            version: 0,
            indicators: [{ ...validCatalog.indicators[0], version: 'draft', canonicalUnit: 'mm', sourceUnit: 'm' }],
            rules: [{ ...validCatalog.rules[0], version: 0, unit: 'mm', createsAlert: true, alertEligibilityPolicy: 'direct' }],
        })
        expect(errors.version).toMatch(/positive integer/)
        expect(errors['indicators.rainfall-7d.version']).toMatch(/positive integer/)
        expect(errors['indicators.rainfall-7d.conversionRule']).toMatch(/conversion rule/)
        expect(errors['rules.heavy-rain-flood-risk.alertEligibilityPolicy']).toMatch(/workflow-only/)
    })

    it('builds bounded diagnostic manifest counts', () => {
        expect(buildClimateCatalogManifest(validCatalog)).toMatchObject({
            valid: true,
            sourceCount: 1,
            indicatorCount: 1,
            signalEligibleIndicatorCount: 1,
            ruleCount: 1,
            signalRuleCount: 1,
            alertEligibleRuleCount: 1,
        })
    })

    it('reports stable-ID additions, removals, and version changes for dry runs', () => {
        const next = {
            ...validCatalog,
            version: '2.0.0',
            indicators: [{ ...validCatalog.indicators[0], version: 2 }, { ...validCatalog.indicators[0], id: 'heat-daily-max' }],
            rules: [],
        }
        expect(diffClimateCatalog(validCatalog, next)).toEqual({
            fromVersion: '1.0.0',
            toVersion: '2.0.0',
            sources: { added: [], removed: [], versionChanged: [] },
            indicators: { added: ['heat-daily-max'], removed: [], versionChanged: ['rainfall-7d'] },
            rules: { added: [], removed: ['heavy-rain-flood-risk'], versionChanged: [] },
        })
    })
})
