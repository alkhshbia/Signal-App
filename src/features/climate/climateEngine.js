import { canEvaluateObservation, climateDeduplicationKey, evaluateClimateObservation, normalizeObservation } from './climateValidation.js'

function pad(value) {
    return String(value).padStart(2, '0')
}

function datePartsInTimeZone(value, timeZone = 'UTC') {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) {return null}
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date).reduce((result, item) => {
        if (item.type !== 'literal') {result[item.type] = Number(item.value)}
        return result
    }, {})
    return { year: parts.year, month: parts.month, day: parts.day }
}

function isoWeek(year, month, day) {
    const isoDate = new Date(Date.UTC(year, month - 1, day))
    const weekday = isoDate.getUTCDay() || 7
    isoDate.setUTCDate(isoDate.getUTCDate() + 4 - weekday)
    const isoYear = isoDate.getUTCFullYear()
    const yearStart = new Date(Date.UTC(isoYear, 0, 1))
    const week = Math.ceil((((isoDate - yearStart) / 86400000) + 1) / 7)
    return `${isoYear}W${pad(week)}`
}

export function canonicalPeriod(value, resolution = 'weekly', options = {}) {
    const parts = datePartsInTimeZone(value, options.timeZone || 'UTC')
    if (!parts) {return null}
    if (resolution === 'daily') {return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`}
    if (resolution === 'monthly') {return `${parts.year}-${pad(parts.month)}`}
    return isoWeek(parts.year, parts.month, parts.day)
}

export function alignClimatePeriod(value, { resolution = 'weekly', timeZone = 'UTC', boundaryPolicy = 'source-local', conversionRuleVersion = 'v1' } = {}) {
    const canonical = canonicalPeriod(value, resolution, { timeZone })
    const date = value instanceof Date ? value : new Date(value)
    return {
        sourcePeriod: value instanceof Date ? value.toISOString() : String(value || ''),
        sourceTimeZone: timeZone,
        canonicalPeriod: canonical,
        boundaryPolicy,
        conversionRuleVersion,
        startBoundary: canonical,
        endBoundary: canonical,
        lateArrival: false,
        valid: Boolean(canonical && !Number.isNaN(date.getTime())),
    }
}

export function normalizeClimateObservation(observation, { indicator, mapping, source } = {}) {
    const normalized = normalizeObservation(observation, indicator)
    const resolution = indicator?.temporalResolution || observation?.temporalResolution || 'weekly'
    const period = normalized.canonicalPeriod
        ? {
            sourcePeriod: normalized.sourcePeriod,
            sourceTimeZone: normalized.sourceTimeZone || source?.timeZone || 'UTC',
            canonicalPeriod: normalized.canonicalPeriod,
            boundaryPolicy: normalized.boundaryPolicy || source?.boundaryPolicy || 'source-local',
            conversionRuleVersion: normalized.conversionRuleVersion,
            startBoundary: normalized.canonicalPeriod,
            endBoundary: normalized.canonicalPeriod,
            lateArrival: Boolean(normalized.lateArrival),
        }
        : alignClimatePeriod(normalized.observedAt || normalized.sourcePeriod, {
            resolution,
            timeZone: normalized.sourceTimeZone || source?.timeZone || 'UTC',
            boundaryPolicy: normalized.boundaryPolicy || source?.boundaryPolicy || 'source-local',
            conversionRuleVersion: normalized.conversionRuleVersion,
        })
    const organisationUnitId = normalized.organisationUnitId || mapping?.organisationUnitId || null
    const lateArrival = normalized.receivedAt && normalized.observedAt
        ? new Date(normalized.receivedAt).getTime() > new Date(normalized.observedAt).getTime()
        : Boolean(period.lateArrival)
    const qualityStatus = organisationUnitId ? normalized.qualityStatus : 'missing'
    return {
        ...normalized,
        ...period,
        canonicalPeriod: period.canonicalPeriod,
        organisationUnitId,
        lateArrival,
        accepted: Boolean(organisationUnitId) && canEvaluateObservation({ ...normalized, qualityStatus }),
    }
}

function periodDistance(left, right, resolution = 'weekly') {
    const a = String(left || '')
    const b = String(right || '')
    if (resolution === 'daily') {return Math.round((new Date(b) - new Date(a)) / 86400000)}
    if (resolution === 'monthly') {
        const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number)
        return (by - ay) * 12 + (bm - am)
    }
    const [ay, aw] = a.replace('W', '-').split('-').map(Number); const [by, bw] = b.replace('W', '-').split('-').map(Number)
    return (by - ay) * 53 + (bw - aw)
}

export function evaluateRuleSeries(observations = [], rule = {}) {
    const ordered = [...observations].sort((a, b) => String(a.canonicalPeriod).localeCompare(String(b.canonicalPeriod)))
    const required = Math.max(1, Number(rule.consecutivePeriods) || 1)
    let consecutive = 0
    const evaluations = []
    let previous
    for (const observation of ordered) {
        const contiguous = !previous || periodDistance(previous.canonicalPeriod, observation.canonicalPeriod, rule.temporalResolution || 'weekly') === 1
        if (!contiguous) {consecutive = 0}
        const evaluation = evaluateClimateObservation(observation, rule, { previousValue: previous?.canonicalValue })
        consecutive = evaluation.result ? consecutive + 1 : 0
        const completeness = rule.minimumCompleteness === undefined || observation.completeness === undefined || observation.completeness >= rule.minimumCompleteness
        const quality = !rule.minimumQuality || observation.qualityStatus === rule.minimumQuality || observation.qualityStatus === 'verified'
        const result = evaluation.result && consecutive >= required && completeness && quality
        evaluations.push({
            evaluationId: observation.evaluationId || climateDeduplicationKey({ sourceId: observation.sourceId, ruleId: rule.id, organisationUnitId: observation.organisationUnitId, canonicalPeriod: observation.canonicalPeriod, sourceRevision: observation.sourceRevision }),
            observationId: observation.id,
            canonicalPeriod: observation.canonicalPeriod,
            result,
            thresholdResult: evaluation.result,
            consecutivePeriods: consecutive,
            complete: completeness,
            qualityAccepted: quality,
            reason: !completeness ? 'completeness' : !quality ? 'quality-threshold' : evaluation.reason,
        })
        previous = observation
    }
    return evaluations
}

export function buildClimateSignalPayload({ observation, rule, evaluation, source } = {}) {
    const sourceId = observation?.sourceId || source?.id || ''
    const value = observation?.canonicalValue ?? observation?.value ?? null
    const unit = observation?.canonicalUnit || observation?.unit || ''
    const expectedAction = rule?.expectedAction || 'Review the evidence and follow the configured Signal response workflow.'
    const explanation = `Observed ${value ?? 'missing'} ${unit} at ${observation?.organisationUnitId || 'unmapped'} for ${observation?.canonicalPeriod || 'unknown period'}; rule ${rule?.id || 'unknown'} required ${rule?.operator || ''} ${rule?.threshold ?? ''}${rule?.thresholdHigh !== undefined ? ` to ${rule.thresholdHigh}` : ''} ${rule?.unit || unit}. ${expectedAction}`
    return {
        source: 'climate',
        origin: source?.origin || 'CLIMATE_CONNECTOR',
        sourceChannel: 'ENVIRONMENT',
        originSystem: 'climate',
        climateSourceId: sourceId,
        climateIndicatorId: observation?.indicatorId || '',
        climateRuleId: rule?.id || '',
        climateRuleVersion: rule?.version || 1,
        climateRuleOperator: rule?.operator || '',
        climateThreshold: rule?.threshold ?? null,
        climateThresholdHigh: rule?.thresholdHigh ?? null,
        organisationUnitId: observation?.organisationUnitId || '',
        canonicalPeriod: observation?.canonicalPeriod || '',
        value,
        unit,
        qualityStatus: observation?.qualityStatus || 'missing',
        observationReference: observation?.id || '',
        evaluationReference: evaluation?.evaluationId || '',
        sourceRevision: observation?.sourceRevision || '',
        correctionOf: observation?.correctionOf || '',
        expectedAction,
        explanation,
        deduplicationKey: climateDeduplicationKey({
            sourceId,
            ruleId: rule?.id,
            organisationUnitId: observation?.organisationUnitId,
            canonicalPeriod: observation?.canonicalPeriod,
            sourceRevision: observation?.sourceRevision,
        }),
    }
}

export function summarizeImport(records = []) {
    return records.reduce(
        (summary, record) => {
            const status = record.qualityStatus || (record.accepted ? 'accepted' : 'rejected')
            if (status === 'accepted') {summary.accepted += 1}
            else if (status === 'duplicate') {summary.duplicates += 1}
            else {summary.rejected += 1}
            if (status === 'partial') {summary.partial += 1}
            if (status === 'stale') {summary.stale += 1}
            if (!record.organisationUnitId) {summary.unmapped += 1}
            return summary
        },
        { accepted: 0, rejected: 0, duplicates: 0, unmapped: 0, partial: 0, stale: 0 }
    )
}

function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value)
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function observationsCsv(observations = []) {
    const fields = [
        'id', 'sourceId', 'indicatorId', 'organisationUnitId', 'sourcePeriod', 'sourceTimeZone',
        'canonicalPeriod', 'canonicalValue', 'canonicalUnit', 'qualityStatus', 'qualityReason',
        'sourceRevision', 'evaluationId', 'ruleId', 'ruleVersion', 'operator', 'threshold',
        'thresholdHigh', 'completeness', 'lateArrival', 'correctionOf',
    ]
    return [fields.join(','), ...observations.map((row) => fields.map((field) => csvCell(row[field])).join(','))].join('\n')
}
