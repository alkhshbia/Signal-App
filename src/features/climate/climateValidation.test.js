import {
    DEFAULT_CLIMATE_RESOURCES,
    buildClimateGatewayResources,
    buildClimateMutations,
    buildClimateQueries,
    buildClimateResources,
} from './climateApi.js'
import {
    buildClimateDataStoreResources,
    climateDataStoreResource,
    dataStoreCollection,
} from './climateDataStore.js'
import {
    canEvaluateObservation,
    classifyClimateError,
    climateDeduplicationKey,
    convertClimateValue,
    evaluateClimateObservation,
    normalizeObservation,
    validateIndicator,
    validateMapping,
    validateRule,
    validateSource,
} from './climateValidation.js'
import { CLIMATE_WORKSPACE_VIEWS } from './components/ClimateWorkspaceViews.jsx'

describe('standalone DHIS2 DataStore adapter', () => {
    it('uses an isolated namespace and stable keys', () => {
        expect(climateDataStoreResource('sources')).toBe(
            'dataStore/signal-management-climate/sources'
        )
        expect(buildClimateDataStoreResources('test-climate').status).toBe(
            'dataStore/test-climate/status'
        )
        expect(DEFAULT_CLIMATE_RESOURCES.rules).toBe(
            'dataStore/signal-management-climate/rules'
        )
    })

    it('normalizes DataStore arrays, records, and keyed objects', () => {
        expect(dataStoreCollection({ items: [{ id: 'a' }] }, 'sources')).toEqual([
            { id: 'a' },
        ])
        expect(dataStoreCollection({ a: { id: 'a' } }, 'sources')).toEqual([
            { id: 'a' },
        ])
    })

    it('keeps executable actions on explicit, overrideable gateway resources', () => {
        const gateway = buildClimateGatewayResources('/configured/climate')
        const resources = buildClimateResources({
            dataStoreNamespace: 'test-climate',
            gatewayBasePath: '/configured/climate',
        })
        const mutations = buildClimateMutations(resources)

        expect(gateway.imports).toBe('/configured/climate/imports')
        expect(gateway.importRetry({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1/retry'
        )
        expect(gateway.importStatus({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1'
        )
        expect(gateway.importCancel({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1/cancel'
        )
        expect(mutations.runImport.resource).toBe('/configured/climate/imports')
        expect(mutations.retryImport.resource({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1/retry'
        )
        expect(mutations.runImport.resource).not.toContain('dataStore/')
        expect(mutations.retryImport.resource({ importId: 'imp-1' })).not.toContain(
            'dataStore/'
        )
        expect(mutations.cancelImport.resource({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1/cancel'
        )
        expect(buildClimateQueries(resources).importStatus.importStatus.resource({ importId: 'imp-1' })).toBe(
            '/configured/climate/imports/imp-1'
        )
        expect(resources.rules).toBe('dataStore/test-climate/rules')
    })
})

describe('climate data contracts', () => {
    it('rejects an enabled source without an approved route', () => {
        expect(validateSource({ id: 's1', name: 'Rain', type: 'provider', enabled: true })).toHaveProperty('routeId')
    })

    it('rejects indicators with missing or inverted units and bounds', () => {
        expect(validateIndicator({ id: 'rain', name: 'Rain', minimum: 5, maximum: 2 })).toHaveProperty('canonicalUnit')
        expect(validateIndicator({ id: 'rain', name: 'Rain', unit: 'mm', minimum: 5, maximum: 2 })).toHaveProperty('maximum')
    })

    it('requires mapped organisation units and matching rule units', () => {
        expect(validateMapping({ sourceLocationId: 'loc-1' })).toHaveProperty('organisationUnitId')
        expect(validateMapping({ sourceLocationId: 'loc-1', organisationUnitId: 'ou1' })).toHaveProperty('organisationUnitId')
        expect(validateRule({ id: 'r1', name: 'Rain', indicatorId: 'rain', operator: '>=', threshold: 10, unit: 'C', organisationUnitScope: ['ou1'] }, { unit: 'mm' })).toHaveProperty('unit')
    })

    it('converts supported source units into the canonical unit', () => {
        expect(convertClimateValue(1, 'm', 'mm')).toEqual({ value: 1000, unit: 'mm', converted: true })
        expect(convertClimateValue(32, 'Fahrenheit', 'Celsius')).toEqual({ value: 0, unit: '°C', converted: true })
        expect(convertClimateValue(1, 'unknown', 'mm')).toHaveProperty('error')
    })
})

describe('climate evaluation', () => {
    const observation = normalizeObservation({ id: 'o1', value: 10, unit: 'mm', qualityStatus: 'accepted' }, { unit: 'mm' })

    it('normalizes canonical values and evaluates threshold boundaries', () => {
        expect(observation.canonicalValue).toBe(10)
        expect(evaluateClimateObservation(observation, { operator: '>=', threshold: 10 })).toEqual({ result: true, reason: 'threshold-met' })
        expect(evaluateClimateObservation(observation, { operator: '>', threshold: 10 }).result).toBe(false)
    })

    it('does not evaluate missing, stale, or rejected observations', () => {
        expect(canEvaluateObservation({ canonicalValue: 10, qualityStatus: 'stale' })).toBe(false)
        expect(evaluateClimateObservation({ canonicalValue: 10, qualityStatus: 'missing' }, { operator: '>=', threshold: 1 })).toEqual({ result: false, reason: 'quality' })
    })

    it('creates a stable replay-safe deduplication key', () => {
        expect(climateDeduplicationKey({ sourceId: 's', ruleId: 'r', organisationUnitId: 'ou', canonicalPeriod: '2026W01', sourceRevision: 'v1' })).toBe('s|r|ou|2026W01|v1')
    })

    it('classifies provider failures without exposing provider content', () => {
        expect(classifyClimateError({ status: 504 })).toBe('timeout')
        expect(classifyClimateError({ status: 403 })).toBe('authorization')
        expect(classifyClimateError({ status: 500, message: 'secret provider response' })).toBe('provider')
    })
})

describe('live Climate workspace contract', () => {
    it('includes every mockup-derived live view', () => {
        expect(CLIMATE_WORKSPACE_VIEWS).toEqual([
            'overview',
            'catalog',
            'lifecycle',
            'scope',
            'templates',
            'settings',
        ])
    })
})
