/**
 * dataStore records for WHO three-source EWAR extras (no new DHIS2 metadata).
 */
import { dsGet, dsSet, newUid } from './api.js'

async function loadList(key) {
    const raw = await dsGet(key, null)
    if (Array.isArray(raw)) {
        return raw
    }
    if (raw && Array.isArray(raw.items)) {
        return raw.items
    }
    return []
}

async function saveItems(key, items) {
    await dsSet(key, { items, updatedAt: new Date().toISOString() })
    return items
}

async function loadMap(key) {
    const raw = await dsGet(key, null)
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        return raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)
            ? raw.items
            : raw
    }
    return {}
}

export const RAW_STREAMS = [
    'EVENT_BASED',
    'INDICATOR',
    'ANIMAL_HEALTH',
    'IHR_CONSULTATION',
    'IHR_NOTIFICATION',
]

export const CONTROL_MEASURES = [
    { id: 'CASE_MGMT', label: 'Case management' },
    { id: 'IMMUNIZATION', label: 'Immunization' },
    { id: 'INFECTION_CONTROL', label: 'Infection control' },
    { id: 'ENHANCED_SURVEILLANCE', label: 'Enhanced surveillance and contact tracing' },
]

export const RESPONSE_LEVELS = [
    'LOCAL',
    'INTERMEDIATE',
    'NATIONAL',
    'INTERNATIONAL',
]

export const VERIFY_CHECKS = [
    { id: 'contactSource', label: 'Contact the original source' },
    { id: 'collectInfo', label: 'Collect more information' },
    { id: 'crossCheck', label: 'Cross-check' },
    { id: 'pertinence', label: 'Verify pertinence' },
    { id: 'characterize', label: 'Characterize the event' },
]

export async function loadRawSignals() {
    return loadList('raw-signals')
}
export async function saveRawSignals(items) {
    return saveItems('raw-signals', items)
}
export function newRawSignal(partial) {
    return {
        id: newUid(),
        stream: partial.stream || 'EVENT_BASED',
        title: partial.title || '',
        detail: partial.detail || '',
        orgUnit: partial.orgUnit || '',
        hazard: partial.hazard || '',
        observed: partial.observed || '',
        createdAt: new Date().toISOString(),
        status: 'RAW',
        potentialId: null,
    }
}

export async function loadPotentialSignals() {
    return loadList('potential-signals')
}
export async function savePotentialSignals(items) {
    return saveItems('potential-signals', items)
}

export async function loadPartners() {
    return loadList('partners')
}
export async function savePartners(items) {
    return saveItems('partners', items)
}
export async function loadFeedback() {
    return loadList('partner-feedback')
}
export async function saveFeedback(items) {
    return saveItems('partner-feedback', items)
}

export async function loadNewsletters() {
    return loadList('newsletters')
}
export async function saveNewsletters(items) {
    return saveItems('newsletters', items)
}
export async function loadQuarterly() {
    return loadList('quarterly-bulletins')
}
export async function saveQuarterly(items) {
    return saveItems('quarterly-bulletins', items)
}

export async function loadIhrRecords() {
    return loadList('ihr-records')
}
export async function saveIhrRecords(items) {
    return saveItems('ihr-records', items)
}

export async function loadProducts() {
    return loadList('audience-products')
}
export async function saveProducts(items) {
    return saveItems('audience-products', items)
}

export async function loadSystemMe() {
    const raw = await dsGet('system-me', null)
    return raw && typeof raw === 'object'
        ? raw
        : {
              staff: '',
              coordination: '',
              budget: '',
              dataSystem: '',
              indicators: [],
              notes: '',
          }
}
export async function saveSystemMe(doc) {
    const next = { ...doc, updatedAt: new Date().toISOString() }
    await dsSet('system-me', next)
    return next
}

export async function loadEventControl(signalId) {
    const all = await loadMap('event-control')
    return (
        all[signalId] || {
            measures: [],
            responseLevel: '',
            staff: '',
            coordination: '',
            budget: '',
            dataSystem: '',
            notes: '',
        }
    )
}
export async function saveEventControl(signalId, doc) {
    const all = await loadMap('event-control')
    all[signalId] = { ...doc, updatedAt: new Date().toISOString() }
    await saveItems('event-control', all)
    return all[signalId]
}

export async function loadVerifyChecklist(signalId) {
    const all = await loadMap('verification-checklists')
    return all[signalId] || {}
}
export async function saveVerifyChecklist(signalId, checks) {
    const all = await loadMap('verification-checklists')
    all[signalId] = { ...checks, updatedAt: new Date().toISOString() }
    await saveItems('verification-checklists', all)
    return all[signalId]
}

export async function loadDailyCaseMeta() {
    const raw = await dsGet('daily-case-updates', null)
    return raw && typeof raw === 'object'
        ? raw
        : { asOf: '', footnotes: '', rows: [] }
}
export async function saveDailyCaseMeta(doc) {
    const next = { ...doc, updatedAt: new Date().toISOString() }
    await dsSet('daily-case-updates', next)
    return next
}

/** Priority diseases for the weekly disease annex. */
export const PRIORITY_DISEASES = [
    {
        hazard: 'BIO_MEASLES',
        threshold: 'One case of measles',
    },
    {
        hazard: 'BIO_JAUNDICE',
        threshold: 'A cluster of three acute jaundice cases',
    },
    {
        hazard: 'BIO_ARI',
        threshold: 'Twice the three-week average for respiratory infection',
    },
    {
        hazard: 'BIO_DENGUE',
        threshold: 'Twice the three-week average for dengue',
    },
    {
        hazard: 'BIO_AWD',
        threshold: 'Acute watery diarrhoea: follow the IBS rule on the threshold page',
    },
]
