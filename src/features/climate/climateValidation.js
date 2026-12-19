export const CLIMATE_OPERATORS = Object.freeze([
    '>',
    '>=',
    '<',
    '<=',
    '=',
    'between',
    'outside',
    'change-by',
    'change-percent',
    'consecutive-periods',
])

const QUALITY_BLOCKERS = new Set(['missing', 'rejected', 'stale', 'partial'])
const UNIT_ALIASES = Object.freeze({
    millimeter: 'mm',
    millimeters: 'mm',
    millimetre: 'mm',
    millimetres: 'mm',
    celsius: '°C',
    fahrenheit: '°F',
})

function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value)
}

function requiredString(value) {
    return typeof value === 'string' && value.trim().length > 0
}

function addError(errors, field, message) {
    errors[field] = message
}

export function canonicalUnit(value) {
    const unit = String(value || '').trim()
    return UNIT_ALIASES[unit.toLowerCase()] || unit
}

export function validateSource(source = {}) {
    const errors = {}
    if (!requiredString(source.id)) {addError(errors, 'id', 'Source identifier is required.')}
    if (!requiredString(source.name)) {addError(errors, 'name', 'Source name is required.')}
    if (!requiredString(source.type)) {addError(errors, 'type', 'Source type is required.')}
    if (source.enabled && !requiredString(source.routeId)) {
        addError(errors, 'routeId', 'An approved route is required for an enabled source.')
    }
    if (source.enabled && !requiredString(source.credentialRef)) {
        addError(errors, 'credentialRef', 'An enabled source must reference deployment-managed credentials.')
    }
    if (source.timeoutMs !== undefined && (!isFiniteNumber(source.timeoutMs) || source.timeoutMs <= 0)) {
        addError(errors, 'timeoutMs', 'Timeout must be a positive number.')
    }
    if (source.maxRecordsPerRequest !== undefined && (!Number.isInteger(source.maxRecordsPerRequest) || source.maxRecordsPerRequest <= 0)) {
        addError(errors, 'maxRecordsPerRequest', 'Maximum records per request must be a positive integer.')
    }
    if (source.retryPolicy?.maxAttempts !== undefined && (!Number.isInteger(source.retryPolicy.maxAttempts) || source.retryPolicy.maxAttempts < 0)) {
        addError(errors, 'retryPolicy', 'Retry attempts must be a non-negative integer.')
    }
    if (source.retentionDays !== undefined && (!Number.isInteger(source.retentionDays) || source.retentionDays < 1)) {
        addError(errors, 'retentionDays', 'Retention must be a positive number of days.')
    }
    return errors
}

export function validateIndicator(indicator = {}) {
    const errors = {}
    const unit = canonicalUnit(indicator.canonicalUnit || indicator.unit)
    if (!requiredString(indicator.id)) {addError(errors, 'id', 'Indicator identifier is required.')}
    if (!requiredString(indicator.name)) {addError(errors, 'name', 'Indicator name is required.')}
    if (!unit) {addError(errors, 'canonicalUnit', 'Canonical unit is required.')}
    if (indicator.sourceUnit !== undefined && !requiredString(indicator.sourceUnit)) {
        addError(errors, 'sourceUnit', 'Source unit must not be empty when provided.')
    }
    if (indicator.minimum !== undefined && !isFiniteNumber(indicator.minimum)) {
        addError(errors, 'minimum', 'Minimum must be numeric.')
    }
    if (indicator.maximum !== undefined && !isFiniteNumber(indicator.maximum)) {
        addError(errors, 'maximum', 'Maximum must be numeric.')
    }
    if (isFiniteNumber(indicator.minimum) && isFiniteNumber(indicator.maximum) && indicator.minimum > indicator.maximum) {
        addError(errors, 'maximum', 'Maximum must be greater than or equal to minimum.')
    }
    if (indicator.temporalResolution && !['daily', 'weekly', 'monthly', 'seasonal'].includes(indicator.temporalResolution)) {
        addError(errors, 'temporalResolution', 'Unsupported temporal resolution.')
    }
    if (indicator.spatialResolution && !requiredString(indicator.spatialResolution)) {
        addError(errors, 'spatialResolution', 'Spatial resolution must be a non-empty string.')
    }
    return errors
}

