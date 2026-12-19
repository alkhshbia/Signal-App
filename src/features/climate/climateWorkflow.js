import { cfg } from '../../domain/config.js'
import { buildClimateSignalPayload } from './climateEngine.js'

export function buildClimateSignalRequest({ observation, rule, evaluation, source, configuration = cfg() } = {}) {
    const payload = buildClimateSignalPayload({ observation, rule, evaluation, source })
    const climate = configuration?.climate || {}
    if (!observation?.organisationUnitId) {throw new Error('Climate observation has no organisation unit.')}
    if (!rule?.hazard) {throw new Error('Climate rule must configure a Signal hazard before Signal creation.')}
    if (!climate.enabled || !climate.signalCreationDefault || rule.createsSignal === false) {
        throw new Error('Climate Signal creation is disabled by configuration or rule policy.')
    }
    if (Array.isArray(climate.permittedOrganisationUnits) && climate.permittedOrganisationUnits.length && !climate.permittedOrganisationUnits.includes(observation.organisationUnitId)) {
        throw new Error('Climate observation is outside the permitted organisation-unit scope.')
    }
    return {
        method: 'CONNECTOR',
        source: 'ENVIRONMENT',
        origin: 'CONNECTOR',
        hazard: rule.hazard,
        leadSector: rule.leadSector,
        owner: rule.defaultOwner,
        title: rule.name || `Climate threshold: ${rule.id}`,
        orgUnit: observation.organisationUnitId,
        report: payload.explanation,
        externalRef: payload.deduplicationKey,
        extId: payload.deduplicationKey,
        climatePayload: payload,
    }
}

export function buildClimateEvidenceValues(payload = {}) {
    return {
        climateObservationId: payload.observationReference,
        climateSourceId: payload.climateSourceId,
        climateIndicatorId: payload.climateIndicatorId,
        climateRuleId: payload.climateRuleId,
        climateRuleVersion: payload.climateRuleVersion,
        climatePeriod: payload.canonicalPeriod,
        climateValue: payload.value,
        climateUnit: payload.unit,
        climateQuality: payload.qualityStatus,
        climateSourceRevision: payload.sourceRevision,
        climateEvaluationId: payload.evaluationReference,
        climateExplanation: payload.explanation,
        climateCorrectionOf: payload.correctionOf,
    }
}

export function isClimateAlertEligible({ rule, configuration = cfg() } = {}) {
    return configuration?.climate?.alertEligibilityPolicy === 'workflow-only' && rule?.createsAlert === true
}

export function buildClimatePublicationRequest({ observation, rule, evaluation, configuration = cfg() } = {}) {
    buildClimateSignalRequest({ observation, rule, evaluation, configuration })
    if (!observation?.id || !evaluation?.evaluationId || !rule?.id) {
        throw new Error('Climate publication requires observation, evaluation, and rule references.')
    }
    return {
        observationId: observation.id,
        evaluationId: evaluation.evaluationId,
        ruleId: rule.id,
    }
}

export async function publishClimateSignal({ observation, rule, evaluation, configuration = cfg(), publish } = {}) {
    if (typeof publish !== 'function') {
        throw new Error('Climate publication requires the authenticated gateway action.')
    }
    const request = buildClimatePublicationRequest({ observation, rule, evaluation, configuration })
    const result = await publish(request)
    return {
        ...result,
        alertEligible: isClimateAlertEligible({ rule, configuration }),
        deduplicationKey: evaluation.evaluationId,
    }
}
