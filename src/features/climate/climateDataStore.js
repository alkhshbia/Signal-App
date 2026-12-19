export const CLIMATE_DATASTORE_NAMESPACE = 'signal-management-climate'

export const CLIMATE_DATASTORE_KEYS = Object.freeze({
    sources: 'sources',
    indicators: 'indicators',
    mappings: 'mappings',
    rules: 'rules',
    observations: 'observations',
    status: 'status',
    imports: 'imports',
    importRetry: 'import-retry',
    catalog: 'catalog',
    templates: 'templates',
    i18nFr: 'i18n-fr',
    i18nAr: 'i18n-ar',
    configHistory: 'config-history',
})

export function climateDataStoreResource(
    key,
    namespace = CLIMATE_DATASTORE_NAMESPACE
) {
    if (!Object.values(CLIMATE_DATASTORE_KEYS).includes(key)) {
        throw new Error(`Unsupported climate DataStore key: ${key}`)
    }
    return `dataStore/${namespace}/${key}`
}

export function buildClimateDataStoreResources(
    namespace = CLIMATE_DATASTORE_NAMESPACE
) {
    return Object.fromEntries(
        Object.entries(CLIMATE_DATASTORE_KEYS).map(([name, key]) => [
            name,
            climateDataStoreResource(key, namespace),
        ])
    )
}

export function dataStoreCollection(value, key) {
    if (Array.isArray(value)) {return value}
    if (Array.isArray(value?.items)) {return value.items}
    if (Array.isArray(value?.records)) {return value.records}
    if (Array.isArray(value?.[key])) {return value[key]}
    if (value && typeof value === 'object') {
        return Object.values(value).filter(
            (record) => record && typeof record === 'object' && !Array.isArray(record)
        )
    }
    return []
}

export function dataStorePage(value, page = 1, pageSize = 50) {
    return value?.pager || {
        page,
        pageCount: 1,
        pageSize,
        total: Array.isArray(value?.items) ? value.items.length : 0,
    }
}