export function validateMapping(mapping = {}) {
    const errors = {}
    if (!requiredString(mapping.sourceLocationId)) {addError(errors, 'sourceLocationId', 'Source location is required.')}
    if (!/^[A-Za-z][A-Za-z0-9]{10}$/.test(String(mapping.organisationUnitId || ''))) {
        addError(errors, 'organisationUnitId', 'A valid DHIS2 organisation-unit UID is required.')
    }
    if (mapping.effectiveStart && mapping.effectiveEnd && mapping.effectiveStart > mapping.effectiveEnd) {
        addError(errors, 'effectiveEnd', 'End date must not precede start date.')
    }
    if (mapping.reviewState && !['pending', 'verified', 'rejected', 'expired'].includes(mapping.reviewState)) {
        addError(errors, 'reviewState', 'Unsupported mapping review state.')
    }
    return errors
}

export function validateRule(rule = {}, indicator) {
    const errors = {}
    const indicatorUnit = canonicalUnit(indicator?.canonicalUnit || indicator?.unit)
    const ruleUnit = canonicalUnit(rule.unit)
    if (!requiredString(rule.id)) {addError(errors, 'id', 'Rule identifier is required.')}
    if (!requiredString(rule.name)) {addError(errors, 'name', 'Rule name is required.')}
    if (!requiredString(rule.indicatorId)) {addError(errors, 'indicatorId', 'Indicator is required.')}
    if (!CLIMATE_OPERATORS.includes(rule.operator)) {addError(errors, 'operator', 'Unsupported comparison operator.')}
    if (!isFiniteNumber(rule.threshold)) {addError(errors, 'threshold', 'Threshold must be numeric.')}
    if (['between', 'outside'].includes(rule.operator) && !isFiniteNumber(rule.thresholdHigh)) {
        addError(errors, 'thresholdHigh', 'A numeric upper threshold is required.')
    }
    if (['between', 'outside'].includes(rule.operator) && isFiniteNumber(rule.threshold) && isFiniteNumber(rule.thresholdHigh) && rule.threshold > rule.thresholdHigh) {
        addError(errors, 'thresholdHigh', 'Upper threshold must be greater than or equal to lower threshold.')
    }
    if (!ruleUnit) {addError(errors, 'unit', 'Rule unit is required.')}
    if (indicatorUnit && ruleUnit && ruleUnit !== indicatorUnit) {addError(errors, 'unit', 'Rule unit must match the indicator canonical unit.')}
    if (!Array.isArray(rule.organisationUnitScope) || rule.organisationUnitScope.length === 0) {
        addError(errors, 'organisationUnitScope', 'At least one organisation unit is required.')
    }
    if (rule.consecutivePeriods !== undefined && (!Number.isInteger(rule.consecutivePeriods) || rule.consecutivePeriods < 1)) {
        addError(errors, 'consecutivePeriods', 'Consecutive periods must be a positive integer.')
    }
    if (rule.minimumCompleteness !== undefined && (!isFiniteNumber(rule.minimumCompleteness) || rule.minimumCompleteness < 0 || rule.minimumCompleteness > 1)) {
        addError(errors, 'minimumCompleteness', 'Minimum completeness must be between 0 and 1.')
    }
    if (rule.minimumQuality && !['accepted', 'verified'].includes(rule.minimumQuality)) {
        addError(errors, 'minimumQuality', 'Unsupported minimum quality.')
    }
    if (rule.effectiveStart && rule.effectiveEnd && rule.effectiveStart > rule.effectiveEnd) {
        addError(errors, 'effectiveEnd', 'Rule end date must not precede start date.')
    }
    if (rule.enabled && Object.keys(errors).length) {addError(errors, 'enabled', 'A rule with validation errors cannot be enabled.')}
    return errors
}

