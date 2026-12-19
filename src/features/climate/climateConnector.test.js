import {
    buildClimateEvidencePayload,
    buildEarthEngineRequest,
    completeImportRun,
    createImportRun,
    filterClimateLocations,
    nextRetryDelay,
    normalizeEarthEngineResults,
    redactClimateError,
} from './climateConnector.js'

describe('climate connector contract', () => {
    const source = {
        id: 'ee-era5',
        projectId: 'approved-project',
        datasetId: 'ECMWF/ERA5_LAND/DAILY_AGGR',
        datasetVersion: 'catalog-2026-12',
        geometryMode: 'polygon',
        scaleMeters: 11132,
    }
    const indicator = {
        id: 'rainfall-monthly',
        band: 'total_precipitation_sum',
        sourceUnit: 'm',
        canonicalUnit: 'mm',
        conversionRule: { factor: 1000, offset: 0 },
        temporalResolution: 'monthly',
        aggregation: 'sum',
    }

    it('builds a bounded Earth Engine request without credentials', () => {
        const request = buildEarthEngineRequest({
            source,
            indicator,
            period: '2026-12',
            locations: [{
                sourceLocationId: 'district-1',
                organisationUnitId: 'Abc12345678',
                geometry: { type: 'Polygon', coordinates: [] },
            }],
        })
        expect(request).toMatchObject({
            projectId: 'approved-project',
            datasetId: 'ECMWF/ERA5_LAND/DAILY_AGGR',
            band: 'total_precipitation_sum',
            reducer: 'sum',
            geometryMode: 'polygon',
            period: '2026-12',
        })
        expect(request).not.toHaveProperty('credentialRef')
    })

    it('rejects unbounded requests', () => {
        expect(() => buildEarthEngineRequest({ source, indicator })).toThrow(
            'At least one approved location is required.'
        )
    })

    it('filters locations to the caller organisation-unit scope', () => {
        expect(filterClimateLocations([
            { sourceLocationId: 'one', organisationUnitId: 'Abc12345678' },
            { sourceLocationId: 'two', organisationUnitId: 'Def12345678' },
        ], ['Def12345678'])).toEqual([
            { sourceLocationId: 'two', organisationUnitId: 'Def12345678' },
        ])
    })

    it('normalizes Earth Engine values and preserves provenance', () => {
        const [observation] = normalizeEarthEngineResults([
            {
                id: 'ee-value-1',
                sourceLocationId: 'district-1',
                sourcePeriod: '2026-12-01',
                value: 0.123,
                sourceRevision: 'rev-9',
                geometryMode: 'polygon',
            },
        ], {
            source,
            indicator,
            mappings: [{
                sourceLocationId: 'district-1',
                organisationUnitId: 'Abc12345678',
                geometryRevision: 'geom-2',
            }],
        })
        expect(observation).toMatchObject({
            id: 'ee-value-1',
            sourceId: 'ee-era5',
            indicatorId: 'rainfall-monthly',
            organisationUnitId: 'Abc12345678',
            canonicalValue: 123,
            canonicalUnit: 'mm',
            sourceRevision: 'rev-9',
            geometryRevision: 'geom-2',
        })
        expect(observation.deduplicationKey).toContain('rev-9')
    })

    it('creates bounded import summaries and safe retry delays', () => {
        const run = createImportRun({
            sourceId: 'ee-era5',
            period: '2026-12',
            startedAt: '2026-12-18T00:00:00.000Z',
        })
        const completed = completeImportRun(run, [
            { qualityStatus: 'accepted', organisationUnitId: 'Abc12345678' },
            { qualityStatus: 'duplicate', organisationUnitId: 'Abc12345678' },
            { qualityStatus: 'missing' },
        ])
        expect(completed).toMatchObject({
            state: 'complete',
            accepted: 1,
            duplicates: 1,
            rejected: 1,
            unmapped: 1,
        })
        expect(nextRetryDelay({ retryCount: 3, baseDelayMs: 1000 })).toBe(8000)
        expect(nextRetryDelay({ retryCount: 20, baseDelayMs: 1000, maxDelayMs: 5000 })).toBe(5000)
    })

    it('turns provider failures into resumable safe states', () => {
        const run = createImportRun({ sourceId: 'ee-era5', startedAt: '2026-12-18T00:00:00.000Z' })
        const failed = completeImportRun(run, [], {
            error: { status: 504, message: 'private provider response' },
            resumable: true,
        })
        expect(failed).toMatchObject({ state: 'failed', safeFailureCategory: 'timeout', resumable: true })
        expect(redactClimateError({ status: 403, message: 'secret token leaked' })).toEqual({
            category: 'authorization',
            status: 403,
            message: 'Climate provider request failed. Review the connector status and administrator action.',
        })
    })

    it('builds repeatable Tracker evidence payloads with corrections', () => {
        expect(buildClimateEvidencePayload({
            observation: {
                id: 'obs-1',
                sourceId: 'ee-era5',
                indicatorId: 'rainfall-monthly',
                canonicalPeriod: '2026-12',
                canonicalValue: 123,
                canonicalUnit: 'mm',
                qualityStatus: 'accepted',
                sourceRevision: 'rev-9',
                correctionOf: 'obs-0',
                geometryMode: 'polygon',
                geometryRevision: 'geom-2',
            },
            evaluation: { evaluationId: 'eval-1', ruleId: 'rule-1', ruleVersion: 2 },
        })).toMatchObject({
            observationId: 'obs-1',
            evaluationId: 'eval-1',
            correctionOf: 'obs-0',
            geometryRevision: 'geom-2',
        })
    })
})
