const PARAMETER_KEYS = Object.freeze(['precipitation', 'temperature', 'humidity'])

function finite(value) {
    return typeof value === 'number' && Number.isFinite(value)
}

function inRange(value, rule) {
    if (!finite(value) || !rule) {return false}
    const minimum = Number(rule.minimum)
    const maximum = rule.maximum === undefined || rule.maximum === null ? Infinity : Number(rule.maximum)
    return Number.isFinite(minimum) && value >= minimum && value <= maximum
}

export function validateSuitabilityDefinition(definition = {}) {
    const errors = {}
    if (!definition.id) {errors.id = 'Suitability definition identifier is required.'}
    if (!definition.version) {errors.version = 'Suitability definition version is required.'}
    for (const key of PARAMETER_KEYS) {
        const threshold = definition.thresholds?.[key]
        if (!threshold || !finite(Number(threshold.minimum))) {
            errors[`thresholds.${key}`] = `${key} minimum threshold is required.`
        }
        if (threshold?.maximum !== undefined && !finite(Number(threshold.maximum))) {
            errors[`thresholds.${key}`] = `${key} maximum threshold must be numeric.`
        }
    }
    if (definition.lagPeriods !== undefined && (!Number.isInteger(definition.lagPeriods) || definition.lagPeriods < 0)) {
        errors.lagPeriods = 'Lag periods must be a non-negative integer.'
    }
    if (definition.minimumCompleteness !== undefined && (!finite(Number(definition.minimumCompleteness)) || definition.minimumCompleteness < 0 || definition.minimumCompleteness > 1)) {
        errors.minimumCompleteness = 'Minimum completeness must be between 0 and 1.'
    }
    return errors
}

export function evaluateSuitability(parameters = {}, definition = {}) {
    const thresholdResults = Object.fromEntries(
        PARAMETER_KEYS.map((key) => [key, inRange(parameters[key]?.value ?? parameters[key], definition.thresholds?.[key])])
    )
    const score = Object.values(thresholdResults).filter(Boolean).length
    const completeness = parameters.completeness ?? Math.min(...PARAMETER_KEYS.map((key) => Number(parameters[key]?.completeness ?? 1)))
    const complete = definition.minimumCompleteness === undefined || completeness >= definition.minimumCompleteness
    const result = complete && score === PARAMETER_KEYS.length
    return {
        definitionId: definition.id || '',
        definitionVersion: definition.version || 1,
        score: complete ? score : null,
        thresholdResults,
        suitable: result,
        complete,
        completeness,
        lagPeriods: Number(definition.lagPeriods || 0),
        period: definition.period || parameters.period || '',
        reason: !complete ? 'completeness' : result ? 'all-thresholds-met' : 'threshold-not-met',
    }
}

export function countSuitablePeriods(evaluations = []) {
    return evaluations.filter((evaluation) => evaluation.suitable === true).length
}

export function buildSuitabilityEvidence({ evaluation, parameters = {} } = {}) {
    return {
        definitionId: evaluation?.definitionId || '',
        definitionVersion: evaluation?.definitionVersion || 1,
        period: evaluation?.period || '',
        score: evaluation?.score ?? null,
        suitable: evaluation?.suitable === true,
        completeness: evaluation?.completeness ?? null,
        lagPeriods: evaluation?.lagPeriods || 0,
        parameterPeriods: Object.fromEntries(
            PARAMETER_KEYS.map((key) => [key, parameters[key]?.period || ''])
        ),
        thresholdResults: evaluation?.thresholdResults || {},
    }
}
