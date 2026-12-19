import { canonicalUnit, validateIndicator, validateRule, validateSource } from './climateValidation.js'

const VERSION_PATTERN = /^\d+(?:\.\d+){0,2}$/
const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const ALERT_POLICIES = new Set(['workflow-only', 'never'])

function isNonEmpty(value) {
    return typeof value === 'string' && value.trim().length > 0
}

function versionNumber(value) {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {return value}
    if (typeof value === 'string' && VERSION_PATTERN.test(value)) {
        const first = Number(value.split('.')[0])
        if (Number.isInteger(first) && first >= 1) {return first}
    }
    return null
}

function add(errors, key, message) {
    errors[key] = message
}

function validateStableId(value, field) {
    return isNonEmpty(value) && ID_PATTERN.test(value)
        ? null
        : `${field} must use lowercase kebab-case (for example, heat-daily-max).`
}

function duplicateIds(items = []) {
    const seen = new Set()
    const duplicates = new Set()
    for (const item of items) {
        if (!item?.id) {continue}
        if (seen.has(item.id)) {duplicates.add(item.id)}
        seen.add(item.id)
    }
    return [...duplicates]
}

function validateVersion(value, field) {
    return versionNumber(value) === null
        ? `${field} must be a positive integer or semantic version.`
        : null
}

/**
 * Validate the complete versioned Climate catalog before it is activated.
 * This is deliberately pure: it does not write DataStore or call a provider.
 */
export function validateClimateCatalog(catalog = {}) {
    const errors = {}
    const catalogVersionError = validateVersion(catalog.version, 'Catalog version')
    if (catalogVersionError) {add(errors, 'version', catalogVersionError)}

    if (!isNonEmpty(catalog.schemaVersion)) {
        add(errors, 'schemaVersion', 'Catalog schema version is required.')
    }
    if (!Array.isArray(catalog.sources)) {add(errors, 'sources', 'Sources must be an array.')}
    if (!Array.isArray(catalog.indicators)) {add(errors, 'indicators', 'Indicators must be an array.')}
    if (!Array.isArray(catalog.rules)) {add(errors, 'rules', 'Rules must be an array.')}

    const sources = Array.isArray(catalog.sources) ? catalog.sources : []
    const indicators = Array.isArray(catalog.indicators) ? catalog.indicators : []
    const rules = Array.isArray(catalog.rules) ? catalog.rules : []

    for (const id of duplicateIds(sources)) {add(errors, `sources.${id}`, `Duplicate source identifier: ${id}.`)}
    for (const id of duplicateIds(indicators)) {add(errors, `indicators.${id}`, `Duplicate indicator identifier: ${id}.`)}
    for (const id of duplicateIds(rules)) {add(errors, `rules.${id}`, `Duplicate rule identifier: ${id}.`)}

    for (const source of sources) {
        const idError = validateStableId(source?.id, 'Source identifier')
        if (idError) {add(errors, `sources.${source?.id || 'unknown'}.id`, idError)}
        for (const [field, message] of Object.entries(validateSource(source))) {
            add(errors, `sources.${source?.id || 'unknown'}.${field}`, message)
        }
    }

    const sourceIds = new Set(sources.map((source) => source?.id).filter(Boolean))
    for (const indicator of indicators) {
        const key = `indicators.${indicator?.id || 'unknown'}`
        const idError = validateStableId(indicator?.id, 'Indicator identifier')
        if (idError) {add(errors, `${key}.id`, idError)}
        const versionError = validateVersion(indicator?.version, 'Indicator version')
        if (versionError) {add(errors, `${key}.version`, versionError)}
        for (const [field, message] of Object.entries(validateIndicator(indicator))) {
            add(errors, `${key}.${field}`, message)
        }
        if (indicator?.sourceId && !sourceIds.has(indicator.sourceId)) {
            add(errors, `${key}.sourceId`, `Unknown source reference: ${indicator.sourceId}.`)
        }
        if (indicator?.canonicalUnit && indicator?.sourceUnit) {
            const canonical = canonicalUnit(indicator.canonicalUnit)
            const source = canonicalUnit(indicator.sourceUnit)
            if (canonical !== source && !indicator.conversionRule) {
                add(errors, `${key}.conversionRule`, 'A conversion rule is required when source and canonical units differ.')
            }
        }
    }

    for (const rule of rules) {
        const key = `rules.${rule?.id || 'unknown'}`
        const idError = validateStableId(rule?.id, 'Rule identifier')
        if (idError) {add(errors, `${key}.id`, idError)}
        const versionError = validateVersion(rule?.version, 'Rule version')
        if (versionError) {add(errors, `${key}.version`, versionError)}
        const indicator = indicators.find((candidate) => candidate?.id === rule?.indicatorId)
        if (!indicator) {
            add(errors, `${key}.indicatorId`, `Unknown indicator reference: ${rule?.indicatorId || '(empty)'}.`)
        } else {
            for (const [field, message] of Object.entries(validateRule(rule, indicator))) {
                add(errors, `${key}.${field}`, message)
            }
        }
        if (rule?.createsAlert === true && rule?.alertEligibilityPolicy && !ALERT_POLICIES.has(rule.alertEligibilityPolicy)) {
            add(errors, `${key}.alertEligibilityPolicy`, 'Alert eligibility must be workflow-only or never.')
        }
        if (rule?.createsAlert === true && (rule?.alertEligibilityPolicy || 'workflow-only') !== 'workflow-only') {
            add(errors, `${key}.createsAlert`, 'Climate rules may only opt into workflow-only Alert eligibility.')
        }
        if (rule?.createsSignal === true && indicator && indicator.signalEnabled === false) {
            add(errors, `${key}.createsSignal`, 'A rule cannot create a Signal for a dashboard-only indicator.')
        }
    }

    if (catalog.defaultAlertEligibilityPolicy && !ALERT_POLICIES.has(catalog.defaultAlertEligibilityPolicy)) {
        add(errors, 'defaultAlertEligibilityPolicy', 'Default Alert eligibility must be workflow-only or never.')
    }
    return errors
}

