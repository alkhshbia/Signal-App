import { useDataMutation, useDataQuery } from '@dhis2/app-runtime'
import { useCallback, useMemo } from 'react'
import {
    buildClimateDataStoreResources,
    dataStoreCollection,
    dataStorePage,
} from './climateDataStore.js'

export const DEFAULT_CLIMATE_GATEWAY_BASE_PATH = '/climate'

export const DEFAULT_CLIMATE_RESOURCES = Object.freeze(
    buildClimateResources()
)

export function climateGatewayResource(path, basePath = DEFAULT_CLIMATE_GATEWAY_BASE_PATH) {
    return `${basePath.replace(/\/$/, '')}/${path.replace(/^\//, '')}`
}

export function buildClimateGatewayResources(
    basePath = DEFAULT_CLIMATE_GATEWAY_BASE_PATH
) {
    return {
        sourceHealth: ({ sourceId }) =>
            climateGatewayResource(`sources/${sourceId}/health`, basePath),
        imports: climateGatewayResource('imports', basePath),
        importStatus: ({ importId }) =>
            climateGatewayResource(`imports/${importId}`, basePath),
        importRetry: ({ importId }) =>
            climateGatewayResource(`imports/${importId}/retry`, basePath),
        importCancel: ({ importId }) =>
            climateGatewayResource(`imports/${importId}/cancel`, basePath),
        evaluations: climateGatewayResource('evaluations', basePath),
        publications: climateGatewayResource('signals', basePath),
    }
}

export function buildClimateResources({
    dataStoreNamespace,
    gatewayBasePath = DEFAULT_CLIMATE_GATEWAY_BASE_PATH,
} = {}) {
    return {
        ...buildClimateDataStoreResources(dataStoreNamespace),
        ...buildClimateGatewayResources(gatewayBasePath),
    }
}

export const DEFAULT_CLIMATE_VARIABLES = Object.freeze({
    observations: {
        page: 1,
        pageSize: 50,
        organisationUnitId: '',
        indicatorId: '',
        period: '',
    },
    mappings: {
        page: 1,
        pageSize: 50,
        search: '',
    },
})

function resourceConfig(resource, params) {
    return params ? { resource, params } : { resource }
}

export function buildClimateQueries(resources = DEFAULT_CLIMATE_RESOURCES) {
    return {
        sources: {
            sources: resourceConfig(resources.sources),
        },
        indicators: {
            indicators: resourceConfig(resources.indicators),
        },
        mappings: {
            mappings: {
                resource: resources.mappings,
                params: ({ page = 1, pageSize = 50, search = '' } = {}) => ({
                    page,
                    pageSize,
                    search,
                }),
            },
        },
        rules: {
            rules: resourceConfig(resources.rules),
        },
        observations: {
            observations: {
                resource: resources.observations,
                params: ({
                    page = 1,
                    pageSize = 50,
                    organisationUnitId = '',
                    indicatorId = '',
                    period = '',
                } = {}) => ({
                    page,
                    pageSize,
                    ...(organisationUnitId
                        ? { organisationUnit: organisationUnitId }
                        : {}),
                    ...(indicatorId ? { indicator: indicatorId } : {}),
                    ...(period ? { period } : {}),
                }),
            },
        },
        status: {
            status: resourceConfig(resources.status),
        },
        importStatus: {
            importStatus: {
                resource: resources.importStatus,
            },
        },
    }
}

export function buildClimateMutations(resources = DEFAULT_CLIMATE_RESOURCES) {
    return {
        saveSource: {
            resource: resources.sources,
            type: 'update',
            id: ({ id }) => id,
            partial: true,
            data: ({ patch }) => patch,
        },
        saveRule: {
            resource: resources.rules,
            type: 'update',
            id: ({ id }) => id,
            partial: true,
            data: ({ patch }) => patch,
        },
        saveIndicator: {
            resource: resources.indicators,
            type: 'update',
            id: ({ id }) => id,
            partial: true,
            data: ({ patch }) => patch,
        },
        saveMapping: {
            resource: resources.mappings,
            type: 'update',
            id: ({ id }) => id,
            partial: true,
            data: ({ patch }) => patch,
        },
        runImport: {
            resource: resources.imports,
            type: 'create',
            data: ({ sourceId, period }) => ({ sourceId, period }),
        },
        retryImport: {
            resource: resources.importRetry,
            type: 'create',
            data: ({ importId }) => ({ importId }),
        },
        cancelImport: {
            resource: resources.importCancel,
            type: 'create',
            data: ({ importId }) => ({ importId }),
        },
        evaluate: {
            resource: resources.evaluations,
            type: 'create',
            data: ({ observationId, ruleId }) => ({ observationId, ruleId }),
        },
        publish: {
            resource: resources.publications,
            type: 'create',
            data: ({ observationId, evaluationId, ruleId }) => ({
                observationId,
                evaluationId,
                ruleId,
            }),
        },
    }
}

export function collection(data, key) {
    const value = data?.[key]
    if (Array.isArray(value)) {
        return value
    }
    if (Array.isArray(value?.[key])) {
        return value[key]
    }
    if (Array.isArray(value?.items)) {
        return value.items
    }
    if (Array.isArray(value?.[`${key}List`])) {
        return value[`${key}List`]
    }
    return dataStoreCollection(value, key)
}

