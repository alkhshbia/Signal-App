import i18n from '@dhis2/d2-i18n'
import { NoticeBox } from '@dhis2/ui'
import classes from '../../../App.module.css'
import { buildClimateCatalogManifest } from '../climateCatalog.js'
import { buildClimateScopePreview } from '../climateGovernance.js'

function statusLabel(manifest) {
    if (manifest.valid) {
        return i18n.t('Valid')
    }
    return i18n.t('{{count}} validation error(s)', { count: manifest.errorCount })
}

export function ClimateCatalogDiagnostics({ sources = [], indicators = [], rules = [], mappings = [], observations = [], policy = {} }) {
    const manifest = buildClimateCatalogManifest({
        schemaVersion: policy.catalogSchemaVersion || '1',
        version: policy.catalogVersion || '1.0.0',
        defaultAlertEligibilityPolicy: policy.alertEligibilityPolicy || 'workflow-only',
        sources,
        indicators,
        rules,
    })
    const scope = buildClimateScopePreview({
        mappings,
        observations,
        permittedOrganisationUnits: policy.permittedOrganisationUnits || [],
    })
    const entries = Object.entries(manifest.errors)

    return (
        <section className={classes.card} aria-labelledby="climate-catalog-diagnostics-title">
            <div className={classes.pageHeader}>
                <div>
                    <h2 id="climate-catalog-diagnostics-title" className={classes.sectionTitle}>
                        {i18n.t('Climate catalog diagnostics')}
                    </h2>
                    <p className={classes.muted}>
                        {i18n.t('Stable identifiers, versions, references, and lifecycle policy are checked before Climate configuration is activated.')}
                    </p>
                </div>
                <span className={`${classes.pill} ${manifest.valid ? classes.pillOk : classes.pillHigh}`} role="status">
                    {statusLabel(manifest)}
                </span>
            </div>
            <dl className={classes.metaList}>
                <dt>{i18n.t('Catalog version')}</dt>
                <dd>{manifest.version || i18n.t('Not set')}</dd>
                <dt>{i18n.t('Sources')}</dt>
                <dd>{manifest.sourceCount}</dd>
                <dt>{i18n.t('Indicators')}</dt>
                <dd>{manifest.indicatorCount} ({manifest.signalEligibleIndicatorCount} {i18n.t('Signal eligible')})</dd>
                <dt>{i18n.t('Rules')}</dt>
                <dd>{manifest.ruleCount} ({manifest.enabledRuleCount} {i18n.t('enabled')})</dd>
                <dt>{i18n.t('Signal rules')}</dt>
                <dd>{manifest.signalRuleCount}</dd>
                <dt>{i18n.t('Alert policy')}</dt>
                <dd>{policy.alertEligibilityPolicy || 'workflow-only'}</dd>
                <dt>{i18n.t('Route readiness')}</dt>
                <dd>{policy.approvedRouteId || policy.sourcePolicy === 'deployment-managed' ? i18n.t('Configured') : i18n.t('Not configured')}</dd>
                <dt>{i18n.t('Scope mappings')}</dt>
                <dd>{scope.validMappingCount} / {scope.mappingCount} {i18n.t('valid')}</dd>
                <dt>{i18n.t('Scope observations')}</dt>
                <dd>{scope.eligibleObservationCount} {i18n.t('eligible')}; {scope.unmappedObservationCount} {i18n.t('unmapped')}; {scope.outOfScopeObservationCount} {i18n.t('out of scope')}</dd>
            </dl>
            {entries.length ? (
                <NoticeBox error title={i18n.t('Catalog requires attention')}>
                    <ul>
                        {entries.slice(0, 8).map(([field, message]) => <li key={field}><strong>{field}:</strong> {message}</li>)}
                    </ul>
                    {entries.length > 8 ? <p>{i18n.t('{{count}} more error(s) are not shown.', { count: entries.length - 8 })}</p> : null}
                </NoticeBox>
            ) : (
                <NoticeBox success title={i18n.t('Catalog ready for policy review')}>
                    {i18n.t('No catalog validation errors were found. External sources remain controlled by the configured route and disabled-by-default policy.')}
                </NoticeBox>
            )}
        </section>
    )
}
