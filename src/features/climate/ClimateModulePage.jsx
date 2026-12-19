import i18n from '@dhis2/d2-i18n'
import { CircularLoader, NoticeBox } from '@dhis2/ui'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApp } from '../../app/AppProvider.jsx'
import classes from '../../App.module.css'
import {
    collection,
    pager,
    useClimateActions,
    useClimateIndicators,
    useClimateImportStatus,
    useClimateMappings,
    useClimateObservations,
    useClimateRules,
    useClimateSources,
    useClimateStatus,
} from './climateApi.js'
import { evaluateRuleSeries, observationsCsv } from './climateEngine.js'
import { validateRule, validateSource } from './climateValidation.js'
import { publishClimateSignal } from './climateWorkflow.js'
import { ClimateCatalogDiagnostics } from './components/ClimateCatalogDiagnostics.jsx'
import { ClimateIndicatorTable } from './components/ClimateIndicatorTable.jsx'
import { ClimateMappingTable } from './components/ClimateMappingTable.jsx'
import { ClimateObservationFilters } from './components/ClimateObservationFilters.jsx'
import { ClimateObservationTable } from './components/ClimateObservationTable.jsx'
import { ClimateRuleTable } from './components/ClimateRuleTable.jsx'
import { ClimateSourceTable } from './components/ClimateSourceTable.jsx'
import { ClimateStatusCard } from './components/ClimateStatusCard.jsx'
import { ClimateWorkspaceViews } from './components/ClimateWorkspaceViews.jsx'
import { EMPTY_CLIMATE_STATUS } from './types.js'

function queryError(...queries) {
    return queries.find((query) => query.error)?.error || null
}

function errorMessage(error) {
    return error?.message || String(error)
}

