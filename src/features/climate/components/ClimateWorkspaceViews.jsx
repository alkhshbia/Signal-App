import i18n from '@dhis2/d2-i18n'
import { useMemo, useState } from 'react'
import classes from '../../../App.module.css'
import { buildClimateScopePreview } from '../climateGovernance.js'

const VIEW_LABELS = {
    overview: 'Climate overview',
    catalog: 'Catalog and rules',
    lifecycle: 'Signal / event / Alert',
    scope: 'Scope and mappings',
    templates: 'Reports and templates',
    settings: 'Policy settings',
}

export const CLIMATE_WORKSPACE_VIEWS = Object.freeze(Object.keys(VIEW_LABELS))

function display(value, fallback = 'Not available') {
    return value === undefined || value === null || value === '' ? fallback : String(value)
}

function statusClass(value) {
    if (['ready', 'enabled', 'accepted', 'verified', 'valid'].includes(String(value).toLowerCase())) {
        return classes.pillOk
    }
    if (['failed', 'rejected', 'stale', 'missing', 'disabled'].includes(String(value).toLowerCase())) {
        return classes.pillHigh
    }
    return classes.pillMed
}

function SummaryCard({ label, value, detail }) {
    return (
        <section className={classes.card} aria-label={label}>
            <p className={classes.muted}>{label}</p>
            <strong>{display(value, '0')}</strong>
            <p className={classes.muted}>{detail}</p>
        </section>
    )
}

function Overview({ policy, status, sources, indicators, rules, observations, mappings }) {
    const scope = useMemo(
        () => buildClimateScopePreview({
            mappings,
            observations,
            permittedOrganisationUnits: policy?.permittedOrganisationUnits || [],
        }),
        [mappings, observations, policy?.permittedOrganisationUnits]
    )
    const source = sources.find((item) => item.enabled !== false)
    const state = status?.state || 'disabled'

    return (
        <>
            <div className={classes.formGrid}>
                <SummaryCard label={i18n.t('Policy state')} value={display(policy?.enabled ? 'Enabled' : 'Disabled')} detail={i18n.t('Server-side policy controls external processing')} />
                <SummaryCard label={i18n.t('Catalog')} value={display(policy?.catalogVersion, 'Not set')} detail={`${indicators.length} ${i18n.t('indicators')} · ${rules.length} ${i18n.t('rules')}`} />
                <SummaryCard label={i18n.t('Scope')} value={scope.validMappingCount} detail={`${scope.mappingCount} ${i18n.t('mappings reviewed')}`} />
                <SummaryCard label={i18n.t('Import state')} value={display(state)} detail={`${display(status?.accepted, '0')} ${i18n.t('accepted')} · ${display(status?.rejected, '0')} ${i18n.t('rejected')}`} />
            </div>
            <section className={classes.card}>
                <div className={classes.pageHeader}>
                    <div>
                        <h2 className={classes.sectionTitle}>{i18n.t('Configuration diagnostics')}</h2>
                        <p className={classes.muted}>{i18n.t('These values are derived from the current Climate configuration and bounded records.')}</p>
                    </div>
                    <span className={`${classes.pill} ${statusClass(state)}`}>{display(state)}</span>
                </div>
                <dl className={classes.metaList}>
                    <dt>{i18n.t('Approved source')}</dt><dd>{display(source?.name || source?.id)}</dd>
                    <dt>{i18n.t('Approved route')}</dt><dd>{display(policy?.approvedRouteId || source?.routeId)}</dd>
                    <dt>{i18n.t('Alert policy')}</dt><dd>{display(policy?.alertEligibilityPolicy, 'workflow-only')}</dd>
                    <dt>{i18n.t('Last attempt')}</dt><dd>{display(status?.lastAttemptAt)}</dd>
                    <dt>{i18n.t('Administrator action')}</dt><dd>{display(status?.administratorAction)}</dd>
                </dl>
            </section>
        </>
    )
}