export function pager(data, key) {
    const value = data?.[key]
    return (
        value?.pager ||
        data?.pager ||
        dataStorePage(value, value?.page || 1, value?.pageSize || 50)
    )
}

function queryOptions(enabled, options) {
    return { ...options, lazy: options.lazy ?? !enabled }
}

export function useClimateSources({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).sources,
        [resources]
    )
    return useDataQuery(query, queryOptions(enabled, options))
}

export function useClimateIndicators({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).indicators,
        [resources]
    )
    return useDataQuery(query, queryOptions(enabled, options))
}

export function useClimateMappings({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).mappings,
        [resources]
    )
    return useDataQuery(
        query,
        queryOptions(enabled, {
            variables: DEFAULT_CLIMATE_VARIABLES.mappings,
            ...options,
        })
    )
}

export function useClimateRules({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).rules,
        [resources]
    )
    return useDataQuery(query, queryOptions(enabled, options))
}

export function useClimateObservations({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).observations,
        [resources]
    )
    return useDataQuery(
        query,
        queryOptions(enabled, {
            variables: DEFAULT_CLIMATE_VARIABLES.observations,
            ...options,
        })
    )
}

export function useClimateStatus({
    enabled = true,
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).status,
        [resources]
    )
    return useDataQuery(query, queryOptions(enabled, options))
}

export function useClimateImportStatus({
    importId,
    enabled = Boolean(importId),
    resources,
    ...options
} = {}) {
    const query = useMemo(
        () => buildClimateQueries(resources).importStatus,
        [resources]
    )
    return useDataQuery(
        query,
        queryOptions(enabled, {
            variables: { importId },
            ...options,
        })
    )
}

export function useClimateSourceMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).saveSource,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateRuleMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).saveRule,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateIndicatorMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).saveIndicator,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateMappingMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).saveMapping,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateImportMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).runImport,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateImportRetryMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).retryImport,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateImportCancelMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).cancelImport,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimatePublicationMutation({ resources } = {}) {
    const mutation = useMemo(
        () => buildClimateMutations(resources).publish,
        [resources]
    )
    return useDataMutation(mutation)
}

export function useClimateActions({ resources, onChanged } = {}) {
    const [saveSource, sourceState] = useClimateSourceMutation({ resources })
    const [saveRule, ruleState] = useClimateRuleMutation({ resources })
    const [saveIndicator, indicatorState] = useClimateIndicatorMutation({ resources })
    const [saveMapping, mappingState] = useClimateMappingMutation({ resources })
    const [runImport, importState] = useClimateImportMutation({ resources })
    const [retryImport, retryState] = useClimateImportRetryMutation({
        resources,
    })
    const [cancelImport, cancelState] = useClimateImportCancelMutation({
        resources,
    })
    const [publish, publicationState] = useClimatePublicationMutation({ resources })

    const updateSource = useCallback(
        async (source, enabled) => {
            const result = await saveSource({
                id: source.id,
                patch: { enabled },
            })
            await onChanged?.('source', result)
            return result
        },
        [onChanged, saveSource]
    )

    const updateRule = useCallback(
        async (rule, patch) => {
            const result = await saveRule({ id: rule.id, patch })
            await onChanged?.('rule', result)
            return result
        },
        [onChanged, saveRule]
    )

    const updateIndicator = useCallback(
        async (indicator, patch) => {
            const result = await saveIndicator({ id: indicator.id, patch })
            await onChanged?.('indicator', result)
            return result
        },
        [onChanged, saveIndicator]
    )

    const updateMapping = useCallback(
        async (mapping, patch) => {
            const result = await saveMapping({ id: mapping.id, patch })
            await onChanged?.('mapping', result)
            return result
        },
        [onChanged, saveMapping]
    )

    const startImport = useCallback(
        async (sourceId, period = '') => {
            const result = await runImport({ sourceId, period })
            await onChanged?.('import', result)
            return result
        },
        [onChanged, runImport]
    )

    const retry = useCallback(
        async (importId) => {
            const result = await retryImport({ importId })
            await onChanged?.('retry', result)
            return result
        },
        [onChanged, retryImport]
    )

    const cancel = useCallback(
        async (importId) => {
            const result = await cancelImport({ importId })
            await onChanged?.('cancel', result)
            return result
        },
        [cancelImport, onChanged]
    )

    const publishSignal = useCallback(
        async ({ observationId, evaluationId, ruleId }) => {
            const result = await publish({ observationId, evaluationId, ruleId })
            await onChanged?.('publication', result)
            return result
        },
        [onChanged, publish]
    )

    return {
        updateSource,
        updateRule,
        updateIndicator,
        updateMapping,
        startImport,
        retry,
        loading:
            sourceState.loading ||
            ruleState.loading ||
            indicatorState.loading ||
            mappingState.loading ||
            importState.loading ||
            retryState.loading ||
            cancelState.loading ||
            publicationState.loading,
        error:
            sourceState.error ||
            ruleState.error ||
            indicatorState.error ||
            mappingState.error ||
            importState.error ||
            retryState.error ||
            cancelState.error ||
            publicationState.error,
        sourceState,
        ruleState,
        importState,
        retryState,
        cancelState,
        publicationState,
        publishSignal,
        cancelImport: cancel,
    }
}