export function isClimateCatalogValid(catalog = {}) {
    return Object.keys(validateClimateCatalog(catalog)).length === 0
}

/** Build a stable summary suitable for diagnostics and bounded DataStore metadata. */
export function buildClimateCatalogManifest(catalog = {}) {
    const errors = validateClimateCatalog(catalog)
    const indicators = Array.isArray(catalog.indicators) ? catalog.indicators : []
    const rules = Array.isArray(catalog.rules) ? catalog.rules : []
    return {
        schemaVersion: catalog.schemaVersion || null,
        version: catalog.version || null,
        valid: Object.keys(errors).length === 0,
        errorCount: Object.keys(errors).length,
        sourceCount: Array.isArray(catalog.sources) ? catalog.sources.length : 0,
        indicatorCount: indicators.length,
        signalEligibleIndicatorCount: indicators.filter((indicator) => indicator.signalEnabled !== false && indicator.dashboardOnly !== true).length,
        ruleCount: rules.length,
        enabledRuleCount: rules.filter((rule) => rule.enabled !== false).length,
        signalRuleCount: rules.filter((rule) => rule.createsSignal === true).length,
        alertEligibleRuleCount: rules.filter((rule) => rule.createsAlert === true && (rule.alertEligibilityPolicy || 'workflow-only') === 'workflow-only').length,
        errors,
    }
}

/** Return stable-ID additions, removals, and version changes for a dry-run diff. */
export function diffClimateCatalog(previous = {}, next = {}) {
    const compare = (field) => {
        const before = new Map((Array.isArray(previous[field]) ? previous[field] : []).map((item) => [item.id, item]))
        const after = new Map((Array.isArray(next[field]) ? next[field] : []).map((item) => [item.id, item]))
        return {
            added: [...after.keys()].filter((id) => !before.has(id)),
            removed: [...before.keys()].filter((id) => !after.has(id)),
            versionChanged: [...after.keys()].filter((id) => before.has(id) && String(before.get(id).version) !== String(after.get(id).version)),
        }
    }
    return {
        fromVersion: previous.version || null,
        toVersion: next.version || null,
        sources: compare('sources'),
        indicators: compare('indicators'),
        rules: compare('rules'),
    }
}
