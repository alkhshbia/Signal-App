import { normalizeClimateObservation, summarizeImport } from './climateEngine.js'
import { climateDeduplicationKey, classifyClimateError } from './climateValidation.js'

export const CLIMATE_IMPORT_STATES = Object.freeze([
    'queued',
    'running',
    'complete',
    'partial',
    'failed',
    'cancelled',
    'stale',
])

export function buildEarthEngineRequest({ source, indicator, locations = [], period = '' } = {}) {
    if (!source?.datasetId || !indicator?.band) {
        throw new Error('Earth Engine datasetId and indicator band are required.')
    }
    if (!Array.isArray(locations) || locations.length === 0) {
        throw new Error('At least one approved location is required.')
    }
    return {
        projectId: source.projectId || null,
        datasetId: source.datasetId,
        datasetVersion: source.datasetVersion || null,
        band: indicator.band,
        sourceUnit: indicator.sourceUnit || indicator.unit || indicator.canonicalUnit,
        temporalResolution: indicator.temporalResolution || 'weekly',
        reducer: indicator.reducer || (indicator.aggregation === 'sum' ? 'sum' : 'mean'),
        scaleMeters: Number(indicator.scaleMeters || source.scaleMeters || 0) || null,
        crs: indicator.crs || source.crs || null,
        geometryMode: indicator.geometryMode || source.geometryMode || 'point',
        period,
        locations: locations.map((location) => ({
            sourceLocationId: location.sourceLocationId,
            organisationUnitId: location.organisationUnitId,
            geometry: location.geometry,
            geometryRevision: location.geometryRevision || null,
        })),
    }
}

export function filterClimateLocations(locations = [], allowedOrganisationUnits = []) {
    const allowed = new Set(allowedOrganisationUnits)
    return locations.filter((location) =>
        location?.organisationUnitId && allowed.has(location.organisationUnitId)
    )
}

export function normalizeEarthEngineResults(results = [], context = {}) {
    const { indicator, source, mappings = [] } = context
    const mappingByLocation = new Map(
        mappings.map((mapping) => [mapping.sourceLocationId, mapping])
    )
    return results.map((result) => {
        const mapping = mappingByLocation.get(result.sourceLocationId)
        const sourceRevision = result.sourceRevision || context.sourceRevision || ''
        const normalized = normalizeClimateObservation(
            {
                ...result,
                sourceId: source.id,
                indicatorId: indicator.id,
                sourceRevision,
                qualityStatus: result.qualityStatus || 'accepted',
                geometryMode: result.geometryMode || indicator.geometryMode || source.geometryMode,
                geometryRevision: result.geometryRevision || mapping?.geometryRevision,
            },
            { indicator, mapping, source }
        )
        return {
            ...normalized,
            deduplicationKey: climateDeduplicationKey({
                sourceId: source.id,
                ruleId: result.ruleId,
                organisationUnitId: normalized.organisationUnitId,
                canonicalPeriod: normalized.canonicalPeriod,
                sourceRevision,
            }),
        }
    })
}

export function createImportRun({ sourceId, period = '', sourceRevision = '', startedAt = new Date().toISOString() } = {}) {
    return {
        id: `import-${sourceId || 'unknown'}-${startedAt.replace(/[^0-9]/g, '')}`,
        sourceId,
        period,
        sourceRevision,
        state: 'queued',
        startedAt,
        completedAt: null,
        accepted: 0,
        rejected: 0,
        duplicates: 0,
        unmapped: 0,
        partial: 0,
        stale: 0,
        signalsCreated: 0,
        retryCount: 0,
        safeFailureCategory: null,
        resumable: false,
    }
}

export function completeImportRun(run, records = [], { state = 'complete', completedAt = new Date().toISOString(), resumable = false, error } = {}) {
    const summary = summarizeImport(records)
    const resolvedState = error ? classifyClimateError(error) === 'cancelled' ? 'cancelled' : 'failed' : state
    return {
        ...run,
        ...summary,
        state: CLIMATE_IMPORT_STATES.includes(resolvedState) ? resolvedState : 'failed',
        completedAt,
        resumable,
        safeFailureCategory: error ? classifyClimateError(error) : null,
    }
}

export function nextRetryDelay({ retryCount = 0, baseDelayMs = 1000, maxDelayMs = 300000 } = {}) {
    const count = Math.max(0, Number(retryCount) || 0)
    return Math.min(maxDelayMs, baseDelayMs * (2 ** count))
}

export function buildClimateEvidencePayload({ observation, evaluation, rule } = {}) {
    return {
        observationId: observation?.id || '',
        sourceId: observation?.sourceId || '',
        indicatorId: observation?.indicatorId || '',
        ruleId: rule?.id || evaluation?.ruleId || '',
        ruleVersion: rule?.version || evaluation?.ruleVersion || 1,
        period: observation?.canonicalPeriod || evaluation?.canonicalPeriod || '',
        value: observation?.canonicalValue ?? null,
        unit: observation?.canonicalUnit || '',
        qualityStatus: observation?.qualityStatus || 'missing',
        sourceRevision: observation?.sourceRevision || '',
        evaluationId: evaluation?.evaluationId || '',
        correctionOf: observation?.correctionOf || '',
        geometryMode: observation?.geometryMode || '',
        geometryRevision: observation?.geometryRevision || '',
    }
}

export function redactClimateError(error = {}) {
    return {
        category: classifyClimateError(error),
        status: error?.status || error?.response?.status || null,
        message: 'Climate provider request failed. Review the connector status and administrator action.',
    }
}