export function ClimateModulePage({ resources, initialObservationFilters }) {
    const { can, cfg: configuration, S, refreshSignals } = useApp()
    const canConfigure = can('configure')
    const [observationVariables, setObservationVariables] = useState({
        page: 1,
        pageSize: 50,
        organisationUnitId: '',
        indicatorId: '',
        period: '',
        ...initialObservationFilters,
    })
    const [notice, setNotice] = useState(null)
    const [signalBusy, setSignalBusy] = useState(false)
    const [activeView, setActiveView] = useState('overview')
    const [activeImportId, setActiveImportId] = useState('')

    const sources = useClimateSources({ resources })
    const indicators = useClimateIndicators({ resources })
    const mappings = useClimateMappings({ resources })
    const rules = useClimateRules({ resources })
    const observations = useClimateObservations({
        resources,
        variables: observationVariables,
    })
    const status = useClimateStatus({ resources })
    const importStatus = useClimateImportStatus({
        resources,
        importId: activeImportId,
    })

    useEffect(() => {
        const state = importStatus.data?.status?.state || importStatus.data?.state
        const terminal = ['complete', 'completed', 'failed', 'cancelled', 'stale', 'partial']
        if (!activeImportId || terminal.includes(state)) {
            return undefined
        }
        const timer = window.setInterval(() => {
            importStatus.refetch?.()
        }, 5000)
        return () => window.clearInterval(timer)
    }, [activeImportId, importStatus])

    const refresh = useCallback(async () => {
        setNotice(null)
        await Promise.all([
            sources.refetch?.(),
            indicators.refetch?.(),
            mappings.refetch?.(),
            rules.refetch?.(),
            observations.refetch?.(observationVariables),
            status.refetch?.(),
        ])
    }, [
        indicators,
        mappings,
        observationVariables,
        observations,
        rules,
        sources,
        status,
    ])

    const actions = useClimateActions({
        resources,
        onChanged: refresh,
    })

    const handleToggleSource = useCallback(
        async (source, enabled) => {
            try {
                setNotice(null)
                const errors = validateSource({ ...source, enabled })
                if (Object.keys(errors).length) {throw new Error(Object.values(errors).join(' '))}
                await actions.updateSource(source, enabled)
            } catch (error) {
                setNotice(errorMessage(error))
            }
        },
        [actions]
    )

    const handleToggleRule = useCallback(
        async (rule, enabled) => {
            try {
                setNotice(null)
                const indicator = collection(indicators.data, 'indicators').find((item) => item.id === rule.indicatorId)
                const errors = validateRule({ ...rule, enabled }, indicator)
                if (Object.keys(errors).length) {throw new Error(Object.values(errors).join(' '))}
                await actions.updateRule(rule, { enabled })
            } catch (error) {
                setNotice(errorMessage(error))
            }
        },
        [actions]
    )

    const handleImport = useCallback(
        async (source) => {
            try {
                setNotice(null)
                const result = await actions.startImport(source.id)
                setActiveImportId(result?.importId || result?.id || result?.operationId || '')
            } catch (error) {
                setNotice(errorMessage(error))
            }
        },
        [actions]
    )

    const handleRetry = useCallback(
        async (importId) => {
            try {
                setNotice(null)
                const result = await actions.retry(importId)
                setActiveImportId(result?.importId || importId)
            } catch (error) {
                setNotice(errorMessage(error))
            }
        },
        [actions]
    )

    const handleCancel = useCallback(
        async (importId) => {
            try {
                setNotice(null)
                await actions.cancelImport(importId)
                setActiveImportId(importId)
                await importStatus.refetch?.()
            } catch (error) {
                setNotice(errorMessage(error))
            }
        },
        [actions, importStatus]
    )

    const handleCreateSignal = useCallback(async (observation) => {
        try {
            setNotice(null)
            const rule = collection(rules.data, 'rules').find((candidate) => candidate.enabled !== false && candidate.indicatorId === observation.indicatorId && candidate.createsSignal !== false)
            if (!rule) {throw new Error('No enabled Climate rule is configured for this indicator.')}
            const evaluation = evaluateRuleSeries([observation], rule)[0]
            if (!evaluation?.result) {throw new Error('This observation does not satisfy the configured Climate rule.')}
            const duplicate = (S.signals || []).find((signal) => signal.a?.extId === evaluation.evaluationId || signal.a?.externalRef === evaluation.evaluationId)
            if (duplicate) {throw new Error(`A Signal already exists for this Climate evaluation (${duplicate.a?.key || duplicate.id}).`)}
            setSignalBusy(true)
            const result = await publishClimateSignal({
                observation,
                rule,
                evaluation,
                configuration,
                publish: actions.publishSignal,
            })
            await refreshSignals?.()
            setNotice(`Signal ${result.signal?.a?.key || result.signal?.id || result.publicationId || evaluation.evaluationId} published through the Climate gateway. Alert eligibility remains subject to the existing risk and early-action workflow.`)
        } catch (error) {
            setNotice(errorMessage(error))
        } finally {
            setSignalBusy(false)
        }
    }, [actions.publishSignal, configuration, refreshSignals, rules.data, S.signals])

    const handleSaveDraft = useCallback((draft) => {
        if (draft.enabled && !draft.routeId) {
            setNotice(i18n.t('Draft rejected: an approved route is required before enabling Climate.'))
            return
        }
        setNotice(i18n.t('Draft validated locally. It was not persisted because an authenticated configuration writer is not connected yet.'))
    }, [])

    const handlePageChange = useCallback((page) => {
        setObservationVariables((current) => ({ ...current, page }))
    }, [])

    const handleObservationFilters = useCallback((next) => {
        setObservationVariables((current) => ({ ...current, ...next }))
    }, [])

    const resetObservationFilters = useCallback(() => {
        setObservationVariables((current) => ({ ...current, organisationUnitId: '', indicatorId: '', period: '', page: 1 }))
    }, [])

    const handleExport = useCallback(() => {
        const blob = new Blob([observationsCsv(collection(observations.data, 'observations'))], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = 'climate-observations-page.csv'
        anchor.click()
        URL.revokeObjectURL(url)
    }, [observations.data])

    const queries = useMemo(
        () => [sources, indicators, mappings, rules, observations, status],
        [indicators, mappings, observations, rules, sources, status]
    )
    const error = queryError(...queries)
    const loading = queries.some((query) => query.loading)
    const observationPager = pager(observations.data, 'observations')
    const page = observationPager.page || observationVariables.page
    const pageCount = observationPager.pageCount || 1

    if (error) {
        return (
            <NoticeBox error title={i18n.t('Climate module unavailable')}>
                {errorMessage(error)}
            </NoticeBox>
        )
    }

    if (loading && queries.every((query) => !query.data)) {
        return (
            <div className={classes.loading} role="status">
                <CircularLoader small />
                <span>{i18n.t('Loading climate data…')}</span>
            </div>
        )
    }

    const sourceRows = collection(sources.data, 'sources')
    const ruleRows = collection(rules.data, 'rules')
    const observationRows = collection(observations.data, 'observations')
    const statusData =
        importStatus.data?.status || importStatus.data || status.data?.status || status.data || EMPTY_CLIMATE_STATUS

    return (
        <main className={classes.stack}>
            <header className={classes.pageHeader}>
                <div>
                    <h1 className={classes.pageTitle}>{i18n.t('Climate')}</h1>
                    <p className={classes.muted}>
                        {i18n.t(
                            'Climate integration: review sources, observations, rules, and Signal generation status.'
                        )}
                    </p>
                </div>
            </header>
            {notice ? (
                <NoticeBox error title={i18n.t('Climate action failed')}>
                    {notice}
                </NoticeBox>
            ) : null}
            <ClimateWorkspaceViews
                policy={configuration?.climate}
                status={statusData}
                sources={sourceRows}
                indicators={collection(indicators.data, 'indicators')}
                rules={ruleRows}
                mappings={collection(mappings.data, 'mappings')}
                observations={observationRows}
                activeView={activeView}
                onViewChange={setActiveView}
                onSaveDraft={handleSaveDraft}
            />
            {activeView === 'overview' ? (
                <>
                    <ClimateStatusCard
                        status={statusData}
                        onRefresh={refresh}
                        onRetry={canConfigure ? handleRetry : undefined}
                        onCancel={canConfigure ? handleCancel : undefined}
                        refreshing={loading || actions.loading}
                        retrying={actions.retryState.loading}
                        cancelling={actions.cancelState.loading}
                    />
                    <ClimateCatalogDiagnostics
                        sources={sourceRows}
                        indicators={collection(indicators.data, 'indicators')}
                        rules={ruleRows}
                        mappings={collection(mappings.data, 'mappings')}
                        observations={observationRows}
                        policy={configuration?.climate}
                    />
                    <ClimateSourceTable
                        sources={sourceRows}
                        onToggle={canConfigure ? handleToggleSource : undefined}
                        onImport={canConfigure ? handleImport : undefined}
                        onCheck={refresh}
                        busy={actions.loading}
                        canConfigure={canConfigure}
                    />
                    <ClimateRuleTable
                        rules={ruleRows}
                        onToggle={canConfigure ? handleToggleRule : undefined}
                        busy={actions.loading}
                        canConfigure={canConfigure}
                    />
                    <ClimateIndicatorTable indicators={collection(indicators.data, 'indicators')} />
                    <ClimateMappingTable mappings={collection(mappings.data, 'mappings')} />
                    <ClimateObservationFilters
                        indicators={collection(indicators.data, 'indicators')}
                        values={observationVariables}
                        onChange={handleObservationFilters}
                        onReset={resetObservationFilters}
                    />
                    <ClimateObservationTable
                        observations={observationRows}
                        page={page}
                        pageCount={pageCount}
                        total={observationPager.total}
                        onPageChange={handlePageChange}
                        onExport={handleExport}
                        onCreateSignal={canConfigure && configuration?.climate?.enabled && configuration?.climate?.signalCreationDefault ? handleCreateSignal : undefined}
                        signalBusy={signalBusy}
                    />
                </>
            ) : null}
        </main>
    )
}