function Catalog({ indicators, rules }) {
    return (
        <div className={classes.formGrid}>
            <section className={classes.card}>
                <h2 className={classes.sectionTitle}>{i18n.t('Approved indicator catalog')}</h2>
                <p className={classes.muted}>{i18n.t('Stable IDs, canonical units, quality policy, and Signal eligibility.')}</p>
                <div className={classes.tableWrap}>
                    <table><thead><tr><th>{i18n.t('ID')}</th><th>{i18n.t('Indicator')}</th><th>{i18n.t('Unit')}</th><th>{i18n.t('Signal')}</th></tr></thead><tbody>
                        {indicators.length ? indicators.map((indicator) => <tr key={indicator.id}><td><strong>{display(indicator.id)}</strong></td><td>{display(indicator.name)}</td><td>{display(indicator.canonicalUnit || indicator.unit)}</td><td><span className={`${classes.pill} ${indicator.signalEnabled ? classes.pillOk : classes.pillMed}`}>{indicator.signalEnabled ? i18n.t('Eligible') : i18n.t('Dashboard only')}</span></td></tr>) : <tr><td colSpan="4">{i18n.t('No indicators are configured.')}</td></tr>}
                    </tbody></table>
                </div>
            </section>
            <section className={classes.card}>
                <h2 className={classes.sectionTitle}>{i18n.t('Rule registry')}</h2>
                <p className={classes.muted}>{i18n.t('Rules are versioned and validated before activation.')}</p>
                <div className={classes.tableWrap}>
                    <table><thead><tr><th>{i18n.t('Rule')}</th><th>{i18n.t('Condition')}</th><th>{i18n.t('Scope')}</th><th>{i18n.t('State')}</th></tr></thead><tbody>
                        {rules.length ? rules.map((rule) => <tr key={rule.id}><td><strong>{display(rule.id)}</strong></td><td>{display(rule.operator)} {display(rule.threshold)} {display(rule.unit)}</td><td>{display(rule.organisationUnitScope?.length, '0')} {i18n.t('organisation units')}</td><td><span className={`${classes.pill} ${rule.enabled ? classes.pillOk : classes.pillMed}`}>{rule.enabled ? i18n.t('Enabled') : i18n.t('Disabled')}</span></td></tr>) : <tr><td colSpan="4">{i18n.t('No rules are configured.')}</td></tr>}
                    </tbody></table>
                </div>
            </section>
        </div>
    )
}

function Lifecycle({ observations, rules, status }) {
    const observation = observations[0]
    const rule = rules.find((item) => item.indicatorId === observation?.indicatorId && item.enabled !== false)
    const key = observation && rule ? `${display(observation.sourceId)}|${display(rule.id)}|${display(observation.organisationUnitId)}|${display(observation.canonicalPeriod)}|${display(observation.sourceRevision)}` : null
    const steps = [
        ['Observation', observation ? `${display(observation.canonicalValue ?? observation.value)} ${display(observation.canonicalUnit, '')}` : 'No live observation'],
        ['Evaluation', rule ? `Rule ${display(rule.id)}` : 'Not evaluated'],
        ['Evidence event', status?.signalsCreated ? 'Publication evidence recorded' : 'Awaiting publication'],
        ['Signal', status?.signalsCreated ? `${status.signalsCreated} created` : 'No Climate Signal recorded'],
        ['Alert decision', 'Workflow-only'],
    ]

    return (
        <section className={classes.card}>
            <h2 className={classes.sectionTitle}>{i18n.t('Traceable Climate lifecycle')}</h2>
            <p className={classes.muted}>{i18n.t('Climate supplies evidence. The existing Signal workflow determines risk assessment and Alert eligibility.')}</p>
            <div className={classes.formGrid}>
                {steps.map(([label, value]) => <section className={classes.card} key={label}><p className={classes.muted}>{label}</p><strong>{value}</strong></section>)}
            </div>
            <div className={classes.section}>
                <strong>{i18n.t('Idempotency explanation')}</strong>
                <p className={classes.muted}>{key ? `${i18n.t('Replay key')}: ${key}` : i18n.t('A replay key is shown when an observation and enabled rule are available.')}</p>
            </div>
        </section>
    )
}

