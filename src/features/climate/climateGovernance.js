import { buildClimateCatalogManifest, diffClimateCatalog, validateClimateCatalog } from './climateCatalog.js'

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const QUALITY_EXPLANATIONS = Object.freeze({
    accepted: 'Accepted by source, mapping, quality, and rule validation.',
    missing: 'Required source value is missing.',
    rejected: 'Source or validation policy rejected the observation.',
    stale: 'Observation is older than the configured freshness threshold.',
    partial: 'Import or source response is incomplete.',
    estimated: 'Value is estimated and requires the configured confidence policy.',
    corrected: 'Value supersedes an earlier observation and retains correction linkage.',
    duplicate: 'Observation matches an existing source revision and value.',
    unmapped: 'Source location has no valid organisation-unit mapping.',
})

function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function stripForbidden(value) {
    if (Array.isArray(value)) {
        return value.map(stripForbidden)
    }
    if (!value || typeof value !== 'object') {
        return value
    }
    return Object.fromEntries(
        Object.entries(value)
            .filter(([key]) => !FORBIDDEN_KEYS.has(key))
            .map(([key, item]) => [key, stripForbidden(item)])
    )
}

function stableJson(value) {
    if (Array.isArray(value)) {
        return `[${value.map(stableJson).join(',')}]`
    }
    if (!value || typeof value !== 'object') {
        return JSON.stringify(value)
    }
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
}

function revisionToken(value) {
    const json = stableJson(value)
    let hash = 2166136261
    for (let index = 0; index < json.length; index += 1) {
        hash ^= json.charCodeAt(index)
        hash = Math.imul(hash, 16777619)
    }
    return `climate-${(hash >>> 0).toString(16).padStart(8, '0')}`
}

/** Remove browser/provider secrets and create a deterministic candidate revision. */
export function buildClimateConfigurationRevision({ policy = {}, catalog = {}, actor = '', reason = '', createdAt = new Date().toISOString() } = {}) {
    const safePolicy = stripForbidden(clone(policy) || {})
    const safeCatalog = stripForbidden(clone(catalog) || {})
    delete safePolicy.credentials
    delete safePolicy.apiKey
    delete safePolicy.token
    const manifest = buildClimateCatalogManifest(safeCatalog)
    const candidate = { policy: safePolicy, catalog: safeCatalog }
    return {
        id: revisionToken(candidate),
        schemaVersion: safeCatalog.schemaVersion || '1',
        catalogVersion: safeCatalog.version || null,
        actor: actor || 'unknown',
        reason: reason || 'configuration update',
        createdAt,
        manifest,
        candidate,
    }
}

export function validateClimateConfigurationRevision(revision = {}) {
    const catalogErrors = validateClimateCatalog(revision.candidate?.catalog || revision.catalog || {})
    const policy = revision.candidate?.policy || revision.policy || {}
    const errors = { ...Object.fromEntries(Object.entries(catalogErrors).map(([key, value]) => [`catalog.${key}`, value])) }
    if (!['approved-route-only', 'deployment-managed'].includes(policy.sourcePolicy || 'approved-route-only')) {
        errors['policy.sourcePolicy'] = 'Source policy must use an approved route or deployment-managed connector.'
    }
    if ((policy.enabled === true || policy.signalCreationDefault === true) && !policy.approvedRouteId && policy.sourcePolicy !== 'deployment-managed') {
        errors['policy.approvedRouteId'] = 'An approved route is required before enabling Climate or Signal creation.'
    }
    if (!['workflow-only', 'never'].includes(policy.alertEligibilityPolicy || 'workflow-only')) {
        errors['policy.alertEligibilityPolicy'] = 'Alert eligibility must remain workflow-only or never.'
    }
    return errors
}

export function diffClimateConfiguration(previous = {}, next = {}) {
    const before = previous.candidate || previous
    const after = next.candidate || next
    return {
        catalog: diffClimateCatalog(before.catalog || {}, after.catalog || {}),
        policyChanged: stableJson(before.policy || {}) !== stableJson(after.policy || {}),
        fromRevision: previous.id || null,
        toRevision: next.id || null,
    }
}

export function selectClimateRollbackRevision(history = [], revisionId) {
    return history.find((revision) => revision?.id === revisionId && Object.keys(validateClimateConfigurationRevision(revision)).length === 0) || null
}

/** Resolve metadata by validated configured UID first, then stable code. */
export function resolveClimateMetadata({ configuredUid = '', code = '', metadata = [], defaultUid = '' } = {}) {
    const records = Array.isArray(metadata) ? metadata : []
    if (configuredUid && records.some((item) => item?.id === configuredUid)) {
        return { record: records.find((item) => item.id === configuredUid), method: 'configured-uid' }
    }
    if (code) {
        const record = records.find((item) => item?.code === code || item?.shortName === code)
        if (record) {
            return { record, method: 'stable-code' }
        }
    }
    if (defaultUid) {
        const record = records.find((item) => item?.id === defaultUid)
        if (record) {
            return { record, method: 'confirmed-default-uid' }
        }
    }
    return { record: null, method: 'unresolved' }
}

export function buildClimateScopePreview({ mappings = [], permittedOrganisationUnits = [], observations = [] } = {}) {
    const permitted = new Set(permittedOrganisationUnits.filter(Boolean))
    const validMappings = mappings.filter((mapping) => mapping?.organisationUnitId && mapping.reviewState !== 'expired')
    const mappedIds = new Set(validMappings.map((mapping) => mapping.organisationUnitId))
    const inScope = (id) => permitted.size === 0 || permitted.has(id)
    const eligibleObservations = observations.filter((observation) => mappedIds.has(observation?.organisationUnitId) && inScope(observation?.organisationUnitId))
    return {
        mappingCount: mappings.length,
        validMappingCount: validMappings.length,
        expiredMappingCount: mappings.filter((mapping) => mapping?.reviewState === 'expired').length,
        unmappedObservationCount: observations.filter((observation) => !mappedIds.has(observation?.organisationUnitId)).length,
        outOfScopeObservationCount: observations.filter((observation) => mappedIds.has(observation?.organisationUnitId) && !inScope(observation?.organisationUnitId)).length,
        eligibleObservationCount: eligibleObservations.length,
        permittedOrganisationUnitCount: permitted.size,
        eligibleOrganisationUnits: [...new Set(eligibleObservations.map((observation) => observation.organisationUnitId))],
    }
}

export function climateQualityExplanation(status, fallback = 'Observation requires review.') {
    return QUALITY_EXPLANATIONS[status] || fallback
}

export function buildClimateReportBlockRegistry() {
    return Object.freeze([
        { id: 'observation-summary', scope: 'observation', outputType: 'table', permission: 'view-climate', localizationKey: 'Climate observation summary' },
        { id: 'evaluation-result', scope: 'evaluation', outputType: 'narrative', permission: 'view-climate', localizationKey: 'Climate evaluation result' },
        { id: 'quality-provenance', scope: 'observation', outputType: 'table', permission: 'view-climate', localizationKey: 'Quality and provenance' },
        { id: 'signal-lifecycle', scope: 'signal', outputType: 'timeline', permission: 'view-signal', localizationKey: 'Signal lifecycle' },
        { id: 'technical-evidence', scope: 'evidence', outputType: 'table', permission: 'view-signal', localizationKey: 'Technical evidence' },
    ])
}
