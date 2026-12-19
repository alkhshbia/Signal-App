/** @typedef {'accepted'|'verified'|'rejected'|'duplicate'|'partial'|'stale'|'missing'} ClimateQualityStatus */

/**
 * @typedef {object} ClimateSource
 * @property {string} id
 * @property {string} name
 * @property {string} type
 * @property {boolean} enabled
 * @property {string} [routeId]
 * @property {string} [credentialRef]
 * @property {string} [timeZone]
 * @property {string} [boundaryPolicy]
 * @property {number} [timeoutMs]
 * @property {number} [maxRecordsPerRequest]
 * @property {{maxAttempts?: number, backoffMs?: number}} [retryPolicy]
 * @property {number} [retentionDays]
 * @property {string} [lastSuccessAt]
 * @property {string} [lastFailureAt]
 * @property {string} [configurationRevision]
 * @property {string} [lastEditedBy]
 * @property {string} [projectId] Deployment-managed Earth Engine Cloud project identifier
 * @property {string} [datasetId] Exact Earth Engine dataset identifier
 * @property {string} [datasetVersion] Catalog or provider dataset revision
 * @property {string} [geometryMode] Point or polygon reduction mode
 * @property {number} [scaleMeters] Approved reduction scale in metres
 * @property {string} [crs] Approved reduction CRS
 */

/**
 * @typedef {object} ClimateIndicator
 * @property {string} id
 * @property {string} name
 * @property {string} canonicalUnit
 * @property {string} [unit] Legacy alias for canonicalUnit
 * @property {string} [sourceUnit]
 * @property {{factor?: number, offset?: number}} [conversionRule]
 * @property {string} [conversionRuleVersion]
 * @property {string} [sourceId]
 * @property {string} [band] Exact Earth Engine band identifier
 * @property {string} [aggregation] Reduction method such as mean or sum
 * @property {string} [geometryMode] Point or polygon reduction mode
 * @property {number} [scaleMeters] Approved reduction scale in metres
 * @property {string} [crs] Approved reduction CRS
 * @property {'daily'|'weekly'|'monthly'|'seasonal'} [temporalResolution]
 * @property {string} [spatialResolution]
 * @property {number} [minimum]
 * @property {number} [maximum]
 * @property {string} [missingValueConvention]
 * @property {string[]} [qualityFlags]
 * @property {boolean} [signalEnabled]
 * @property {boolean} [dashboardOnly]
 * @property {number|string} [version]
 * @property {string} [effectiveStart]
 * @property {string} [effectiveEnd]
 */

/**
 * @typedef {object} ClimateObservation
 * @property {string} id
 * @property {string} sourceId
 * @property {string} indicatorId
 * @property {string} sourceLocationId
 * @property {string} organisationUnitId
 * @property {string} sourcePeriod
 * @property {string} sourceTimeZone
 * @property {string} canonicalPeriod
 * @property {number} [value]
 * @property {number} [canonicalValue]
 * @property {string} [sourceUnit]
 * @property {string} canonicalUnit
 * @property {ClimateQualityStatus} qualityStatus
 * @property {string} [qualityReason]
 * @property {string} [sourceRevision]
 * @property {string} [observedAt]
 * @property {string} [receivedAt]
 * @property {string} [sourceUpdatedAt]
 * @property {string} [conversionRuleVersion]
 * @property {boolean} [lateArrival]
 * @property {string} [correctionOf]
 */

/**
 * @typedef {object} ClimateRule
 * @property {string} id
 * @property {string} name
 * @property {string} indicatorId
 * @property {string} operator
 * @property {number} threshold
 * @property {number} [thresholdHigh]
 * @property {string} unit
 * @property {boolean} enabled
 * @property {string[]} organisationUnitScope
 * @property {number} [consecutivePeriods]
 * @property {number} [minimumCompleteness]
 * @property {ClimateQualityStatus} [minimumQuality]
 * @property {string} [signalCategory]
 * @property {string} [hazard]
 * @property {string} [defaultOwner]
 * @property {string} [leadSector]
 * @property {boolean} [createsSignal]
 * @property {boolean} [createsAlert]
 * @property {string} [effectiveStart]
 * @property {string} [effectiveEnd]
 * @property {number|string} [version]
 * @property {string} [expectedAction]
 */

/**
 * @typedef {object} ClimateStatus
 * @property {'disabled'|'ready'|'running'|'stale'|'partial'|'failed'} state
 * @property {string} [operationId]
 * @property {number} [retryCount]
 * @property {string} [lastAttemptAt]
 * @property {string} [lastSuccessAt]
 * @property {string} [lastFailureAt]
 * @property {number} [accepted]
 * @property {number} [rejected]
 * @property {number} [duplicates]
 * @property {number} [partial]
 * @property {number} [stale]
 * @property {number} [unmapped]
 * @property {number} [signalsCreated]
 * @property {string} [safeErrorCategory]
 * @property {string} [administratorAction]
 * @property {string} [message]
 */

export const EMPTY_CLIMATE_STATUS = {
    state: 'disabled',
    accepted: 0,
    rejected: 0,
    duplicates: 0,
    partial: 0,
    stale: 0,
    unmapped: 0,
    signalsCreated: 0,
    retryCount: 0,
}