function Scope({ mappings, observations, policy }) {
    const scope = buildClimateScopePreview({ mappings, observations, permittedOrganisationUnits: policy?.permittedOrganisationUnits || [] })
    return <div className={classes.formGrid}><section className={classes.card}><h2 className={classes.sectionTitle}>{i18n.t('Organisation-unit scope')}</h2><p className={classes.muted}>{i18n.t('UIDs are authoritative; names are display-only.')}</p><dl className={classes.metaList}><dt>{i18n.t('Mappings')}</dt><dd>{scope.mappingCount}</dd><dt>{i18n.t('Verified')}</dt><dd>{scope.validMappingCount}</dd><dt>{i18n.t('Eligible observations')}</dt><dd>{scope.eligibleObservationCount}</dd><dt>{i18n.t('Out of scope')}</dt><dd>{scope.outOfScopeObservationCount}</dd></dl></section><section className={classes.card}><h2 className={classes.sectionTitle}>{i18n.t('Mapping quality')}</h2>{mappings.length ? mappings.map((mapping) => <p key={mapping.id || mapping.sourceLocationId}><span className={`${classes.pill} ${mapping.verified === false ? classes.pillMed : classes.pillOk}`}>{mapping.verified === false ? i18n.t('Review') : i18n.t('Verified')}</span> {display(mapping.organisationUnitId || mapping.id)}</p>) : <p className={classes.muted}>{i18n.t('No mappings are configured.')}</p>}</section></div>
}

function Templates() {
    return <section className={classes.card}><h2 className={classes.sectionTitle}>{i18n.t('Reports and templates')}</h2><p className={classes.muted}>{i18n.t('Template records are shown only when the configured DHIS2-backed template resource returns them.')}</p><p>{i18n.t('No template records are currently loaded. No prototype templates are displayed.')}</p></section>
}

function Settings({ policy, onSaveDraft }) {
    const [draft, setDraft] = useState({ enabled: Boolean(policy?.enabled), routeId: policy?.approvedRouteId || '' })
    return <section className={classes.card}><h2 className={classes.sectionTitle}>{i18n.t('Climate policy')}</h2><p className={classes.muted}>{i18n.t('Draft changes are validated locally and are not persisted until an authenticated configuration writer is connected.')}</p><div className={classes.formGrid}><label>{i18n.t('External service policy')}<select value={draft.enabled ? 'enabled' : 'disabled'} onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.value === 'enabled' }))}><option value="disabled">{i18n.t('Disabled by default')}</option><option value="enabled">{i18n.t('Enabled with approved route')}</option></select></label><label>{i18n.t('Approved route reference')}<input value={draft.routeId} onChange={(event) => setDraft((current) => ({ ...current, routeId: event.target.value }))} placeholder={i18n.t('Deployment-managed route ID')} /></label></div><div className={classes.saveBar}><button type="button" onClick={() => onSaveDraft(draft)}>{i18n.t('Validate draft')}</button><span className={classes.muted}>{draft.enabled && !draft.routeId ? i18n.t('An approved route is required before enabling.') : i18n.t('Alert eligibility remains workflow-only.')}</span></div></section>
}

export function ClimateWorkspaceViews({ policy = {}, status = {}, sources = [], indicators = [], rules = [], mappings = [], observations = [], activeView = 'overview', onViewChange, onSaveDraft }) {
    const [rtl, setRtl] = useState(false)
    const content = {
        overview: <Overview policy={policy} status={status} sources={sources} indicators={indicators} rules={rules} observations={observations} mappings={mappings} />,
        catalog: <Catalog indicators={indicators} rules={rules} />,
        lifecycle: <Lifecycle observations={observations} rules={rules} status={status} />,
        scope: <Scope mappings={mappings} observations={observations} policy={policy} />,
        templates: <Templates />,
        settings: <Settings policy={policy} onSaveDraft={onSaveDraft} />,
    }
    return <section dir={rtl ? 'rtl' : 'ltr'} aria-label={i18n.t('Climate workspace')}>
        <div className={classes.pageActions} role="tablist" aria-label={i18n.t('Climate views')}>
            {Object.entries(VIEW_LABELS).map(([view, label]) => <button type="button" role="tab" aria-selected={activeView === view} key={view} onClick={() => onViewChange(view)}>{i18n.t(label)}</button>)}
            <button type="button" className={classes.push} onClick={() => setRtl((value) => !value)}>{rtl ? i18n.t('English layout') : i18n.t('Arabic / RTL preview')}</button>
        </div>
        <div className={classes.section}>{content[activeView] || content.overview}</div>
    </section>
}