export function convertClimateValue(value, fromUnit, toUnit, conversionRule) {
    if (!isFiniteNumber(value)) {return { value: null, unit: canonicalUnit(toUnit || fromUnit), converted: false, error: 'Value must be numeric.' }}
    const from = canonicalUnit(fromUnit)
    const to = canonicalUnit(toUnit || fromUnit)
    if (!from || !to) {return { value: null, unit: to, converted: false, error: 'Both source and canonical units are required.' }}
    if (from === to) {return { value, unit: to, converted: false }}
    if (conversionRule && typeof conversionRule === 'object') {
        const factor = Number(conversionRule.factor)
        const offset = Number(conversionRule.offset || 0)
        if (Number.isFinite(factor)) {return { value: value * factor + offset, unit: to, converted: true }}
    }
    if (from === '°C' && to === '°F') {return { value: (value * 9) / 5 + 32, unit: to, converted: true }}
    if (from === '°F' && to === '°C') {return { value: ((value - 32) * 5) / 9, unit: to, converted: true }}
    if (from === 'm' && to === 'mm') {return { value: value * 1000, unit: to, converted: true }}
    if (from === 'mm' && to === 'm') {return { value: value / 1000, unit: to, converted: true }}
    return { value: null, unit: to, converted: false, error: `Unsupported conversion from ${from} to ${to}.` }
}

export function normalizeObservation(observation = {}, indicator = {}) {
    const sourceUnit = observation.sourceUnit || observation.unit || indicator.sourceUnit || indicator.unit || indicator.canonicalUnit
    const targetUnit = indicator.canonicalUnit || indicator.unit || observation.canonicalUnit || sourceUnit || ''
    const rawValue = observation.value ?? observation.canonicalValue
    const conversion = convertClimateValue(rawValue, sourceUnit, targetUnit, indicator.conversionRule)
    const qualityStatus = observation.qualityStatus || 'missing'
    const invalidUnit = Boolean(conversion.error)
    return {
        ...observation,
        sourcePeriod: observation.sourcePeriod || observation.observedAt || '',
        sourceUnit: canonicalUnit(sourceUnit),
        canonicalValue: conversion.value,
        canonicalUnit: conversion.unit,
        conversionRuleVersion: observation.conversionRuleVersion || indicator.conversionRuleVersion || 'v1',
        qualityStatus: invalidUnit ? 'rejected' : qualityStatus,
        qualityReason: invalidUnit ? conversion.error : observation.qualityReason,
        sourceRevision: observation.sourceRevision || observation.sourceUpdatedAt || '',
    }
}

export function canEvaluateObservation(observation = {}) {
    return isFiniteNumber(observation.canonicalValue) && !QUALITY_BLOCKERS.has(observation.qualityStatus)
}

export function evaluateClimateObservation(observation, rule, { previousValue } = {}) {
    if (!canEvaluateObservation(observation)) {return { result: false, reason: 'quality' }}
    const value = observation.canonicalValue
    const threshold = rule.threshold
    let result = false
    switch (rule.operator) {
        case '>': result = value > threshold; break
        case '>=': result = value >= threshold; break
        case '<': result = value < threshold; break
        case '<=': result = value <= threshold; break
        case '=': result = value === threshold; break
        case 'between': result = value >= threshold && value <= rule.thresholdHigh; break
        case 'outside': result = value < threshold || value > rule.thresholdHigh; break
        case 'change-by': result = isFiniteNumber(previousValue) && Math.abs(value - previousValue) >= Math.abs(threshold); break
        case 'change-percent': result = isFiniteNumber(previousValue) && previousValue !== 0 && Math.abs((value - previousValue) / previousValue) * 100 >= Math.abs(threshold); break
        case 'consecutive-periods': result = value >= threshold; break
        default: return { result: false, reason: 'unsupported-operator' }
    }
    return { result, reason: result ? 'threshold-met' : 'threshold-not-met' }
}

export function climateDeduplicationKey({ sourceId, ruleId, organisationUnitId, canonicalPeriod, sourceRevision } = {}) {
    return [sourceId, ruleId, organisationUnitId, canonicalPeriod, sourceRevision].map((part) => String(part || '')).join('|')
}

export function classifyClimateError(error) {
    const status = error?.status || error?.response?.status
    if (status === 401 || status === 403) {return 'authorization'}
    if (status === 408 || status === 504) {return 'timeout'}
    if (status >= 500) {return 'provider'}
    if (error?.name === 'AbortError') {return 'cancelled'}
    return 'validation'
}
